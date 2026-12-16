import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { and, desc, eq, gte, ne, sql } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  appSettings,
  customCatalogServices,
  mysteryTokens,
  orders,
  promoCodes,
  promoRedemptions,
  savedProfiles,
  serviceOverrides,
  tokenClaims,
  upiDeposits,
  users,
  walletLedger,
  weeklyStreakClaims,
} from './src/db/schema.ts';
import {
  isFounderUser,
  requireAuth,
  requireFounderAdmin,
  requireFounderEmail,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  CURATED_SERVICES,
  DEFAULT_UPI_ID,
  DEFAULT_WELCOME_BONUS_MIN_DEPOSIT_PAISE,
  DEFAULT_WELCOME_BONUS_PAISE,
  DEFAULT_WHATSAPP,
  FOUNDER_EMAIL,
  MASS_ORDER_MAX_LINKS,
  MASS_ORDER_MIN_LINKS,
  MAX_DB_SAFE_INT,
  MAX_VIP_DISCOUNT_HARD_CAP,
  MIN_PROFIT_FLOOR_MULTIPLIER,
  MIN_UPI_DEPOSIT_PAISE,
  SPEND_LADDER_WINDOW_MS,
  VAULT_EXPIRY_MS,
  VAULT_MAX_ORDER_SHARE,
  VAULT_MIN_UNLOCK_ORDER_PAISE,
  WELCOME_VAULT_PAISE,
  WEEKLY_STREAK_TARGET_ORDERS,
  WEEKLY_STREAK_TARGET_SPEND_PAISE,
  WEEKLY_STREAK_WINDOW_MS,
  allocateBundleLegs,
  applyLiveServiceLimits,
  calculateHotStreakStatus,
  calculateImportedRetailPaise,
  calculateMembershipPurchaseQuote,
  calculateOrderPricing,
  calculatePackPricing,
  calculateSmart3TierRetail,
  calculateSpendLadder,
  calculateVaultAccrualPaise,
  calculateVipTier,
  classifySupplierServicePlatform,
  computeEffectiveSellPer1kPaise,
  computeIdempotentAutoRefund,
  computeMinProfitFloorPaise,
  computeOrderEta,
  computeRealDeliveredCount,
  computeRolling30dSpendPaise,
  computeWeeklyStreakStatus,
  deriveCleanServiceTag,
  deriveServiceLinkType,
  deriveServiceSubCategory,
  detectPlatformFromUrl,
  findBestMatchingServiceForLink,
  formatServiceDisplayTitle,
  generateReferralCode,
  getCreatorBundleById,
  getEffectiveMembershipStatus,
  getEffectiveVaultStatus,
  getRefillCooldownRemainingMs,
  getServiceById,
  hasDuplicateActiveOrder,
  isActiveOrderStatus,
  isMisclassifiedImportedService,
  normalizeTargetLink,
  sanitizeIdempotencyKey,
  sanitizeSupplierServiceName,
  selectTopBalancedServices,
  validateDepositAmountInr,
  validateOrderLinkForPlatform,
  validatePromoCodeConfig,
  validateScreenshotDataUrl,
  validateUtr,
  type CuratedService,
  type MembershipTier,
  type Platform,
} from './src/shared/catalog.ts';
import {
  DEFAULT_ORDER_REJECTED_MESSAGE,
  FulfillmentRejectedError,
  cancelWholesaleOrder,
  fetchUpstreamServicesStrict,
  fetchWholesaleBalance,
  fetchWholesaleOrderStatus,
  getCachedAverageTimeSnapshot,
  getCachedAverageTimes,
  getCachedWholesaleBalancePaise,
  getCachedWholesaleCatalogSnapshot,
  getCachedWholesaleLimits,
  getCachedWholesaleRates,
  getUpstreamDetail,
  isSmmConfigured,
  placeWholesaleOrder,
  requestWholesaleRefill,
} from './src/server/smmProxy.ts';
import { verifyPublicSocialLinkReachability } from './src/server/linkVerifier.ts';
import {
  runGrowthAssistant,
  streamGrowthAssistant,
  verifyPaymentScreenshot,
} from './src/server/gemini.ts';
import {
  createFounderSessionToken,
  hashPin,
  isValidFounderPassphrase,
  verifyPin,
} from './src/server/pinAuth.ts';
import {
  BruteForceGuard,
  createRateLimitMiddleware,
  getClientKey,
} from './src/server/rateLimit.ts';
import {
  createHttpCompressionMiddleware,
  createPublicAssetCacheMiddleware,
  getStaticAssetCacheControl,
} from './src/server/compression.ts';
import {
  computeBadServices24h,
  computeFounderCancelPlan,
  computeFounderMembershipUpdate,
  computeFounderOverviewMetrics,
  computeFounderWalletAdjustment,
  computeOrderNetFinancials,
  deriveFounderUserSummaryFields,
  evaluateFounderReorderBilling,
  filterFounderOrders,
  filterFounderUsers,
  sanitizeFounderNote,
  type FounderOrderStatusFilter,
  type FounderUserFilter,
} from './src/shared/founderConsole.ts';
import type {
  FounderOrderItem,
  FounderUserSummary,
  PreOrderVerifyStep,
  PublicCatalogService,
  PublicSettings,
  ServiceCatalogItem,
  UpstreamLiveService,
  UserProfile,
} from './src/lib/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function getOrInitSettings() {
  const rows = await db
    .select()
    .from(appSettings)
    .where(eq(appSettings.id, 'global'))
    .limit(1);
  if (rows[0]) {
    if (/23\s+curated\s+services/i.test(rows[0].announcementText)) {
      const upgradedBanner = rows[0].announcementText.replace(
        /23\s+curated\s+services/gi,
        'curated growth services',
      );
      const [updated] = await db
        .update(appSettings)
        .set({ announcementText: upgradedBanner, updatedAt: new Date() })
        .where(eq(appSettings.id, 'global'))
        .returning();
      return updated ?? { ...rows[0], announcementText: upgradedBanner };
    }
    return rows[0];
  }

  const inserted = await db
    .insert(appSettings)
    .values({
      id: 'global',
      globalMarkupPct: 75,
      announcementText:
        '0% UPI Fee on deposits from ₹29 · Instant start on curated growth services',
      announcementEnabled: true,
      minUpiDepositPaise: MIN_UPI_DEPOSIT_PAISE,
      receivingUpiId: DEFAULT_UPI_ID,
      whatsappSupport: DEFAULT_WHATSAPP,
      goldVipMaxCapPct: 10,
      referralPct: 5,
      maintenanceMode: false,
      welcomeBonusEnabled: true,
      welcomeBonusPaise: DEFAULT_WELCOME_BONUS_PAISE,
      welcomeBonusMinDepositPaise: DEFAULT_WELCOME_BONUS_MIN_DEPOSIT_PAISE,
    })
    .onConflictDoNothing()
    .returning();
  if (inserted[0]) return inserted[0];

  const retry = await db
    .select()
    .from(appSettings)
    .where(eq(appSettings.id, 'global'))
    .limit(1);
  return retry[0];
}

function toPublicSettings(row: Awaited<ReturnType<typeof getOrInitSettings>>): PublicSettings {
  return {
    globalMarkupPct: row.globalMarkupPct,
    announcementText: row.announcementText,
    announcementEnabled: row.announcementEnabled,
    minUpiDepositPaise: row.minUpiDepositPaise,
    receivingUpiId: row.receivingUpiId,
    whatsappSupport: row.whatsappSupport,
    goldVipMaxCapPct: Math.min(MAX_VIP_DISCOUNT_HARD_CAP, row.goldVipMaxCapPct),
    referralPct: Math.min(5, row.referralPct),
    maintenanceMode: row.maintenanceMode,
    welcomeBonusEnabled: Boolean(row.welcomeBonusEnabled),
    welcomeBonusPaise: Math.max(0, row.welcomeBonusPaise ?? DEFAULT_WELCOME_BONUS_PAISE),
    welcomeBonusMinDepositPaise: Math.max(
      MIN_UPI_DEPOSIT_PAISE,
      row.welcomeBonusMinDepositPaise ?? DEFAULT_WELCOME_BONUS_MIN_DEPOSIT_PAISE,
    ),
  };
}

type RecentOrderSample = {
  status: string;
  chargedPaise: number;
  createdAt: Date | string;
};

async function getUserOrdersLast30d(uid: string): Promise<RecentOrderSample[]> {
  const cutoff = new Date(Date.now() - SPEND_LADDER_WINDOW_MS);
  return db
    .select({
      status: orders.status,
      chargedPaise: orders.chargedPaise,
      createdAt: orders.createdAt,
    })
    .from(orders)
    .where(and(eq(orders.userUid, uid), gte(orders.createdAt, cutoff)));
}

function toUserProfile(
  row: typeof users.$inferSelect,
  goldVipMaxCapPct: number,
  recent30dOrders: RecentOrderSample[] = [],
  nowMs = Date.now(),
): UserProfile {
  const vip = calculateVipTier(row.totalSpentPaise, goldVipMaxCapPct);
  const spend30dPaise = computeRolling30dSpendPaise(recent30dOrders, nowMs);
  const ladder = calculateSpendLadder(spend30dPaise);
  const hotStreak = calculateHotStreakStatus(recent30dOrders, nowMs);
  const membership = getEffectiveMembershipStatus(row.membershipTier, row.membershipExpiresAt, nowMs);
  const vault = getEffectiveVaultStatus(row.vaultBalancePaise, row.vaultExpiresAt, nowMs);

  return {
    uid: row.uid,
    email: row.email,
    displayName: row.displayName,
    walletBalancePaise: row.walletBalancePaise,
    totalSpentPaise: row.totalSpentPaise,
    vipTier: vip.tier,
    vipDiscountPct: vip.discountPct,
    spend30dPaise,
    spendLadderTier: ladder.tier,
    spendLadderDiscountPct: ladder.discountPct,
    hotStreakOrders24h: hotStreak.orders24hCount,
    hotStreakDiscountPct: hotStreak.discountPct,
    hotStreakExpiresAt: hotStreak.expiresAt,
    membershipTier: membership.tier,
    membershipExpiresAt: membership.expiresAt,
    membershipDiscountPct: membership.discountPct,
    vaultBalancePaise: vault.balancePaise,
    vaultExpiresAt: vault.expiresAt,
    referralCode: row.referralCode,
    referredBy: row.referredBy,
    welcomeBonusClaimed: Boolean(row.welcomeBonusClaimed),
    isAdmin: row.isAdmin,
    isSuspended: row.isSuspended,
  };
}

async function buildLiveUserProfile(
  row: typeof users.$inferSelect,
  goldVipMaxCapPct: number,
): Promise<UserProfile> {
  const recentOrders = await getUserOrdersLast30d(row.uid);
  return toUserProfile(row, goldVipMaxCapPct, recentOrders);
}

function customRowToCuratedService(
  row: typeof customCatalogServices.$inferSelect,
): CuratedService {
  const subCategory = deriveServiceSubCategory(row.name, row.tag, row.subCategory, row.platform);
  return {
    id: row.serviceId,
    platform: row.platform,
    subCategory,
    name: row.name,
    tag: row.tag,
    apiPer1kPaise: row.apiPer1kPaise,
    sellPer1kPaise: row.sellPer1kPaise,
    minRetailFloorPer1kPaise: row.minRetailFloorPer1kPaise,
    minQty: row.minQty,
    maxQty: row.maxQty,
    refillProtected: row.refillProtected,
    goalKeywords: [
      row.platform.toLowerCase(),
      subCategory.toLowerCase(),
      ...row.name.toLowerCase().split(/\s+/).slice(0, 5),
    ],
    isCustom: true,
  };
}

async function resolveServiceById(serviceId: number): Promise<CuratedService | undefined> {
  const builtIn = getServiceById(serviceId);
  const [liveLimits, customRows] = await Promise.all([
    getCachedWholesaleLimits(),
    builtIn
      ? Promise.resolve([])
      : db
          .select()
          .from(customCatalogServices)
          .where(and(eq(customCatalogServices.serviceId, serviceId), eq(customCatalogServices.active, true)))
          .limit(1),
  ]);
  const baseService = builtIn ?? (customRows[0] ? customRowToCuratedService(customRows[0]) : undefined);
  if (!baseService) return undefined;
  return applyLiveServiceLimits(baseService, liveLimits.get(baseService.id));
}

async function buildCatalogWithOverrides(
  globalMarkupPct: number,
  includeHidden = false,
): Promise<ServiceCatalogItem[]> {
  const [overrides, customRows, liveSnapshot] = await Promise.all([
    db.select().from(serviceOverrides),
    db.select().from(customCatalogServices).where(eq(customCatalogServices.active, true)),
    getCachedWholesaleCatalogSnapshot(),
  ]);
  const liveWholesale = liveSnapshot.ratesPer1kPaise;
  const liveLimits = liveSnapshot.limitsByServiceId;
  const overrideMap = new Map(overrides.map((o) => [o.serviceId, o]));
  const builtInIds = new Set(CURATED_SERVICES.map((s) => s.id));

  const mergedBase: CuratedService[] = [
    ...CURATED_SERVICES,
    ...customRows
      .filter(
        (row) =>
          !builtInIds.has(row.serviceId) &&
          !isMisclassifiedImportedService({ platform: row.platform, name: row.name }),
      )
      .map((row) => customRowToCuratedService(row)),
  ];

  return mergedBase
    .map((rawSvc) => {
      const svc = applyLiveServiceLimits(rawSvc, liveLimits.get(rawSvc.id));
      const ov = overrideMap.get(svc.id);
      const liveWholesaleRate = liveWholesale.get(svc.id) ?? null;
      const effectiveSellPer1kPaise = computeEffectiveSellPer1kPaise(
        svc,
        globalMarkupPct,
        ov?.customSellPer1kPaise ?? null,
        liveWholesaleRate,
      );
      const subCategory = deriveServiceSubCategory(svc.name, svc.tag, svc.subCategory, svc.platform);
      const linkType = deriveServiceLinkType(svc.platform, subCategory, svc.name, svc.tag);
      return {
        ...svc,
        subCategory,
        linkType,
        effectiveSellPer1kPaise,
        per100Paise: Math.round(effectiveSellPer1kPaise / 10),
        hidden: Boolean(ov?.hidden),
        customSellPer1kPaise: ov?.customSellPer1kPaise ?? null,
        isCustom: Boolean(svc.isCustom),
      };
    })
    .filter((item) => (includeHidden ? true : !item.hidden));
}

async function ensureDefaultSeedToken() {
  await db
    .insert(mysteryTokens)
    .values({
      code: 'GODWELCOME',
      mode: 'random',
      minPaise: 200,
      maxPaise: 500,
      maxClaims: 500,
      claimedCount: 0,
      requireFirstDeposit: false,
      enabled: true,
    })
    .onConflictDoNothing();
}

async function cleanupMisclassifiedImportedServices(
  liveSupplierById?: Map<number, { category: string; name: string }>,
): Promise<{ removedCount: number; removedIds: number[] }> {
  const builtInIds = new Set(CURATED_SERVICES.map((s) => s.id));
  const customRows = await db.select().from(customCatalogServices);
  const badIds: number[] = [];

  for (const row of customRows) {
    if (builtInIds.has(row.serviceId)) continue;
    let isBad = isMisclassifiedImportedService({ platform: row.platform, name: row.name });

    if (!isBad && liveSupplierById) {
      const liveItem = liveSupplierById.get(row.serviceId);
      if (liveItem) {
        const strict = classifySupplierServicePlatform(liveItem.category, liveItem.name);
        if (
          !strict.platform ||
          strict.conflict ||
          strict.platform.toLowerCase() !== row.platform.trim().toLowerCase()
        ) {
          isBad = true;
        }
      }
    }

    if (isBad) {
      badIds.push(row.serviceId);
    }
  }

  for (const id of badIds) {
    await db.delete(customCatalogServices).where(eq(customCatalogServices.serviceId, id));
  }

  return { removedCount: badIds.length, removedIds: badIds };
}

function generateOrderCode(): string {
  const num = crypto.randomInt(1000, 9999);
  return `GP-${num}`;
}

function enrichOrderWithEta(
  orderRow: typeof orders.$inferSelect,
  avgTimeMap: Map<number, number>,
) {
  const eta = computeOrderEta({
    status: orderRow.status,
    quantity: orderRow.quantity,
    deliveredCount: orderRow.deliveredCount,
    createdAt: orderRow.createdAt,
    averageTimeMinutes: avgTimeMap.get(orderRow.serviceId) ?? null,
  });
  const {
    upstreamOrderId: _hiddenUpstreamOrderId,
    wholesaleCostPaise: _hiddenWholesaleCostPaise,
    ...customerSafeOrder
  } = orderRow;
  return {
    ...customerSafeOrder,
    estimatedMinutesRemaining: eta.estimatedMinutesRemaining,
    estimatedCompletionLabel: eta.estimatedCompletionLabel,
  };
}

async function syncSingleOrderStatus(
  orderRow: typeof orders.$inferSelect,
  settings: Awaited<ReturnType<typeof getOrInitSettings>>,
): Promise<{
  order: typeof orders.$inferSelect;
  autoRefunded: boolean;
  refundedUser?: typeof users.$inferSelect;
}> {
  if (
    !orderRow.upstreamOrderId ||
    !isSmmConfigured() ||
    orderRow.status === 'Completed' ||
    orderRow.status === 'Refunded' ||
    (orderRow.status === 'Partial' && orderRow.refundedPaise > 0)
  ) {
    return { order: orderRow, autoRefunded: false };
  }

  const live = await fetchWholesaleOrderStatus(orderRow.upstreamOrderId);
  const delivered = computeRealDeliveredCount({
    status: live.status,
    quantity: orderRow.quantity,
    remains: live.remains,
  });

  if (live.status === 'Refunded' || live.status === 'Partial') {
    return db.transaction(async (tx) => {
      const [lockedOrder] = await tx
        .select()
        .from(orders)
        .where(eq(orders.id, orderRow.id))
        .for('update')
        .limit(1);
      if (!lockedOrder) {
        return { order: orderRow, autoRefunded: false };
      }

      const existingRefunds = await tx
        .select({ id: walletLedger.id, amountPaise: walletLedger.amountPaise })
        .from(walletLedger)
        .where(
          and(
            eq(walletLedger.userUid, lockedOrder.userUid),
            eq(walletLedger.type, 'auto_refund'),
            eq(walletLedger.referenceId, lockedOrder.orderCode),
          ),
        );
      const ledgerRefundedPaise = existingRefunds.reduce(
        (acc, r) => acc + Math.max(0, r.amountPaise),
        0,
      );
      const alreadyRefundedPaise = Math.max(lockedOrder.refundedPaise, ledgerRefundedPaise);

      const refundCalc = computeIdempotentAutoRefund({
        status: live.status,
        chargedPaise: lockedOrder.chargedPaise,
        quantity: lockedOrder.quantity,
        remains: live.remains,
        alreadyRefundedPaise,
        orderCode: lockedOrder.orderCode,
      });

      const nextDelivered = live.status === 'Refunded' ? 0 : delivered;
      if (!refundCalc.shouldRefund || refundCalc.refundPaise <= 0) {
        const [updatedOrder] = await tx
          .update(orders)
          .set({
            status: live.status,
            deliveredCount: nextDelivered,
            startCount: live.startCount ?? lockedOrder.startCount,
            refundedPaise: alreadyRefundedPaise,
            updatedAt: new Date(),
          })
          .where(eq(orders.id, lockedOrder.id))
          .returning();
        return { order: updatedOrder ?? lockedOrder, autoRefunded: false };
      }

      const [updatedOrder] = await tx
        .update(orders)
        .set({
          status: live.status,
          deliveredCount: nextDelivered,
          startCount: live.startCount ?? lockedOrder.startCount,
          refundedPaise: refundCalc.totalRefundedPaise,
          refundedAt: lockedOrder.refundedAt ?? new Date(),
          updatedAt: new Date(),
        })
        .where(eq(orders.id, lockedOrder.id))
        .returning();

      const [u] = await tx
        .select()
        .from(users)
        .where(eq(users.uid, lockedOrder.userUid))
        .for('update')
        .limit(1);
      if (!u) {
        return { order: updatedOrder ?? lockedOrder, autoRefunded: false };
      }

      const restoredSpend = Math.max(0, u.totalSpentPaise - refundCalc.refundPaise);
      const restoredVip = calculateVipTier(restoredSpend, settings.goldVipMaxCapPct);
      const [updatedUser] = await tx
        .update(users)
        .set({
          walletBalancePaise: u.walletBalancePaise + refundCalc.refundPaise,
          totalSpentPaise: restoredSpend,
          vipTier: restoredVip.tier,
          updatedAt: new Date(),
        })
        .where(eq(users.uid, lockedOrder.userUid))
        .returning();

      await tx.insert(walletLedger).values({
        userUid: lockedOrder.userUid,
        type: 'auto_refund',
        amountPaise: refundCalc.refundPaise,
        title: refundCalc.ledgerTitle,
        referenceId: lockedOrder.orderCode,
      });

      return {
        order: updatedOrder ?? lockedOrder,
        autoRefunded: true,
        refundedUser: updatedUser,
      };
    });
  }

  const [updated] = await db
    .update(orders)
    .set({
      status: live.status,
      deliveredCount: delivered,
      startCount: live.startCount ?? orderRow.startCount,
      updatedAt: new Date(),
    })
    .where(eq(orders.id, orderRow.id))
    .returning();

  return { order: updated ?? orderRow, autoRefunded: false };
}

async function approvePendingDepositTx(utr: string): Promise<{
  deposit: typeof upiDeposits.$inferSelect;
  promoBonusPaise: number;
  promoCodeApplied: string | null;
  welcomeBonusPaise: number;
}> {
  return db.transaction(async (tx) => {
    const [deposit] = await tx
      .select()
      .from(upiDeposits)
      .where(eq(upiDeposits.utr, utr))
      .for('update')
      .limit(1);
    if (!deposit) throw new Error('NOT_FOUND');
    if (deposit.status !== 'pending') throw new Error(`ALREADY_PROCESSED:${deposit.status}`);

    // Row-lock user so welcome bonus and balance updates are strictly atomic
    const [userRow] = await tx
      .select()
      .from(users)
      .where(eq(users.uid, deposit.userUid))
      .for('update')
      .limit(1);
    if (!userRow) throw new Error('NOT_FOUND');

    const priorApproved = await tx
      .select({ utr: upiDeposits.utr })
      .from(upiDeposits)
      .where(
        and(
          eq(upiDeposits.userUid, deposit.userUid),
          eq(upiDeposits.status, 'approved'),
          ne(upiDeposits.utr, utr),
        ),
      )
      .limit(1);

    const [settingsRow] = await tx
      .select()
      .from(appSettings)
      .where(eq(appSettings.id, 'global'))
      .limit(1);

    await tx
      .update(upiDeposits)
      .set({ status: 'approved', reviewedAt: new Date() })
      .where(eq(upiDeposits.utr, utr));

    const welcomeEnabled = settingsRow ? Boolean(settingsRow.welcomeBonusEnabled) : true;
    const configuredWelcomePaise = Math.max(
      0,
      settingsRow?.welcomeBonusPaise ?? DEFAULT_WELCOME_BONUS_PAISE,
    );
    const configuredWelcomeMinPaise = Math.max(
      MIN_UPI_DEPOSIT_PAISE,
      settingsRow?.welcomeBonusMinDepositPaise ?? DEFAULT_WELCOME_BONUS_MIN_DEPOSIT_PAISE,
    );

    const qualifiesForWelcomeBonus =
      welcomeEnabled &&
      configuredWelcomePaise > 0 &&
      !userRow.welcomeBonusClaimed &&
      priorApproved.length === 0 &&
      deposit.amountPaise >= configuredWelcomeMinPaise;

    const welcomeBonusPaise = qualifiesForWelcomeBonus ? configuredWelcomePaise : 0;

    await tx
      .update(users)
      .set({
        walletBalancePaise: sql`${users.walletBalancePaise} + ${deposit.amountPaise + welcomeBonusPaise}`,
        welcomeBonusClaimed: qualifiesForWelcomeBonus ? true : userRow.welcomeBonusClaimed,
        updatedAt: new Date(),
      })
      .where(eq(users.uid, deposit.userUid));

    await tx.insert(walletLedger).values({
      userUid: deposit.userUid,
      type: 'upi_deposit',
      amountPaise: deposit.amountPaise,
      title: `UPI Deposit Approved (UTR ${utr})`,
      referenceId: utr,
    });

    if (welcomeBonusPaise > 0) {
      await tx.insert(walletLedger).values({
        userUid: deposit.userUid,
        type: 'welcome_bonus',
        amountPaise: welcomeBonusPaise,
        title: `First-Deposit Welcome Bonus (+₹${Math.round(welcomeBonusPaise / 100)})`,
        referenceId: utr,
      });
    }

    let promoBonusPaise = 0;
    let promoCodeApplied: string | null = null;
    const rawPromoCode = deposit.promoCode?.trim().toUpperCase();
    if (rawPromoCode) {
      const [promo] = await tx
        .select()
        .from(promoCodes)
        .where(eq(promoCodes.code, rawPromoCode))
        .for('update')
        .limit(1);

      const now = new Date();
      const notExpired = !promo?.expiresAt || promo.expiresAt.getTime() > now.getTime();
      if (
        promo &&
        promo.active &&
        notExpired &&
        promo.usedCount < promo.maxUses &&
        deposit.amountPaise >= promo.minDepositPaise &&
        promo.bonusPaise > 0
      ) {
        const existingRedemption = await tx
          .select({ id: promoRedemptions.id })
          .from(promoRedemptions)
          .where(
            and(
              eq(promoRedemptions.code, promo.code),
              eq(promoRedemptions.userUid, deposit.userUid),
            ),
          )
          .limit(1);

        if (!existingRedemption[0]) {
          await tx.insert(promoRedemptions).values({
            code: promo.code,
            userUid: deposit.userUid,
            depositUtr: utr,
            bonusPaise: promo.bonusPaise,
          });
          await tx
            .update(promoCodes)
            .set({ usedCount: promo.usedCount + 1 })
            .where(eq(promoCodes.code, promo.code));
          await tx
            .update(users)
            .set({
              walletBalancePaise: sql`${users.walletBalancePaise} + ${promo.bonusPaise}`,
              updatedAt: new Date(),
            })
            .where(eq(users.uid, deposit.userUid));
          await tx.insert(walletLedger).values({
            userUid: deposit.userUid,
            type: 'promo_bonus',
            amountPaise: promo.bonusPaise,
            title: `Promo Code Bonus (${promo.code})`,
            referenceId: utr,
          });
          promoBonusPaise = promo.bonusPaise;
          promoCodeApplied = promo.code;
        }
      }
    }

    return { deposit, promoBonusPaise, promoCodeApplied, welcomeBonusPaise };
  });
}

async function rejectPendingDepositTx(utr: string): Promise<typeof upiDeposits.$inferSelect> {
  return db.transaction(async (tx) => {
    const [deposit] = await tx
      .select()
      .from(upiDeposits)
      .where(eq(upiDeposits.utr, utr))
      .for('update')
      .limit(1);
    if (!deposit) throw new Error('NOT_FOUND');
    if (deposit.status !== 'pending') throw new Error(`ALREADY_PROCESSED:${deposit.status}`);

    const [updated] = await tx
      .update(upiDeposits)
      .set({ status: 'rejected', reviewedAt: new Date() })
      .where(eq(upiDeposits.utr, utr))
      .returning();
    return updated ?? deposit;
  });
}

async function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(createPublicAssetCacheMiddleware());
  app.use(createHttpCompressionMiddleware());
  app.use(express.json({ limit: '10mb' }));

  // Route-level rate limiters (keyed by authenticated UID with IP fallback)
  const assistantLimiter = createRateLimitMiddleware({
    prefix: 'assistant',
    windowMs: 60_000,
    maxRequests: 20,
    message: 'Too many Growth Assistant messages in a minute.',
  });
  const screenshotLimiter = createRateLimitMiddleware({
    prefix: 'screenshot',
    windowMs: 60_000,
    maxRequests: 6,
    message: 'Too many screenshot verification requests.',
  });
  const depositLimiter = createRateLimitMiddleware({
    prefix: 'deposit',
    windowMs: 10 * 60_000,
    maxRequests: 8,
    message: 'Too many UPI deposit submissions.',
  });
  const orderLimiter = createRateLimitMiddleware({
    prefix: 'order',
    windowMs: 60_000,
    maxRequests: 15,
    message: 'Too many order requests in a minute.',
  });
  const redeemTokenLimiter = createRateLimitMiddleware({
    prefix: 'redeem-token',
    windowMs: 10 * 60_000,
    maxRequests: 8,
    message: 'Too many Mystery Token attempts.',
  });
  const refillLimiter = createRateLimitMiddleware({
    prefix: 'refill',
    windowMs: 5 * 60_000,
    maxRequests: 10,
    message: 'Too many refill requests.',
  });
  const adminUnlockLimiter = createRateLimitMiddleware({
    prefix: 'admin-unlock',
    windowMs: 15 * 60_000,
    maxRequests: 12,
    message: 'Too many Founder Console unlock attempts.',
  });
  const adminUnlockBruteForce = new BruteForceGuard({
    maxFailures: 5,
    windowMs: 15 * 60_000,
    lockoutMs: 15 * 60_000,
  });
  const savedProfileLimiter = createRateLimitMiddleware({
    prefix: 'saved-profiles',
    windowMs: 5 * 60_000,
    maxRequests: 25,
    message: 'Too many saved profile updates.',
  });
  const membershipLimiter = createRateLimitMiddleware({
    prefix: 'membership-purchase',
    windowMs: 5 * 60_000,
    maxRequests: 10,
    message: 'Too many membership purchase attempts.',
  });

  // Auto-upgrade legacy banner text and clean misclassified imported services on startup
  void getOrInitSettings().catch((err) => {
    console.warn('Settings bootstrap skipped:', err instanceof Error ? err.message : String(err));
  });
  void cleanupMisclassifiedImportedServices()
    .then(({ removedCount }) => {
      if (removedCount > 0) {
        console.log(`[Catalog Hygiene] Cleaned ${removedCount} misclassified imported services on startup.`);
      }
    })
    .catch((err) => {
      console.warn('Catalog hygiene startup check skipped:', err instanceof Error ? err.message : String(err));
    });

  async function getUserWeeklyStreak(uid: string) {
    const windowStart = new Date(Date.now() - WEEKLY_STREAK_WINDOW_MS);
    const [recentOrders, latestClaim] = await Promise.all([
      db
        .select({
          status: orders.status,
          chargedPaise: orders.chargedPaise,
          createdAt: orders.createdAt,
        })
        .from(orders)
        .where(and(eq(orders.userUid, uid), gte(orders.createdAt, windowStart))),
      db
        .select({ createdAt: weeklyStreakClaims.createdAt })
        .from(weeklyStreakClaims)
        .where(eq(weeklyStreakClaims.userUid, uid))
        .orderBy(desc(weeklyStreakClaims.createdAt))
        .limit(1),
    ]);

    return computeWeeklyStreakStatus({
      orders: recentOrders,
      lastClaimAt: latestClaim[0]?.createdAt ?? null,
    });
  }

  const publicCatalogLimiter = createRateLimitMiddleware({
    prefix: 'public-catalog',
    windowMs: 60_000,
    maxRequests: 60,
    message: 'Too many catalog preview requests.',
  });
  const promoValidateLimiter = createRateLimitMiddleware({
    prefix: 'promo-validate',
    windowMs: 5 * 60_000,
    maxRequests: 20,
    message: 'Too many promo code checks.',
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, brand: 'GOD PANEL' });
  });

  // Public, read-only Live Price Preview catalog (ZERO wholesale rates, ZERO supplier info, ZERO WhatsApp/user data)
  app.get('/api/public/catalog', publicCatalogLimiter, async (_req, res) => {
    try {
      const settings = await getOrInitSettings();
      const catalog = await buildCatalogWithOverrides(settings.globalMarkupPct, false);
      const publicServices: PublicCatalogService[] = catalog.map((s) => ({
        id: s.id,
        platform: s.platform,
        subCategory: s.subCategory,
        linkType: s.linkType,
        name: s.name,
        tag: s.tag,
        effectiveSellPer1kPaise: s.effectiveSellPer1kPaise,
        per100Paise: s.per100Paise,
        minQty: s.minQty,
        maxQty: s.maxQty,
        refillProtected: s.refillProtected,
      }));
      res.json({ services: publicServices });
    } catch (error) {
      console.error('Public catalog failed:', error);
      res.status(500).json({ error: 'Unable to load service prices right now.' });
    }
  });

  // Authenticated merged catalog endpoints (with live supplier minQty & maxQty overlay)
  const handleAuthenticatedCatalog = async (_req: express.Request, res: express.Response) => {
    try {
      const settings = await getOrInitSettings();
      const catalog = await buildCatalogWithOverrides(settings.globalMarkupPct, false);
      res.json({ services: catalog });
    } catch (error) {
      console.error('Catalog load failed:', error);
      res.status(500).json({ error: 'Unable to load services right now.' });
    }
  };
  app.get('/api/catalog', requireAuth, handleAuthenticatedCatalog);
  app.get('/api/services', requireAuth, handleAuthenticatedCatalog);

  // Live Promo Code validation for Add Funds modal
  app.post('/api/promos/validate', requireAuth, promoValidateLimiter, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const code = String(req.body?.code ?? '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '');
      const amountInr = Number(req.body?.amountInr ?? 0);
      const amountPaise = Number.isFinite(amountInr) ? Math.round(amountInr * 100) : 0;

      if (code.length < 3 || code.length > 24) {
        res.status(400).json({ valid: false, error: 'Enter a valid promo code.' });
        return;
      }

      const [promo] = await db
        .select()
        .from(promoCodes)
        .where(eq(promoCodes.code, code))
        .limit(1);

      if (!promo || !promo.active) {
        res.status(404).json({ valid: false, error: 'Promo code is invalid or paused.' });
        return;
      }
      if (promo.expiresAt && promo.expiresAt.getTime() <= Date.now()) {
        res.status(410).json({ valid: false, error: 'This promo code has expired.' });
        return;
      }
      if (promo.usedCount >= promo.maxUses) {
        res.status(410).json({ valid: false, error: 'This promo code has reached its redemption limit.' });
        return;
      }

      const existing = await db
        .select({ id: promoRedemptions.id })
        .from(promoRedemptions)
        .where(and(eq(promoRedemptions.code, promo.code), eq(promoRedemptions.userUid, uid)))
        .limit(1);
      if (existing[0]) {
        res.status(409).json({ valid: false, error: 'You have already used this promo code.' });
        return;
      }

      const pendingWithSamePromo = await db
        .select({ utr: upiDeposits.utr })
        .from(upiDeposits)
        .where(
          and(
            eq(upiDeposits.userUid, uid),
            eq(upiDeposits.promoCode, promo.code),
            eq(upiDeposits.status, 'pending'),
          ),
        )
        .limit(1);
      if (pendingWithSamePromo[0]) {
        res.status(409).json({
          valid: false,
          error: 'You already have a pending deposit using this promo code.',
        });
        return;
      }

      if (amountPaise > 0 && amountPaise < promo.minDepositPaise) {
        const minInr = Math.ceil(promo.minDepositPaise / 100);
        res.status(400).json({
          valid: false,
          minDepositPaise: promo.minDepositPaise,
          bonusPaise: promo.bonusPaise,
          error: `Deposit at least ₹${minInr.toLocaleString('en-IN')} to unlock +₹${Math.round(promo.bonusPaise / 100)} bonus with ${promo.code}.`,
        });
        return;
      }

      res.json({
        valid: true,
        code: promo.code,
        bonusPaise: promo.bonusPaise,
        minDepositPaise: promo.minDepositPaise,
        message: `${promo.code} applied · +₹${Math.round(promo.bonusPaise / 100)} bonus credited on approval!`,
      });
    } catch (error) {
      console.error('Promo validation failed:', error);
      res.status(500).json({ valid: false, error: 'Unable to verify promo code right now.' });
    }
  });

  // Sync authenticated Google user into PostgreSQL & return full workspace bundle
  app.post('/api/auth/sync', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = (req.user!.email ?? '').trim().toLowerCase();
      const displayName =
        (req.user!.name as string | undefined)?.trim() ||
        email.split('@')[0] ||
        'Creator';
      const founderFlag = isFounderUser(req.user);
      const refCodeParam =
        typeof req.body?.referralCode === 'string'
          ? req.body.referralCode.trim().toUpperCase().slice(0, 32)
          : null;

      const [settings] = await Promise.all([getOrInitSettings(), ensureDefaultSeedToken()]);

      const existingRows = await db
        .select()
        .from(users)
        .where(eq(users.uid, uid))
        .limit(1);

      let userRow = existingRows[0];
      if (!userRow) {
        let validReferrerUid: string | null = null;
        if (refCodeParam) {
          const refOwner = await db
            .select({ uid: users.uid })
            .from(users)
            .where(eq(users.referralCode, refCodeParam))
            .limit(1);
          if (refOwner[0] && refOwner[0].uid !== uid) {
            validReferrerUid = refOwner[0].uid;
          }
        }
        const generatedCode = generateReferralCode(displayName, uid);
        const welcomeVaultExpiresAt = new Date(Date.now() + VAULT_EXPIRY_MS);
        const inserted = await db
          .insert(users)
          .values({
            uid,
            email,
            displayName: displayName.slice(0, 120),
            walletBalancePaise: 0,
            totalSpentPaise: 0,
            vipTier: 'Starter',
            vaultBalancePaise: WELCOME_VAULT_PAISE,
            vaultExpiresAt: welcomeVaultExpiresAt,
            referralCode: generatedCode,
            referredBy: validReferrerUid,
            isAdmin: founderFlag,
            isSuspended: false,
          })
          .onConflictDoUpdate({
            target: users.uid,
            set: {
              email,
              displayName: displayName.slice(0, 120),
              isAdmin: founderFlag,
              updatedAt: new Date(),
            },
          })
          .returning();
        userRow = inserted[0];
      } else if (userRow.isAdmin !== founderFlag || userRow.email !== email) {
        const updated = await db
          .update(users)
          .set({
            email,
            displayName: displayName.slice(0, 120),
            isAdmin: founderFlag,
            updatedAt: new Date(),
          })
          .where(eq(users.uid, uid))
          .returning();
        userRow = updated[0];
      }

      const [
        userOrders,
        recent30dOrders,
        userLedger,
        userDeposits,
        userSavedProfiles,
        weeklyStreak,
        catalog,
      ] = await Promise.all([
        db
          .select()
          .from(orders)
          .where(eq(orders.userUid, uid))
          .orderBy(desc(orders.createdAt))
          .limit(50),
        getUserOrdersLast30d(uid),
        db
          .select()
          .from(walletLedger)
          .where(eq(walletLedger.userUid, uid))
          .orderBy(desc(walletLedger.createdAt))
          .limit(50),
        db
          .select()
          .from(upiDeposits)
          .where(eq(upiDeposits.userUid, uid))
          .orderBy(desc(upiDeposits.createdAt))
          .limit(20),
        db
          .select()
          .from(savedProfiles)
          .where(eq(savedProfiles.userUid, uid))
          .orderBy(desc(savedProfiles.createdAt))
          .limit(5),
        getUserWeeklyStreak(uid),
        buildCatalogWithOverrides(settings.globalMarkupPct, false),
      ]);

      const avgTimeMap = getCachedAverageTimeSnapshot();
      const safeDeposits = userDeposits.map((d) => ({ ...d, screenshotDataUrl: undefined }));
      const pendingDeposits = safeDeposits
        .filter((d) => d.status === 'pending')
        .map((d) => ({
          utr: d.utr,
          amountPaise: d.amountPaise,
          createdAt: d.createdAt,
        }));
      res.json({
        user: toUserProfile(userRow, settings.goldVipMaxCapPct, recent30dOrders),
        settings: toPublicSettings(settings),
        services: catalog,
        orders: userOrders.map((o) => enrichOrderWithEta(o, avgTimeMap)),
        ledger: userLedger,
        deposits: safeDeposits,
        pendingDeposits,
        savedProfiles: userSavedProfiles,
        weeklyStreak,
      });
    } catch (error) {
      console.error('Auth sync failed:', error);
      res.status(500).json({ error: 'Unable to load your workspace right now.' });
    }
  });

  // Phase 3: Gemini Vision Payment Screenshot Auto-Check
  app.post('/api/verify-screenshot', requireAuth, screenshotLimiter, async (req: AuthRequest, res) => {
    try {
      const imageBase64 = String(req.body?.imageBase64 ?? '').trim();
      const mimeType = String(req.body?.mimeType ?? 'image/png').trim();
      if (!imageBase64 || !/^image\/(png|jpeg|jpg|webp)$/i.test(mimeType)) {
        res.status(400).json({ error: 'Please upload a valid PNG, JPG, or WebP payment screenshot.' });
        return;
      }
      const cleanBase64 = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
      const settings = await getOrInitSettings();
      const extracted = await verifyPaymentScreenshot({
        base64Data: cleanBase64,
        mimeType,
        targetUpiId: settings.receivingUpiId,
      });
      res.json(extracted);
    } catch (error) {
      console.error('Screenshot check error:', error);
      res.status(502).json({
        error:
          'Could not auto-read that screenshot right now. Please enter the amount and 12-digit UTR manually.',
      });
    }
  });

  // Phase 3: Duplicate-UTR Fraud Lock (PostgreSQL atomic transaction)
  app.post('/api/deposits', requireAuth, depositLimiter, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const settings = await getOrInitSettings();
      const amountInr = Number(req.body?.amountInr);
      const utr = String(req.body?.utr ?? '').trim();
      const aiVerified = Boolean(req.body?.aiVerified);
      const aiSummary =
        typeof req.body?.aiSummary === 'string' ? req.body.aiSummary.slice(0, 240) : null;
      const rawPromoCode =
        typeof req.body?.promoCode === 'string'
          ? req.body.promoCode
              .trim()
              .toUpperCase()
              .replace(/[^A-Z0-9_-]/g, '')
              .slice(0, 24)
          : '';
      const idempotencyKey = sanitizeIdempotencyKey(req.body?.idempotencyKey);

      if (idempotencyKey) {
        const [existingByKey] = await db
          .select()
          .from(upiDeposits)
          .where(and(eq(upiDeposits.userUid, uid), eq(upiDeposits.idempotencyKey, idempotencyKey)))
          .limit(1);
        if (existingByKey) {
          res.status(200).json({
            deposit: { ...existingByKey, screenshotDataUrl: undefined },
            deduplicated: true,
          });
          return;
        }
      }

      const screenshotValidation = validateScreenshotDataUrl(req.body?.screenshotDataUrl);
      if (!screenshotValidation.ok) {
        res.status(400).json({ error: screenshotValidation.error });
        return;
      }

      const amountValidation = validateDepositAmountInr(amountInr, settings.minUpiDepositPaise);
      if (!amountValidation.ok) {
        res.status(400).json({ error: amountValidation.error });
        return;
      }
      if (!validateUtr(utr)) {
        res.status(400).json({ error: 'Please enter a valid 12-digit numeric UTR number.' });
        return;
      }

      const amountPaise = amountValidation.amountPaise;
      const userRows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
      if (!userRows[0]) {
        res.status(404).json({ error: 'Account profile not initialized. Please reload.' });
        return;
      }
      if (userRows[0].isSuspended) {
        res.status(403).json({ error: 'Account is currently suspended. Contact WhatsApp support.' });
        return;
      }

      let validatedPromoCode: string | null = null;
      if (rawPromoCode) {
        const [promo] = await db
          .select()
          .from(promoCodes)
          .where(eq(promoCodes.code, rawPromoCode))
          .limit(1);
        if (!promo || !promo.active) {
          res.status(400).json({ error: 'Promo code is invalid or paused.' });
          return;
        }
        if (promo.expiresAt && promo.expiresAt.getTime() <= Date.now()) {
          res.status(400).json({ error: 'This promo code has expired.' });
          return;
        }
        if (promo.usedCount >= promo.maxUses) {
          res.status(400).json({ error: 'This promo code has reached its redemption limit.' });
          return;
        }
        if (amountPaise < promo.minDepositPaise) {
          const minInr = Math.ceil(promo.minDepositPaise / 100);
          res.status(400).json({
            error: `Promo ${promo.code} requires a minimum deposit of ₹${minInr.toLocaleString('en-IN')}.`,
          });
          return;
        }
        const [alreadyUsed] = await db
          .select({ id: promoRedemptions.id })
          .from(promoRedemptions)
          .where(and(eq(promoRedemptions.code, promo.code), eq(promoRedemptions.userUid, uid)))
          .limit(1);
        if (alreadyUsed) {
          res.status(409).json({ error: 'You have already redeemed this promo code.' });
          return;
        }
        const [pendingSame] = await db
          .select({ utr: upiDeposits.utr })
          .from(upiDeposits)
          .where(
            and(
              eq(upiDeposits.userUid, uid),
              eq(upiDeposits.promoCode, promo.code),
              eq(upiDeposits.status, 'pending'),
            ),
          )
          .limit(1);
        if (pendingSame) {
          res.status(409).json({
            error: 'You already have a pending deposit with this promo code.',
          });
          return;
        }
        validatedPromoCode = promo.code;
      }

      const created = await db.transaction(async (tx) => {
        if (idempotencyKey) {
          const [existingKeyRow] = await tx
            .select()
            .from(upiDeposits)
            .where(and(eq(upiDeposits.userUid, uid), eq(upiDeposits.idempotencyKey, idempotencyKey)))
            .limit(1);
          if (existingKeyRow) {
            return { row: existingKeyRow, deduplicated: true };
          }
        }
        const existing = await tx
          .select({ utr: upiDeposits.utr })
          .from(upiDeposits)
          .where(eq(upiDeposits.utr, utr))
          .limit(1);
        if (existing[0]) {
          return null;
        }
        const rows = await tx
          .insert(upiDeposits)
          .values({
            utr,
            userUid: uid,
            userEmail: userRows[0].email,
            userName: userRows[0].displayName,
            amountPaise,
            aiVerified,
            aiSummary,
            screenshotDataUrl: screenshotValidation.value,
            promoCode: validatedPromoCode,
            idempotencyKey,
            status: 'pending',
          })
          .returning();
        return { row: rows[0], deduplicated: false };
      });

      if (!created) {
        res.status(409).json({ error: 'This 12-digit UTR has already been submitted.' });
        return;
      }

      res.status(created.deduplicated ? 200 : 201).json({
        deposit: { ...created.row, screenshotDataUrl: undefined },
        deduplicated: created.deduplicated,
      });
    } catch (error) {
      const pgCode = (error as { code?: string; cause?: { code?: string } })?.code ??
        (error as { cause?: { code?: string } })?.cause?.code;
      if (pgCode === '23505') {
        const key = sanitizeIdempotencyKey(req.body?.idempotencyKey);
        if (key && req.user?.uid) {
          const [existingByKey] = await db
            .select()
            .from(upiDeposits)
            .where(and(eq(upiDeposits.userUid, req.user.uid), eq(upiDeposits.idempotencyKey, key)))
            .limit(1);
          if (existingByKey) {
            res.status(200).json({
              deposit: { ...existingByKey, screenshotDataUrl: undefined },
              deduplicated: true,
            });
            return;
          }
        }
        res.status(409).json({ error: 'This 12-digit UTR has already been submitted.' });
        return;
      }
      console.error('Deposit submission error:', error);
      res.status(500).json({ error: 'Failed to submit deposit request.' });
    }
  });

  // Pre-Confirm Live Order Verification (4 real checks BEFORE any wallet debit)
  app.post('/api/order/verify', requireAuth, orderLimiter, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const serviceId = Number(req.body?.serviceId);
      const quantity = Math.floor(Number(req.body?.quantity));
      const isMass = Boolean(req.body?.mode === 'mass' || Array.isArray(req.body?.links));
      const rawLinks: string[] = isMass
        ? (Array.isArray(req.body?.links) ? req.body.links : []).map((v: unknown) => String(v ?? ''))
        : [String(req.body?.link ?? '')];

      const steps: PreOrderVerifyStep[] = [];
      const service = await resolveServiceById(serviceId);
      if (!service) {
        steps.push({
          id: 'link_type',
          label: 'Link & Service Type Check',
          status: 'failed',
          detail: 'Selected service could not be found. Pick an active package and try again.',
        });
        res.json({
          ok: false,
          steps,
          failedStepId: 'link_type',
          error: 'Selected service could not be found.',
        });
        return;
      }

      // STEP 1: Link Platform & Strict Content-Type Validation (with 1-Tap Switch suggestion)
      const serviceLinkType = deriveServiceLinkType(
        service.platform,
        service.subCategory,
        service.name,
        service.tag,
      );
      const normalizedLinks: string[] = [];
      for (let i = 0; i < rawLinks.length; i++) {
        const check = validateOrderLinkForPlatform({
          rawLink: rawLinks[i],
          platform: service.platform,
          subCategory: service.subCategory,
          serviceName: service.name,
          linkType: serviceLinkType,
        });
        if (!check.ok) {
          const msg = isMass ? `Line ${i + 1}: ${check.error}` : check.error;
          const settingsForSwitch = await getOrInitSettings();
          const activeCatalog = await buildCatalogWithOverrides(
            settingsForSwitch.globalMarkupPct,
            false,
          );
          const suggested = findBestMatchingServiceForLink(rawLinks[i], activeCatalog, service.id);
          steps.push({
            id: 'link_type',
            label: 'Link & Service Type Check',
            status: 'failed',
            detail: msg,
          });
          res.json({
            ok: false,
            steps,
            failedStepId: 'link_type',
            error: msg,
            detectedPlatform: check.detectedPlatform,
            expectedLinkType: check.expectedLinkType,
            detectedLinkType: check.detectedLinkType,
            suggestedServiceId: suggested?.id ?? null,
            suggestedServiceName: suggested?.name ?? null,
            suggestedPlatform: suggested?.platform ?? null,
          });
          return;
        }
        normalizedLinks.push(check.normalizedLink);
      }

      if (
        isMass &&
        (normalizedLinks.length < MASS_ORDER_MIN_LINKS || normalizedLinks.length > MASS_ORDER_MAX_LINKS)
      ) {
        const msg = `Mass Order requires between ${MASS_ORDER_MIN_LINKS} and ${MASS_ORDER_MAX_LINKS} valid links.`;
        steps.push({
          id: 'link_type',
          label: 'Link & Service Type Check',
          status: 'failed',
          detail: msg,
        });
        res.json({ ok: false, steps, failedStepId: 'link_type', error: msg });
        return;
      }

      steps.push({
        id: 'link_type',
        label: 'Link & Service Type Check',
        status: 'passed',
        detail: isMass
          ? `${normalizedLinks.length} ${service.platform} links match ${service.subCategory}`
          : `Valid ${service.platform} ${service.subCategory} link`,
      });

      // STEP 2: Live Public URL Reachability Check (3s timeout, SSRF-safe allowlist)
      const reachabilityTargets = normalizedLinks.slice(0, isMass ? 3 : 1);
      const reachabilityResults = await Promise.all(
        reachabilityTargets.map((u) => verifyPublicSocialLinkReachability(u)),
      );
      const failedReachIdx = reachabilityResults.findIndex((r) => !r.ok);
      if (failedReachIdx !== -1) {
        const fail = reachabilityResults[failedReachIdx];
        const msg = isMass ? `Link ${failedReachIdx + 1}: ${fail.detail}` : fail.detail;
        steps.push({
          id: 'reachability',
          label: 'Live Link Reachability',
          status: 'failed',
          detail: msg,
        });
        res.json({
          ok: false,
          steps,
          failedStepId: 'reachability',
          error: msg,
          normalizedLink: normalizedLinks[0],
        });
        return;
      }
      const anyGraceful = reachabilityResults.some((r) => r.graceful);
      steps.push({
        id: 'reachability',
        label: 'Live Link Reachability',
        status: 'passed',
        graceful: anyGraceful,
        detail: anyGraceful
          ? 'Link format verified — ensure account is Public'
          : 'Public link is reachable and ready',
      });

      // STEP 3: Duplicate Active Order Check (same user + same normalized link + same serviceId)
      const recentUserOrders = await db
        .select({
          orderCode: orders.orderCode,
          serviceId: orders.serviceId,
          link: orders.link,
          status: orders.status,
        })
        .from(orders)
        .where(and(eq(orders.userUid, uid), eq(orders.serviceId, service.id)))
        .orderBy(desc(orders.createdAt))
        .limit(40);

      for (let i = 0; i < normalizedLinks.length; i++) {
        const dup = hasDuplicateActiveOrder(recentUserOrders, service.id, normalizedLinks[i]);
        if (dup.duplicate) {
          const codePart = dup.existingOrderCode ? ` (#${dup.existingOrderCode})` : '';
          const msg = isMass
            ? `Link ${i + 1} already has an active order${codePart} for this package. Wait for it to finish before reordering.`
            : `You already have an active order${codePart} running on this link for this package. Wait for it to complete first.`;
          steps.push({
            id: 'duplicate',
            label: 'Duplicate Active Order Check',
            status: 'failed',
            detail: msg,
          });
          res.json({
            ok: false,
            steps,
            failedStepId: 'duplicate',
            error: msg,
            normalizedLink: normalizedLinks[0],
          });
          return;
        }
      }

      steps.push({
        id: 'duplicate',
        label: 'Duplicate Active Order Check',
        status: 'passed',
        detail: 'No conflicting active order on this link',
      });

      // STEP 4: Service Limits, Wallet Balance & Live Fulfillment Readiness Check
      if (!Number.isFinite(quantity) || quantity < service.minQty || quantity > service.maxQty) {
        const msg = `Quantity must be between ${service.minQty.toLocaleString('en-IN')} and ${service.maxQty.toLocaleString('en-IN')}.`;
        steps.push({
          id: 'readiness',
          label: 'Wallet & Fulfillment Readiness',
          status: 'failed',
          detail: msg,
        });
        res.json({ ok: false, steps, failedStepId: 'readiness', error: msg });
        return;
      }

      const [settings, overrides, liveRates, userRows, supplierBal] = await Promise.all([
        getOrInitSettings(),
        db
          .select()
          .from(serviceOverrides)
          .where(eq(serviceOverrides.serviceId, serviceId))
          .limit(1),
        getCachedWholesaleRates(),
        db.select().from(users).where(eq(users.uid, uid)).limit(1),
        getCachedWholesaleBalancePaise(),
      ]);

      const userRow = userRows[0];
      if (!userRow) {
        const msg = 'Account profile not found. Please sign in again.';
        steps.push({ id: 'readiness', label: 'Wallet & Fulfillment Readiness', status: 'failed', detail: msg });
        res.json({ ok: false, steps, failedStepId: 'readiness', error: msg });
        return;
      }
      if (userRow.isSuspended) {
        const msg = 'Your account is suspended. Contact WhatsApp support.';
        steps.push({ id: 'readiness', label: 'Wallet & Fulfillment Readiness', status: 'failed', detail: msg });
        res.json({ ok: false, steps, failedStepId: 'readiness', error: msg });
        return;
      }
      if (settings.maintenanceMode && !isFounderUser(req.user)) {
        const msg = 'GOD PANEL is briefly in maintenance mode. Please try again in a few minutes.';
        steps.push({ id: 'readiness', label: 'Wallet & Fulfillment Readiness', status: 'failed', detail: msg });
        res.json({ ok: false, steps, failedStepId: 'readiness', error: msg });
        return;
      }
      if (overrides[0]?.hidden) {
        const msg = 'This service is temporarily paused. Please choose another package.';
        steps.push({ id: 'readiness', label: 'Wallet & Fulfillment Readiness', status: 'failed', detail: msg });
        res.json({ ok: false, steps, failedStepId: 'readiness', error: msg });
        return;
      }

      const nowMs = Date.now();
      const cutoff30d = new Date(nowMs - SPEND_LADDER_WINDOW_MS);
      const recent30dOrders = await db
        .select({
          status: orders.status,
          chargedPaise: orders.chargedPaise,
          createdAt: orders.createdAt,
        })
        .from(orders)
        .where(and(eq(orders.userUid, uid), gte(orders.createdAt, cutoff30d)));

      const spend30dPaise = computeRolling30dSpendPaise(recent30dOrders, nowMs);
      const ladder = calculateSpendLadder(spend30dPaise);
      const hotStreak = calculateHotStreakStatus(recent30dOrders, nowMs);
      const membership = getEffectiveMembershipStatus(
        userRow.membershipTier,
        userRow.membershipExpiresAt,
        nowMs,
      );
      const vault = getEffectiveVaultStatus(
        userRow.vaultBalancePaise,
        userRow.vaultExpiresAt,
        nowMs,
      );

      const customSell = overrides[0]?.customSellPer1kPaise ?? null;
      const liveWholesale = liveRates.get(serviceId) ?? null;

      let totalPayablePaise = 0;
      let totalWholesalePaise = 0;

      if (isMass) {
        const perLinkPricing = calculateOrderPricing({
          service,
          quantity,
          membershipDiscountPct: membership.discountPct,
          spendLadderPct: ladder.discountPct,
          hotStreakPct: hotStreak.discountPct,
          vaultBalancePaise: 0,
          globalMarkupPct: settings.globalMarkupPct,
          customSellPer1kPaise: customSell,
          liveWholesalePer1kPaise: liveWholesale,
        });
        if (
          perLinkPricing.isBelowProfitFloor ||
          perLinkPricing.afterDiscountPaise < perLinkPricing.minProfitChargedPaise
        ) {
          const msg = 'This package rate is currently refreshing. Please pick another package.';
          steps.push({ id: 'readiness', label: 'Wallet & Fulfillment Readiness', status: 'failed', detail: msg });
          res.json({ ok: false, steps, failedStepId: 'readiness', error: msg });
          return;
        }
        const totalAfterDiscount = perLinkPricing.afterDiscountPaise * normalizedLinks.length;
        const maxPerLinkVault = Math.max(
          0,
          perLinkPricing.afterDiscountPaise - perLinkPricing.minProfitChargedPaise,
        );
        let totalVaultRedeemed = 0;
        if (vault.active && vault.balancePaise > 0 && totalAfterDiscount >= VAULT_MIN_UNLOCK_ORDER_PAISE) {
          totalVaultRedeemed = Math.min(
            vault.balancePaise,
            Math.floor(totalAfterDiscount * VAULT_MAX_ORDER_SHARE),
            maxPerLinkVault * normalizedLinks.length,
          );
        }
        totalPayablePaise = totalAfterDiscount - totalVaultRedeemed;
        totalWholesalePaise = perLinkPricing.wholesaleCostPaise * normalizedLinks.length;
      } else {
        const pricing = calculateOrderPricing({
          service,
          quantity,
          membershipDiscountPct: membership.discountPct,
          spendLadderPct: ladder.discountPct,
          hotStreakPct: hotStreak.discountPct,
          vaultBalancePaise: vault.active ? vault.balancePaise : 0,
          globalMarkupPct: settings.globalMarkupPct,
          customSellPer1kPaise: customSell,
          liveWholesalePer1kPaise: liveWholesale,
        });
        if (
          pricing.isBelowProfitFloor ||
          pricing.chargedPaise < pricing.minProfitChargedPaise
        ) {
          const msg = 'This package rate is currently refreshing. Please pick another package.';
          steps.push({ id: 'readiness', label: 'Wallet & Fulfillment Readiness', status: 'failed', detail: msg });
          res.json({ ok: false, steps, failedStepId: 'readiness', error: msg });
          return;
        }
        totalPayablePaise = pricing.chargedPaise;
        totalWholesalePaise = pricing.wholesaleCostPaise;
      }

      if (totalPayablePaise > MAX_DB_SAFE_INT || totalWholesalePaise > MAX_DB_SAFE_INT) {
        const msg = 'Order total exceeds single-order transaction limit. Split into smaller orders.';
        steps.push({ id: 'readiness', label: 'Wallet & Fulfillment Readiness', status: 'failed', detail: msg });
        res.json({ ok: false, steps, failedStepId: 'readiness', error: msg });
        return;
      }

      if (userRow.walletBalancePaise < totalPayablePaise) {
        const shortfall = (totalPayablePaise - userRow.walletBalancePaise) / 100;
        const msg = `Wallet balance is short by ₹${shortfall.toFixed(2)}. Add funds via 0%-fee UPI (Min ₹29).`;
        steps.push({
          id: 'readiness',
          label: 'Wallet & Fulfillment Readiness',
          status: 'failed',
          detail: msg,
        });
        res.json({
          ok: false,
          steps,
          failedStepId: 'readiness',
          error: msg,
          insufficientBalance: true,
          totalPayablePaise,
        });
        return;
      }

      // White-label fulfillment readiness check (NEVER expose supplier name or supplier balance!)
      if (
        !supplierBal.configured ||
        (supplierBal.balancePaise !== null && supplierBal.balancePaise < totalWholesalePaise)
      ) {
        const msg = 'Service temporarily busy, please try again in a few minutes';
        steps.push({
          id: 'readiness',
          label: 'Wallet & Fulfillment Readiness',
          status: 'failed',
          detail: msg,
        });
        res.json({ ok: false, steps, failedStepId: 'readiness', error: msg });
        return;
      }

      steps.push({
        id: 'readiness',
        label: 'Wallet & Fulfillment Readiness',
        status: 'passed',
        detail: 'Wallet & instant dispatch queue verified',
      });

      res.json({
        ok: true,
        steps,
        normalizedLink: normalizedLinks[0],
        totalPayablePaise,
      });
    } catch (error) {
      console.error('Pre-order verify failed:', error);
      res.status(500).json({
        ok: false,
        steps: [
          {
            id: 'readiness',
            label: 'Wallet & Fulfillment Readiness',
            status: 'failed',
            detail: 'Unable to verify order right now. Please try again.',
          },
        ],
        failedStepId: 'readiness',
        error: 'Unable to verify order right now. Please try again.',
      });
    }
  });

  // Phase 4: Live Profit-Floor & Atomic Order Route with Automatic Refund Guard
  app.post('/api/order', requireAuth, orderLimiter, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const serviceId = Number(req.body?.serviceId);
      const rawLinkInput = String(req.body?.link ?? '');
      const quantity = Math.floor(Number(req.body?.quantity));
      const dripFeed = Boolean(req.body?.dripFeed);
      const runs = dripFeed ? Math.min(10, Math.max(2, Math.floor(Number(req.body?.runs ?? 2)))) : 1;
      const intervalMinutes = dripFeed
        ? Math.min(1440, Math.max(15, Math.floor(Number(req.body?.intervalMinutes ?? 60))))
        : 60;
      const idempotencyKey = sanitizeIdempotencyKey(req.body?.idempotencyKey);

      // Idempotency Guard: return existing order immediately on retry without charging twice
      if (idempotencyKey) {
        const [existingOrder] = await db
          .select()
          .from(orders)
          .where(and(eq(orders.userUid, uid), eq(orders.idempotencyKey, idempotencyKey)))
          .limit(1);
        if (existingOrder) {
          const [settingsForReplay, [userRowReplay]] = await Promise.all([
            getOrInitSettings(),
            db.select().from(users).where(eq(users.uid, uid)).limit(1),
          ]);
          res.status(200).json({
            order: enrichOrderWithEta(existingOrder, getCachedAverageTimeSnapshot()),
            user: userRowReplay
              ? await buildLiveUserProfile(userRowReplay, settingsForReplay.goldVipMaxCapPct)
              : undefined,
            deduplicated: true,
          });
          return;
        }
      }

      const service = await resolveServiceById(serviceId);
      if (!service) {
        res.status(400).json({ error: 'Invalid service selected.' });
        return;
      }

      // Strict Server-Side Link-to-Platform & Content-Type Order Guard (before any wallet debit)
      const serviceLinkType = deriveServiceLinkType(
        service.platform,
        service.subCategory,
        service.name,
        service.tag,
      );
      const linkCheck = validateOrderLinkForPlatform({
        rawLink: rawLinkInput,
        platform: service.platform,
        subCategory: service.subCategory,
        serviceName: service.name,
        linkType: serviceLinkType,
      });
      if (!linkCheck.ok) {
        const settingsForSwitch = await getOrInitSettings();
        const activeCatalog = await buildCatalogWithOverrides(
          settingsForSwitch.globalMarkupPct,
          false,
        );
        const suggested = findBestMatchingServiceForLink(rawLinkInput, activeCatalog, service.id);
        res.status(400).json({
          error: linkCheck.error,
          code: 'LINK_PLATFORM_MISMATCH',
          detectedPlatform: linkCheck.detectedPlatform,
          expectedLinkType: linkCheck.expectedLinkType,
          detectedLinkType: linkCheck.detectedLinkType,
          suggestedServiceId: suggested?.id ?? null,
          suggestedServiceName: suggested?.name ?? null,
          suggestedPlatform: suggested?.platform ?? null,
        });
        return;
      }
      const link = linkCheck.normalizedLink;

      if (!Number.isFinite(quantity) || quantity < service.minQty || quantity > service.maxQty) {
        res.status(400).json({
          error: `Quantity must be between ${service.minQty.toLocaleString('en-IN')} and ${service.maxQty.toLocaleString('en-IN')}.`,
        });
        return;
      }

      const [settings, overrides, liveRates] = await Promise.all([
        getOrInitSettings(),
        db
          .select()
          .from(serviceOverrides)
          .where(eq(serviceOverrides.serviceId, serviceId))
          .limit(1),
        getCachedWholesaleRates(),
      ]);

      if (settings.maintenanceMode && !isFounderUser(req.user)) {
        res.status(503).json({
          error: 'GOD PANEL is briefly in maintenance mode. Please try again in a few minutes.',
        });
        return;
      }
      if (overrides[0]?.hidden) {
        res.status(400).json({ error: 'This service is temporarily paused.' });
        return;
      }

      const existingSameService = await db
        .select({
          orderCode: orders.orderCode,
          serviceId: orders.serviceId,
          link: orders.link,
          status: orders.status,
        })
        .from(orders)
        .where(and(eq(orders.userUid, uid), eq(orders.serviceId, serviceId)))
        .orderBy(desc(orders.createdAt))
        .limit(40);
      const duplicateCheck = hasDuplicateActiveOrder(existingSameService, serviceId, link);
      if (duplicateCheck.duplicate) {
        const codePart = duplicateCheck.existingOrderCode ? ` (#${duplicateCheck.existingOrderCode})` : '';
        res.status(409).json({
          error: `You already have an active order${codePart} running on this link for this package. Wait for it to finish before reordering.`,
          code: 'DUPLICATE_ACTIVE_ORDER',
        });
        return;
      }

      const orderCode = generateOrderCode();
      const customSell = overrides[0]?.customSellPer1kPaise ?? null;
      const liveWholesale = liveRates.get(serviceId) ?? null;

      // Step 1: Atomic wallet debit, Cashback Vault redemption & order creation
      const txResult = await db.transaction(async (tx) => {
        const userRows = await tx
          .select()
          .from(users)
          .where(eq(users.uid, uid))
          .for('update')
          .limit(1);
        const userRow = userRows[0];
        if (!userRow) throw new Error('USER_NOT_FOUND');
        if (userRow.isSuspended) throw new Error('USER_SUSPENDED');

        const nowMs = Date.now();
        const cutoff30d = new Date(nowMs - SPEND_LADDER_WINDOW_MS);
        const recent30dOrders = await tx
          .select({
            status: orders.status,
            chargedPaise: orders.chargedPaise,
            createdAt: orders.createdAt,
          })
          .from(orders)
          .where(and(eq(orders.userUid, uid), gte(orders.createdAt, cutoff30d)));

        const spend30dPaise = computeRolling30dSpendPaise(recent30dOrders, nowMs);
        const ladder = calculateSpendLadder(spend30dPaise);
        const hotStreak = calculateHotStreakStatus(recent30dOrders, nowMs);
        const membership = getEffectiveMembershipStatus(
          userRow.membershipTier,
          userRow.membershipExpiresAt,
          nowMs,
        );
        const vault = getEffectiveVaultStatus(
          userRow.vaultBalancePaise,
          userRow.vaultExpiresAt,
          nowMs,
        );

        const pricing = calculateOrderPricing({
          service,
          quantity,
          membershipDiscountPct: membership.discountPct,
          spendLadderPct: ladder.discountPct,
          hotStreakPct: hotStreak.discountPct,
          vaultBalancePaise: vault.active ? vault.balancePaise : 0,
          globalMarkupPct: settings.globalMarkupPct,
          customSellPer1kPaise: customSell,
          liveWholesalePer1kPaise: liveWholesale,
        });

        // Hard Server Profit-Floor Guard: <= 15% non-stacking discount AND >= +40% net profit (even after Vault)
        if (
          pricing.isBelowProfitFloor ||
          pricing.chargedPaise < computeMinProfitFloorPaise(pricing.wholesaleCostPaise)
        ) {
          throw new Error('PROFIT_FLOOR_BLOCKED');
        }
        if (
          pricing.basePricePaise > MAX_DB_SAFE_INT ||
          pricing.chargedPaise > MAX_DB_SAFE_INT ||
          pricing.wholesaleCostPaise > MAX_DB_SAFE_INT
        ) {
          throw new Error(`INSUFFICIENT_BALANCE:${pricing.chargedPaise}`);
        }

        if (userRow.walletBalancePaise < pricing.chargedPaise) {
          throw new Error(`INSUFFICIENT_BALANCE:${pricing.chargedPaise}`);
        }

        const newBalance = userRow.walletBalancePaise - pricing.chargedPaise;
        const newTotalSpent = userRow.totalSpentPaise + pricing.chargedPaise;
        const newVip = calculateVipTier(newTotalSpent, settings.goldVipMaxCapPct);
        const remainingVaultPaise = vault.active
          ? Math.max(0, vault.balancePaise - pricing.vaultRedeemedPaise)
          : 0;
        const nextVaultExpiresAt = remainingVaultPaise > 0 ? userRow.vaultExpiresAt : null;
        const priorityTier = membership.active ? membership.tier : 'standard';

        await tx
          .update(users)
          .set({
            walletBalancePaise: newBalance,
            totalSpentPaise: newTotalSpent,
            vipTier: newVip.tier,
            vaultBalancePaise: remainingVaultPaise,
            vaultExpiresAt: nextVaultExpiresAt,
            updatedAt: new Date(),
          })
          .where(eq(users.uid, uid));

        const displayServiceTitle = formatServiceDisplayTitle(service.platform, service.name);
        const [createdOrder] = await tx
          .insert(orders)
          .values({
            orderCode,
            userUid: uid,
            serviceId: service.id,
            serviceName: displayServiceTitle,
            platform: service.platform,
            link,
            quantity,
            dripFeed,
            runs,
            intervalMinutes,
            basePricePaise: pricing.basePricePaise,
            vipDiscountPct: pricing.combinedDiscountPct,
            chargedPaise: pricing.chargedPaise,
            wholesaleCostPaise: pricing.wholesaleCostPaise,
            priorityTier,
            vaultRedeemedPaise: pricing.vaultRedeemedPaise,
            vaultEarnedPaise: 0,
            status: 'Pending',
            deliveredCount: 0,
            refillProtected: service.refillProtected,
            idempotencyKey,
          })
          .returning();

        const vaultSuffix =
          pricing.vaultRedeemedPaise > 0
            ? ` (Vault −₹${(pricing.vaultRedeemedPaise / 100).toFixed(2)})`
            : '';

        await tx.insert(walletLedger).values({
          userUid: uid,
          type: 'order_debit',
          amountPaise: -pricing.chargedPaise,
          title: `Order #${orderCode} · ${displayServiceTitle}${vaultSuffix}`,
          referenceId: orderCode,
        });

        return {
          order: createdOrder,
          pricing,
          userRow,
          priorVaultExpiresAt: vault.active ? userRow.vaultExpiresAt : null,
        };
      });

      // Step 2: Forward to hidden wholesale API + Automatic Refund Guard
      try {
        if (!isSmmConfigured()) {
          throw new Error('FULFILLMENT_NOT_CONFIGURED');
        }
        const upstream = await placeWholesaleOrder({
          serviceId: service.id,
          link,
          quantity,
          dripFeed,
          runs,
          intervalMinutes,
        });

        const vaultEarnPaise = calculateVaultAccrualPaise({
          chargedPaise: txResult.pricing.chargedPaise,
          wholesaleCostPaise: txResult.pricing.wholesaleCostPaise,
        });

        const [updatedOrder] = await db
          .update(orders)
          .set({
            upstreamOrderId: upstream.upstreamOrderId,
            vaultEarnedPaise: vaultEarnPaise,
            updatedAt: new Date(),
          })
          .where(eq(orders.id, txResult.order.id))
          .returning();

        // Credit 5% Locked Cashback Vault (7-day expiry) on every successful paid order
        if (vaultEarnPaise > 0) {
          await db.transaction(async (tx) => {
            const [u] = await tx
              .select()
              .from(users)
              .where(eq(users.uid, uid))
              .for('update')
              .limit(1);
            if (!u) return;
            const nowMs = Date.now();
            const activeVault = getEffectiveVaultStatus(u.vaultBalancePaise, u.vaultExpiresAt, nowMs);
            await tx
              .update(users)
              .set({
                vaultBalancePaise: activeVault.balancePaise + vaultEarnPaise,
                vaultExpiresAt: new Date(nowMs + VAULT_EXPIRY_MS),
                updatedAt: new Date(),
              })
              .where(eq(users.uid, uid));
          });
        }

        // Abuse-proof 5% Refer & Earn: reward referrer ONLY on invited friend's first completed paid order
        if (txResult.userRow.referredBy && !txResult.userRow.referralRewarded) {
          const bonusPaise = Math.max(
            1,
            Math.round((txResult.pricing.chargedPaise * Math.min(5, settings.referralPct)) / 100),
          );
          await db.transaction(async (tx) => {
            const freshUser = await tx
              .select()
              .from(users)
              .where(eq(users.uid, uid))
              .for('update')
              .limit(1);
            if (!freshUser[0] || freshUser[0].referralRewarded || !freshUser[0].referredBy) return;
            await tx
              .update(users)
              .set({ referralRewarded: true, updatedAt: new Date() })
              .where(eq(users.uid, uid));
            await tx
              .update(users)
              .set({
                walletBalancePaise: sql`${users.walletBalancePaise} + ${bonusPaise}`,
                updatedAt: new Date(),
              })
              .where(eq(users.uid, freshUser[0].referredBy));
            await tx.insert(walletLedger).values({
              userUid: freshUser[0].referredBy,
              type: 'referral_bonus',
              amountPaise: bonusPaise,
              title: `5% Refer & Earn bonus from ${freshUser[0].displayName}'s first order`,
              referenceId: orderCode,
            });
          });
        }

        const freshUser = (
          await db.select().from(users).where(eq(users.uid, uid)).limit(1)
        )[0];

        res.status(201).json({
          order: enrichOrderWithEta(updatedOrder, getCachedAverageTimeSnapshot()),
          user: await buildLiveUserProfile(freshUser, settings.goldVipMaxCapPct),
        });
      } catch (upstreamError) {
        // AUTOMATIC REFUND GUARD: restore chargedPaise + redeemed vault immediately & log auto-refund
        const refundUser = await db.transaction(async (tx) => {
          const [u] = await tx
            .select()
            .from(users)
            .where(eq(users.uid, uid))
            .for('update')
            .limit(1);
          const restoredSpend = Math.max(0, u.totalSpentPaise - txResult.pricing.chargedPaise);
          const restoredVip = calculateVipTier(restoredSpend, settings.goldVipMaxCapPct);
          const restoreVaultPaise = txResult.pricing.vaultRedeemedPaise;
          const [updatedUser] = await tx
            .update(users)
            .set({
              walletBalancePaise: u.walletBalancePaise + txResult.pricing.chargedPaise,
              totalSpentPaise: restoredSpend,
              vipTier: restoredVip.tier,
              vaultBalancePaise:
                restoreVaultPaise > 0
                  ? u.vaultBalancePaise + restoreVaultPaise
                  : u.vaultBalancePaise,
              vaultExpiresAt:
                restoreVaultPaise > 0
                  ? u.vaultExpiresAt ?? txResult.priorVaultExpiresAt ?? new Date(Date.now() + VAULT_EXPIRY_MS)
                  : u.vaultExpiresAt,
              updatedAt: new Date(),
            })
            .where(eq(users.uid, uid))
            .returning();

          await tx
            .update(orders)
            .set({
              status: 'Refunded',
              refundedPaise: txResult.pricing.chargedPaise,
              refundedAt: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(orders.id, txResult.order.id));

          await tx.insert(walletLedger).values({
            userUid: uid,
            type: 'auto_refund',
            amountPaise: txResult.pricing.chargedPaise,
            title: `Auto-Refund · Order #${orderCode}`,
            referenceId: orderCode,
          });

          return updatedUser;
        });

        const baseReason =
          upstreamError instanceof FulfillmentRejectedError
            ? upstreamError.userMessage
            : upstreamError instanceof Error && upstreamError.message === 'FULFILLMENT_NOT_CONFIGURED'
              ? 'Live fulfillment credentials are not configured yet — your full wallet balance was automatically refunded.'
              : DEFAULT_ORDER_REJECTED_MESSAGE;

        const upstreamDetail = getUpstreamDetail(upstreamError);
        const reason =
          isFounderUser(req.user) && upstreamDetail
            ? `${baseReason} [Founder Debug: ${upstreamDetail}]`
            : baseReason;

        res.status(422).json({
          error: reason,
          autoRefunded: true,
          user: await buildLiveUserProfile(refundUser, settings.goldVipMaxCapPct),
        });
      }
    } catch (error) {
      if (error instanceof Error) {
        if (error.message.startsWith('INSUFFICIENT_BALANCE:')) {
          res.status(402).json({
            error: 'Insufficient wallet balance. Add funds via 0%-fee UPI (Min ₹29).',
            code: 'INSUFFICIENT_BALANCE',
          });
          return;
        }
        if (error.message === 'PROFIT_FLOOR_BLOCKED') {
          res.status(400).json({
            error: 'This package rate is currently being refreshed. Please pick another package.',
          });
          return;
        }
        if (error.message === 'USER_SUSPENDED') {
          res.status(403).json({ error: 'Your account is suspended. Contact WhatsApp support.' });
          return;
        }
      }
      const pgCode =
        (error as { code?: string; cause?: { code?: string } })?.code ??
        (error as { cause?: { code?: string } })?.cause?.code;
      if (pgCode === '23505') {
        const key = sanitizeIdempotencyKey(req.body?.idempotencyKey);
        if (key && req.user?.uid) {
          const [existingOrder] = await db
            .select()
            .from(orders)
            .where(and(eq(orders.userUid, req.user.uid), eq(orders.idempotencyKey, key)))
            .limit(1);
          if (existingOrder) {
            const [settingsForReplay, [userRowReplay]] = await Promise.all([
              getOrInitSettings(),
              db.select().from(users).where(eq(users.uid, req.user.uid)).limit(1),
            ]);
            res.status(200).json({
              order: enrichOrderWithEta(existingOrder, getCachedAverageTimeSnapshot()),
              user: userRowReplay
                ? await buildLiveUserProfile(userRowReplay, settingsForReplay.goldVipMaxCapPct)
                : undefined,
              deduplicated: true,
            });
            return;
          }
        }
      }
      console.error('Order route failed:', error);
      res.status(500).json({ error: 'Unable to place order right now.' });
    }
  });

  // Mass Order / Multi-Link Mode (2 to 10 links) with Atomic Debit & Per-Link Auto-Refund Guard
  app.post('/api/orders/mass', requireAuth, orderLimiter, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const serviceId = Number(req.body?.serviceId);
      const quantity = Math.floor(Number(req.body?.quantity));
      const dripFeed = Boolean(req.body?.dripFeed);
      const runs = dripFeed ? Math.min(10, Math.max(2, Math.floor(Number(req.body?.runs ?? 2)))) : 1;
      const intervalMinutes = dripFeed
        ? Math.min(1440, Math.max(15, Math.floor(Number(req.body?.intervalMinutes ?? 60))))
        : 60;
      const rawLinks = Array.isArray(req.body?.links) ? req.body.links : [];

      const service = await resolveServiceById(serviceId);
      if (!service) {
        res.status(400).json({ error: 'Invalid service selected.' });
        return;
      }

      const cleanedLinks: string[] = [];
      for (let i = 0; i < rawLinks.length; i++) {
        const item = rawLinks[i];
        if (typeof item !== 'string' || !item.trim()) continue;
        const linkCheck = validateOrderLinkForPlatform({
          rawLink: item,
          platform: service.platform,
          subCategory: service.subCategory,
          serviceName: service.name,
        });
        if (!linkCheck.ok) {
          res.status(400).json({
            error: `Line ${i + 1}: ${linkCheck.error}`,
            code: 'LINK_PLATFORM_MISMATCH',
            detectedPlatform: linkCheck.detectedPlatform,
          });
          return;
        }
        cleanedLinks.push(linkCheck.normalizedLink);
      }

      if (cleanedLinks.length < MASS_ORDER_MIN_LINKS || cleanedLinks.length > MASS_ORDER_MAX_LINKS) {
        res.status(400).json({
          error: `Mass Order accepts between ${MASS_ORDER_MIN_LINKS} and ${MASS_ORDER_MAX_LINKS} links at once.`,
        });
        return;
      }
      if (!Number.isFinite(quantity) || quantity < service.minQty || quantity > service.maxQty) {
        res.status(400).json({
          error: `Quantity per link must be between ${service.minQty.toLocaleString('en-IN')} and ${service.maxQty.toLocaleString('en-IN')}.`,
        });
        return;
      }

      const [settings, overrides, liveRates] = await Promise.all([
        getOrInitSettings(),
        db
          .select()
          .from(serviceOverrides)
          .where(eq(serviceOverrides.serviceId, serviceId))
          .limit(1),
        getCachedWholesaleRates(),
      ]);

      if (settings.maintenanceMode && !isFounderUser(req.user)) {
        res.status(503).json({
          error: 'GOD PANEL is briefly in maintenance mode. Please try again in a few minutes.',
        });
        return;
      }
      if (overrides[0]?.hidden) {
        res.status(400).json({ error: 'This service is temporarily paused.' });
        return;
      }

      const customSell = overrides[0]?.customSellPer1kPaise ?? null;
      const liveWholesale = liveRates.get(serviceId) ?? null;

      // Step 1: Atomic combined wallet debit, Cashback Vault redemption & per-link order creation
      const txResult = await db.transaction(async (tx) => {
        const [userRow] = await tx
          .select()
          .from(users)
          .where(eq(users.uid, uid))
          .for('update')
          .limit(1);
        if (!userRow) throw new Error('USER_NOT_FOUND');
        if (userRow.isSuspended) throw new Error('USER_SUSPENDED');

        const nowMs = Date.now();
        const cutoff30d = new Date(nowMs - SPEND_LADDER_WINDOW_MS);
        const recent30dOrders = await tx
          .select({
            status: orders.status,
            chargedPaise: orders.chargedPaise,
            createdAt: orders.createdAt,
          })
          .from(orders)
          .where(and(eq(orders.userUid, uid), gte(orders.createdAt, cutoff30d)));

        const spend30dPaise = computeRolling30dSpendPaise(recent30dOrders, nowMs);
        const ladder = calculateSpendLadder(spend30dPaise);
        const hotStreak = calculateHotStreakStatus(recent30dOrders, nowMs);
        const membership = getEffectiveMembershipStatus(
          userRow.membershipTier,
          userRow.membershipExpiresAt,
          nowMs,
        );
        const vault = getEffectiveVaultStatus(
          userRow.vaultBalancePaise,
          userRow.vaultExpiresAt,
          nowMs,
        );

        const perLinkPricing = calculateOrderPricing({
          service,
          quantity,
          membershipDiscountPct: membership.discountPct,
          spendLadderPct: ladder.discountPct,
          hotStreakPct: hotStreak.discountPct,
          vaultBalancePaise: 0,
          globalMarkupPct: settings.globalMarkupPct,
          customSellPer1kPaise: customSell,
          liveWholesalePer1kPaise: liveWholesale,
        });

        if (
          perLinkPricing.isBelowProfitFloor ||
          perLinkPricing.afterDiscountPaise < perLinkPricing.minProfitChargedPaise
        ) {
          throw new Error('PROFIT_FLOOR_BLOCKED');
        }

        const totalAfterDiscount = perLinkPricing.afterDiscountPaise * cleanedLinks.length;
        const maxPerLinkVault = Math.max(
          0,
          perLinkPricing.afterDiscountPaise - perLinkPricing.minProfitChargedPaise,
        );
        const maxTotalVaultByFloor = maxPerLinkVault * cleanedLinks.length;
        let totalVaultRedeemed = 0;
        if (
          vault.active &&
          vault.balancePaise > 0 &&
          totalAfterDiscount >= VAULT_MIN_UNLOCK_ORDER_PAISE
        ) {
          totalVaultRedeemed = Math.min(
            vault.balancePaise,
            Math.floor(totalAfterDiscount * VAULT_MAX_ORDER_SHARE),
            maxTotalVaultByFloor,
          );
        }

        const perLinkVaultShares: number[] = [];
        let vaultRemainingToDistribute = totalVaultRedeemed;
        for (let i = 0; i < cleanedLinks.length; i++) {
          const linksLeft = cleanedLinks.length - i;
          const evenShare = Math.ceil(vaultRemainingToDistribute / linksLeft);
          const share = Math.min(maxPerLinkVault, vaultRemainingToDistribute, evenShare);
          perLinkVaultShares.push(share);
          vaultRemainingToDistribute -= share;
        }

        const totalChargedPaise = totalAfterDiscount - totalVaultRedeemed;
        if (userRow.walletBalancePaise < totalChargedPaise) {
          throw new Error(`INSUFFICIENT_BALANCE:${totalChargedPaise}`);
        }

        const newBalance = userRow.walletBalancePaise - totalChargedPaise;
        const newTotalSpent = userRow.totalSpentPaise + totalChargedPaise;
        const newVip = calculateVipTier(newTotalSpent, settings.goldVipMaxCapPct);
        const remainingVaultPaise = vault.active
          ? Math.max(0, vault.balancePaise - totalVaultRedeemed)
          : 0;
        const nextVaultExpiresAt = remainingVaultPaise > 0 ? userRow.vaultExpiresAt : null;
        const priorityTier = membership.active ? membership.tier : 'standard';

        await tx
          .update(users)
          .set({
            walletBalancePaise: newBalance,
            totalSpentPaise: newTotalSpent,
            vipTier: newVip.tier,
            vaultBalancePaise: remainingVaultPaise,
            vaultExpiresAt: nextVaultExpiresAt,
            updatedAt: new Date(),
          })
          .where(eq(users.uid, uid));

        const displayServiceTitle = formatServiceDisplayTitle(service.platform, service.name);
        const createdOrders: Array<typeof orders.$inferSelect> = [];
        for (let idx = 0; idx < cleanedLinks.length; idx++) {
          const linkUrl = cleanedLinks[idx];
          const linkVault = perLinkVaultShares[idx] ?? 0;
          const linkCharged = Math.max(1, perLinkPricing.afterDiscountPaise - linkVault);
          const orderCode = generateOrderCode();
          const [createdOrder] = await tx
            .insert(orders)
            .values({
              orderCode,
              userUid: uid,
              serviceId: service.id,
              serviceName: displayServiceTitle,
              platform: service.platform,
              link: linkUrl,
              quantity,
              dripFeed,
              runs,
              intervalMinutes,
              basePricePaise: perLinkPricing.basePricePaise,
              vipDiscountPct: perLinkPricing.combinedDiscountPct,
              chargedPaise: linkCharged,
              wholesaleCostPaise: perLinkPricing.wholesaleCostPaise,
              priorityTier,
              vaultRedeemedPaise: linkVault,
              vaultEarnedPaise: 0,
              status: 'Pending',
              deliveredCount: 0,
              refillProtected: service.refillProtected,
            })
            .returning();
          createdOrders.push(createdOrder);
        }

        const vaultSuffix =
          totalVaultRedeemed > 0 ? ` (Vault −₹${(totalVaultRedeemed / 100).toFixed(2)})` : '';
        await tx.insert(walletLedger).values({
          userUid: uid,
          type: 'order_debit',
          amountPaise: -totalChargedPaise,
          title: `Mass Order (${cleanedLinks.length} links) · ${displayServiceTitle}${vaultSuffix}`,
          referenceId: createdOrders[0]?.orderCode ?? 'MASS',
        });

        return {
          createdOrders,
          perLinkPricing,
          totalChargedPaise,
          userRow,
          priorVaultExpiresAt: vault.active ? userRow.vaultExpiresAt : null,
        };
      });

      // Step 2: Dispatch each link to wholesale fulfillment with per-link Automatic Refund Guard
      const finalOrders: Array<typeof orders.$inferSelect> = [];
      let succeededCount = 0;
      let refundedCount = 0;
      let refundedPaise = 0;
      let totalVaultEarnedPaise = 0;
      let firstRejectionReason: string | null = null;
      let firstUpstreamDetail: string | null = null;

      for (const ord of txResult.createdOrders) {
        try {
          if (!isSmmConfigured()) {
            throw new Error('FULFILLMENT_NOT_CONFIGURED');
          }
          const upstream = await placeWholesaleOrder({
            serviceId: service.id,
            link: ord.link,
            quantity,
            dripFeed,
            runs,
            intervalMinutes,
          });
          const linkVaultEarn = calculateVaultAccrualPaise({
            chargedPaise: ord.chargedPaise,
            wholesaleCostPaise: ord.wholesaleCostPaise,
          });
          totalVaultEarnedPaise += linkVaultEarn;

          const [updated] = await db
            .update(orders)
            .set({
              upstreamOrderId: upstream.upstreamOrderId,
              vaultEarnedPaise: linkVaultEarn,
              updatedAt: new Date(),
            })
            .where(eq(orders.id, ord.id))
            .returning();
          finalOrders.push(updated ?? ord);
          succeededCount += 1;
        } catch (linkError) {
          if (!firstRejectionReason && linkError instanceof FulfillmentRejectedError) {
            firstRejectionReason = linkError.userMessage;
          }
          if (!firstUpstreamDetail) {
            firstUpstreamDetail = getUpstreamDetail(linkError);
          }

          await db.transaction(async (tx) => {
            const [u] = await tx
              .select()
              .from(users)
              .where(eq(users.uid, uid))
              .for('update')
              .limit(1);
            if (!u) return;
            const restoredSpend = Math.max(0, u.totalSpentPaise - ord.chargedPaise);
            const restoredVip = calculateVipTier(restoredSpend, settings.goldVipMaxCapPct);
            const restoreVault = ord.vaultRedeemedPaise ?? 0;
            await tx
              .update(users)
              .set({
                walletBalancePaise: u.walletBalancePaise + ord.chargedPaise,
                totalSpentPaise: restoredSpend,
                vipTier: restoredVip.tier,
                vaultBalancePaise:
                  restoreVault > 0 ? u.vaultBalancePaise + restoreVault : u.vaultBalancePaise,
                vaultExpiresAt:
                  restoreVault > 0
                    ? u.vaultExpiresAt ?? txResult.priorVaultExpiresAt ?? new Date(Date.now() + VAULT_EXPIRY_MS)
                    : u.vaultExpiresAt,
                updatedAt: new Date(),
              })
              .where(eq(users.uid, uid));

            const [refundedOrd] = await tx
              .update(orders)
              .set({
                status: 'Refunded',
                refundedPaise: ord.chargedPaise,
                refundedAt: new Date(),
                updatedAt: new Date(),
              })
              .where(eq(orders.id, ord.id))
              .returning();
            if (refundedOrd) finalOrders.push(refundedOrd);

            await tx.insert(walletLedger).values({
              userUid: uid,
              type: 'auto_refund',
              amountPaise: ord.chargedPaise,
              title: `Auto-Refund · Order #${ord.orderCode}`,
              referenceId: ord.orderCode,
            });
          });

          refundedCount += 1;
          refundedPaise += ord.chargedPaise;
        }
      }

      if (totalVaultEarnedPaise > 0) {
        await db.transaction(async (tx) => {
          const [u] = await tx
            .select()
            .from(users)
            .where(eq(users.uid, uid))
            .for('update')
            .limit(1);
          if (!u) return;
          const nowMs = Date.now();
          const activeVault = getEffectiveVaultStatus(u.vaultBalancePaise, u.vaultExpiresAt, nowMs);
          await tx
            .update(users)
            .set({
              vaultBalancePaise: activeVault.balancePaise + totalVaultEarnedPaise,
              vaultExpiresAt: new Date(nowMs + VAULT_EXPIRY_MS),
              updatedAt: new Date(),
            })
            .where(eq(users.uid, uid));
        });
      }

      const netChargedPaise = txResult.totalChargedPaise - refundedPaise;
      if (
        succeededCount > 0 &&
        netChargedPaise > 0 &&
        txResult.userRow.referredBy &&
        !txResult.userRow.referralRewarded
      ) {
        const bonusPaise = Math.max(
          1,
          Math.round((netChargedPaise * Math.min(5, settings.referralPct)) / 100),
        );
        await db.transaction(async (tx) => {
          const [freshUser] = await tx
            .select()
            .from(users)
            .where(eq(users.uid, uid))
            .for('update')
            .limit(1);
          if (!freshUser || freshUser.referralRewarded || !freshUser.referredBy) return;
          await tx
            .update(users)
            .set({ referralRewarded: true, updatedAt: new Date() })
            .where(eq(users.uid, uid));
          await tx
            .update(users)
            .set({
              walletBalancePaise: sql`${users.walletBalancePaise} + ${bonusPaise}`,
              updatedAt: new Date(),
            })
            .where(eq(users.uid, freshUser.referredBy));
          await tx.insert(walletLedger).values({
            userUid: freshUser.referredBy,
            type: 'referral_bonus',
            amountPaise: bonusPaise,
            title: `5% Refer & Earn bonus from ${freshUser.displayName}'s first order`,
            referenceId: txResult.createdOrders[0]?.orderCode ?? 'MASS',
          });
        });
      }

      const [[freshUser], weeklyStreak] = await Promise.all([
        db.select().from(users).where(eq(users.uid, uid)).limit(1),
        getUserWeeklyStreak(uid),
      ]);

      const liveUser = await buildLiveUserProfile(freshUser, settings.goldVipMaxCapPct);
      const avgTimes = getCachedAverageTimeSnapshot();
      const enriched = finalOrders.map((o) => enrichOrderWithEta(o, avgTimes));

      if (succeededCount === 0) {
        const baseError = !isSmmConfigured()
          ? 'Live fulfillment credentials are not configured yet — your full wallet balance was automatically refunded.'
          : firstRejectionReason || DEFAULT_ORDER_REJECTED_MESSAGE;
        const msg =
          isFounderUser(req.user) && firstUpstreamDetail
            ? `${baseError} [Founder Debug: ${firstUpstreamDetail}]`
            : baseError;
        res.status(422).json({
          error: msg,
          autoRefunded: true,
          orders: enriched,
          succeededCount,
          refundedCount,
          refundedPaise,
          user: liveUser,
          weeklyStreak,
        });
        return;
      }

      const summaryMsg =
        refundedCount > 0
          ? `${succeededCount} of ${cleanedLinks.length} links started! ${refundedCount} failed link${refundedCount > 1 ? 's were' : ' was'} automatically refunded to your wallet.`
          : `All ${succeededCount} Mass Order links started! Track live progress in Orders.`;

      res.status(201).json({
        orders: enriched,
        succeededCount,
        refundedCount,
        refundedPaise,
        message: summaryMsg,
        user: liveUser,
        weeklyStreak,
      });
    } catch (error) {
      if (error instanceof Error) {
        if (error.message.startsWith('INSUFFICIENT_BALANCE:')) {
          res.status(402).json({
            error: 'Insufficient wallet balance for this Mass Order. Add funds via 0%-fee UPI (Min ₹29).',
            code: 'INSUFFICIENT_BALANCE',
          });
          return;
        }
        if (error.message === 'PROFIT_FLOOR_BLOCKED') {
          res.status(400).json({
            error: 'This package rate is currently being refreshed. Please pick another package.',
          });
          return;
        }
        if (error.message === 'USER_SUSPENDED') {
          res.status(403).json({ error: 'Your account is suspended. Contact WhatsApp support.' });
          return;
        }
      }
      console.error('Mass order route failed:', error);
      res.status(500).json({ error: 'Unable to place Mass Order right now.' });
    }
  });

  // 2-Tier Paid GOD MEMBERSHIP Purchase / Upgrade / Renewal (GOD PREMIUM ₹30 / GOD ULTRA ₹50)
  app.post('/api/membership/purchase', requireAuth, membershipLimiter, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const rawPlan = String(req.body?.plan ?? '').trim().toLowerCase();
      if (rawPlan !== 'premium' && rawPlan !== 'ultra') {
        res.status(400).json({ error: 'Please pick GOD PREMIUM (₹30) or GOD ULTRA (₹50).' });
        return;
      }
      const targetTier: Exclude<MembershipTier, 'none'> = rawPlan;
      const settings = await getOrInitSettings();

      const result = await db.transaction(async (tx) => {
        const [userRow] = await tx
          .select()
          .from(users)
          .where(eq(users.uid, uid))
          .for('update')
          .limit(1);
        if (!userRow) throw new Error('USER_NOT_FOUND');
        if (userRow.isSuspended) throw new Error('USER_SUSPENDED');

        const quote = calculateMembershipPurchaseQuote({
          currentTier: userRow.membershipTier,
          currentExpiresAt: userRow.membershipExpiresAt,
          targetTier,
        });
        if (!quote.ok) {
          throw new Error(`QUOTE_REJECTED:${quote.error}`);
        }
        if (userRow.walletBalancePaise < quote.chargePaise) {
          throw new Error(`INSUFFICIENT_BALANCE:${quote.chargePaise}`);
        }

        const [updatedUser] = await tx
          .update(users)
          .set({
            walletBalancePaise: userRow.walletBalancePaise - quote.chargePaise,
            membershipTier: quote.targetTier,
            membershipExpiresAt: quote.newExpiresAt,
            updatedAt: new Date(),
          })
          .where(eq(users.uid, uid))
          .returning();

        const actionLabel =
          quote.kind === 'upgrade'
            ? `Upgraded to ${quote.plan.name} (30 Days)`
            : quote.kind === 'renewal'
              ? `Renewed ${quote.plan.name} (+30 Days)`
              : `Activated ${quote.plan.name} (30 Days)`;

        const [ledgerRow] = await tx
          .insert(walletLedger)
          .values({
            userUid: uid,
            type: 'membership_purchase',
            amountPaise: -quote.chargePaise,
            title: `${actionLabel} · ${quote.plan.discountPct}% OFF + ${quote.plan.speedBadge}`,
            referenceId: quote.targetTier.toUpperCase(),
          })
          .returning();

        return { updatedUser, ledgerRow, quote, actionLabel };
      });

      const liveUser = await buildLiveUserProfile(result.updatedUser, settings.goldVipMaxCapPct);
      res.status(201).json({
        user: liveUser,
        ledgerEntry: result.ledgerRow,
        membership: {
          tier: result.quote.targetTier,
          name: result.quote.plan.name,
          kind: result.quote.kind,
          chargePaise: result.quote.chargePaise,
          expiresAt: result.quote.newExpiresAt.toISOString(),
          discountPct: result.quote.plan.discountPct,
          speedBadge: result.quote.plan.speedBadge,
        },
        message: `${result.actionLabel}! ${result.quote.plan.discountPct}% OFF + ${result.quote.plan.speedBadge} is now live.`,
      });
    } catch (error) {
      if (error instanceof Error) {
        if (error.message.startsWith('INSUFFICIENT_BALANCE:')) {
          const neededPaise = Number(error.message.split(':')[1] ?? 0);
          res.status(402).json({
            error: `Insufficient wallet balance (need ₹${Math.round(neededPaise / 100)}). Add funds via 0%-fee UPI first.`,
            code: 'INSUFFICIENT_BALANCE',
          });
          return;
        }
        if (error.message.startsWith('QUOTE_REJECTED:')) {
          res.status(409).json({ error: error.message.slice('QUOTE_REJECTED:'.length) });
          return;
        }
        if (error.message === 'USER_SUSPENDED') {
          res.status(403).json({ error: 'Your account is suspended. Contact WhatsApp support.' });
          return;
        }
      }
      console.error('Membership purchase failed:', error);
      res.status(500).json({ error: 'Unable to activate GOD Membership right now.' });
    }
  });

  // Phase 4: List Orders with Real Progress, Live Auto-Refresh & ETA
  app.get('/api/orders', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const shouldRefresh = req.query['refresh'] === '1' || req.query['refresh'] === 'true';
      const [settings, userOrders, avgTimes] = await Promise.all([
        getOrInitSettings(),
        db
          .select()
          .from(orders)
          .where(eq(orders.userUid, uid))
          .orderBy(desc(orders.createdAt))
          .limit(50),
        getCachedAverageTimes(),
      ]);

      let finalOrders = userOrders;
      let anyAutoRefunded = false;

      if (shouldRefresh && isSmmConfigured()) {
        const activeOrders = userOrders
          .filter((o) => Boolean(o.upstreamOrderId) && isActiveOrderStatus(o.status))
          .slice(0, 8);

        if (activeOrders.length > 0) {
          const settled = await Promise.allSettled(
            activeOrders.map((o) => syncSingleOrderStatus(o, settings)),
          );
          const refreshedById = new Map<number, typeof orders.$inferSelect>();
          for (const outcome of settled) {
            if (outcome.status === 'fulfilled') {
              refreshedById.set(outcome.value.order.id, outcome.value.order);
              if (outcome.value.autoRefunded) anyAutoRefunded = true;
            }
          }
          finalOrders = userOrders.map((o) => refreshedById.get(o.id) ?? o);
        }
      }

      const enriched = finalOrders.map((o) => enrichOrderWithEta(o, avgTimes));

      if (anyAutoRefunded) {
        const [[freshUser], freshLedger] = await Promise.all([
          db.select().from(users).where(eq(users.uid, uid)).limit(1),
          db
            .select()
            .from(walletLedger)
            .where(eq(walletLedger.userUid, uid))
            .orderBy(desc(walletLedger.createdAt))
            .limit(50),
        ]);
        res.json({
          orders: enriched,
          autoRefunded: true,
          user: freshUser
            ? await buildLiveUserProfile(freshUser, settings.goldVipMaxCapPct)
            : undefined,
          ledger: freshLedger,
        });
        return;
      }

      res.json({ orders: enriched, autoRefunded: false });
    } catch (error) {
      console.error('List orders error:', error);
      res.status(500).json({ error: 'Unable to load orders right now.' });
    }
  });

  // Phase 4: Live Order Status Sync (single order)
  app.post('/api/order-status', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const orderId = Number(req.body?.orderId);
      const [settings, rows, avgTimes] = await Promise.all([
        getOrInitSettings(),
        db
          .select()
          .from(orders)
          .where(eq(orders.id, orderId))
          .limit(1),
        getCachedAverageTimes(),
      ]);
      const order = rows[0];
      if (!order || order.userUid !== uid) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }

      if (order.upstreamOrderId && isSmmConfigured()) {
        try {
          const synced = await syncSingleOrderStatus(order, settings);
          const enriched = enrichOrderWithEta(synced.order, avgTimes);
          if (synced.autoRefunded) {
            const freshLedger = await db
              .select()
              .from(walletLedger)
              .where(eq(walletLedger.userUid, uid))
              .orderBy(desc(walletLedger.createdAt))
              .limit(50);
            res.json({
              order: enriched,
              autoRefunded: true,
              user: synced.refundedUser
                ? await buildLiveUserProfile(synced.refundedUser, settings.goldVipMaxCapPct)
                : undefined,
              ledger: freshLedger,
            });
            return;
          }
          res.json({ order: enriched, autoRefunded: false });
          return;
        } catch {
          // Return latest stored status cleanly if upstream momentarily busy
        }
      }

      res.json({ order: enrichOrderWithEta(order, avgTimes), autoRefunded: false });
    } catch (error) {
      console.error('Order status sync error:', error);
      res.status(500).json({ error: 'Unable to refresh order status.' });
    }
  });

  // Saved Creator Profiles (1-Tap Link Picker, max 5 per user)
  app.post('/api/saved-profiles', requireAuth, savedProfileLimiter, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const label = String(req.body?.label ?? '').trim().slice(0, 32);
      const normalizedUrl = normalizeTargetLink(String(req.body?.url ?? ''));
      if (!label || label.length < 1) {
        res.status(400).json({ error: 'Please enter a short label (e.g. My Main IG).' });
        return;
      }
      if (!normalizedUrl || !/^https?:\/\//i.test(normalizedUrl) || normalizedUrl.length > 512) {
        res.status(400).json({ error: 'Please enter a valid public link starting with https://.' });
        return;
      }
      const platform = detectPlatformFromUrl(normalizedUrl);

      const existing = await db
        .select()
        .from(savedProfiles)
        .where(eq(savedProfiles.userUid, uid))
        .orderBy(desc(savedProfiles.createdAt));

      const duplicate = existing.find((p) => p.url.toLowerCase() === normalizedUrl.toLowerCase());
      if (duplicate) {
        await db
          .update(savedProfiles)
          .set({ label, platform })
          .where(and(eq(savedProfiles.id, duplicate.id), eq(savedProfiles.userUid, uid)));
      } else {
        if (existing.length >= 5) {
          res.status(400).json({
            error: 'You can save up to 5 favorite links. Remove one to add a new link.',
          });
          return;
        }
        await db.insert(savedProfiles).values({
          userUid: uid,
          label,
          url: normalizedUrl,
          platform,
        });
      }

      const updated = await db
        .select()
        .from(savedProfiles)
        .where(eq(savedProfiles.userUid, uid))
        .orderBy(desc(savedProfiles.createdAt))
        .limit(5);
      res.status(201).json({ savedProfiles: updated });
    } catch (error) {
      console.error('Save profile failed:', error);
      res.status(500).json({ error: 'Unable to save link right now.' });
    }
  });

  app.delete('/api/saved-profiles/:id', requireAuth, savedProfileLimiter, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const profileId = Number(req.params['id']);
      if (!Number.isInteger(profileId) || profileId <= 0) {
        res.status(400).json({ error: 'Invalid saved profile ID.' });
        return;
      }
      await db
        .delete(savedProfiles)
        .where(and(eq(savedProfiles.id, profileId), eq(savedProfiles.userUid, uid)));

      const updated = await db
        .select()
        .from(savedProfiles)
        .where(eq(savedProfiles.userUid, uid))
        .orderBy(desc(savedProfiles.createdAt))
        .limit(5);
      res.json({ savedProfiles: updated });
    } catch (error) {
      console.error('Delete saved profile failed:', error);
      res.status(500).json({ error: 'Unable to remove saved link right now.' });
    }
  });

  // Pre-Confirm Live Check for Viral & Creator Packs (strict linkType, reachability, leg Min/Max, +35% profit floor, wallet)
  app.post('/api/order-bundle/verify', requireAuth, orderLimiter, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const bundleId = String(req.body?.bundleId ?? '').trim();
      const rawLink = String(req.body?.link ?? '');
      const steps: Array<{
        id: 'link_type' | 'reachability' | 'duplicate' | 'readiness';
        label: string;
        status: 'passed' | 'failed';
        detail: string;
      }> = [];

      const bundle = getCreatorBundleById(bundleId);
      if (!bundle) {
        steps.push({
          id: 'link_type',
          label: 'Link & Pack Format Check',
          status: 'failed',
          detail: 'Unknown Viral Pack selected. Pick one of the active packs and try again.',
        });
        res.json({ ok: false, error: 'Unknown Viral Pack selected.', steps });
        return;
      }

      // Check 1: Strict link-type validation (e.g. ig_reel_only / yt_shorts) BEFORE charging
      const linkCheck = validateOrderLinkForPlatform({
        rawLink,
        platform: bundle.platform,
        serviceName: bundle.name,
        linkType: bundle.linkType,
      });
      if (!linkCheck.ok) {
        steps.push({
          id: 'link_type',
          label: 'Link & Pack Format Check',
          status: 'failed',
          detail: linkCheck.error,
        });
        res.json({
          ok: false,
          error: linkCheck.error,
          code: 'LINK_PLATFORM_MISMATCH',
          detectedPlatform: linkCheck.detectedPlatform,
          steps,
        });
        return;
      }
      const normalizedLink = linkCheck.normalizedLink;
      steps.push({
        id: 'link_type',
        label: 'Link & Pack Format Check',
        status: 'passed',
        detail: `${bundle.platform} ${bundle.linkType === 'yt_shorts' ? 'Shorts (/shorts/)' : 'Reel (/reel/)'} link verified.`,
      });

      // Check 2: Live public link reachability
      const reach = await verifyPublicSocialLinkReachability(normalizedLink);
      if (!reach.ok) {
        const msg = reach.detail || 'Could not confirm this public link. Make sure the account is Public.';
        steps.push({
          id: 'reachability',
          label: 'Live Link Reachability',
          status: 'failed',
          detail: msg,
        });
        res.json({ ok: false, error: msg, normalizedLink, steps });
        return;
      }
      steps.push({
        id: 'reachability',
        label: 'Live Link Reachability',
        status: 'passed',
        detail: reach.detail || 'Public link responded cleanly.',
      });

      // Check 3: Active pack legs, live Min/Max, +35% profit floor, and duplicate active orders
      const settings = await getOrInitSettings();
      const [activeCatalog, liveSnapshot, [userRow], recentOrders] = await Promise.all([
        buildCatalogWithOverrides(settings.globalMarkupPct, false),
        getCachedWholesaleCatalogSnapshot(),
        db.select().from(users).where(eq(users.uid, uid)).limit(1),
        getUserOrdersLast30d(uid),
      ]);

      if (!userRow) {
        res.status(404).json({ ok: false, error: 'Account not found.', steps });
        return;
      }
      if (userRow.isSuspended) {
        steps.push({
          id: 'readiness',
          label: 'Wallet & Fulfillment Readiness',
          status: 'failed',
          detail: 'Your account is suspended. Contact support for help.',
        });
        res.json({ ok: false, error: 'Your account is suspended. Contact support.', steps });
        return;
      }
      if (settings.maintenanceMode && !isFounderUser(req.user)) {
        const msg = 'GOD PANEL is briefly in maintenance mode. Please try again shortly.';
        steps.push({ id: 'readiness', label: 'Wallet & Fulfillment Readiness', status: 'failed', detail: msg });
        res.json({ ok: false, error: msg, steps });
        return;
      }

      const nowMs = Date.now();
      const membership = getEffectiveMembershipStatus(userRow.membershipTier, userRow.membershipExpiresAt, nowMs);
      const spend30d = computeRolling30dSpendPaise(recentOrders, nowMs);
      const ladder = calculateSpendLadder(spend30d);
      const hotStreak = calculateHotStreakStatus(recentOrders, nowMs);
      const vault = getEffectiveVaultStatus(userRow.vaultBalancePaise, userRow.vaultExpiresAt, nowMs);
      const extraUserDiscountPct = Math.min(
        MAX_VIP_DISCOUNT_HARD_CAP,
        Math.max(membership.discountPct, ladder.discountPct + hotStreak.discountPct),
      );

      const packPricing = calculatePackPricing({
        bundle,
        catalogServices: activeCatalog,
        liveWholesaleRates: liveSnapshot.ratesPer1kPaise,
        extraUserDiscountPct,
        vaultBalancePaise: vault.active ? vault.balancePaise : 0,
        globalMarkupPct: settings.globalMarkupPct,
      });

      if (packPricing.outOfRangeError) {
        steps.push({
          id: 'duplicate',
          label: 'Live Pack Limits & Active Check',
          status: 'failed',
          detail: packPricing.outOfRangeError,
        });
        res.json({ ok: false, error: packPricing.outOfRangeError, normalizedLink, steps });
        return;
      }

      // Check duplicate active orders on any leg for the exact same link
      const userOrders = await db
        .select({
          orderCode: orders.orderCode,
          serviceId: orders.serviceId,
          link: orders.link,
          status: orders.status,
        })
        .from(orders)
        .where(eq(orders.userUid, uid));

      for (const leg of packPricing.legs) {
        const dup = hasDuplicateActiveOrder(userOrders, leg.service.id, normalizedLink);
        if (dup.duplicate) {
          const codePart = dup.existingOrderCode ? ` (#${dup.existingOrderCode})` : '';
          const msg = `You already have an active order${codePart} running on this link for ${leg.label}. Wait for it to finish first.`;
          steps.push({
            id: 'duplicate',
            label: 'Live Pack Limits & Active Check',
            status: 'failed',
            detail: msg,
          });
          res.json({ ok: false, error: msg, normalizedLink, steps });
          return;
        }
      }
      steps.push({
        id: 'duplicate',
        label: 'Live Pack Limits & Active Check',
        status: 'passed',
        detail: `All ${packPricing.legs.length} verified legs fit live supplier Min–Max with no duplicate active orders.`,
      });

      // Check 4: Profit floor + Wallet balance readiness
      if (
        packPricing.isBelowProfitFloor ||
        packPricing.totalChargedPaise < computeMinProfitFloorPaise(packPricing.totalWholesalePaise)
      ) {
        const msg = 'This pack is temporarily refreshing rates. Please try again in a moment.';
        steps.push({ id: 'readiness', label: 'Wallet & Fulfillment Readiness', status: 'failed', detail: msg });
        res.json({ ok: false, error: msg, normalizedLink, steps });
        return;
      }

      if (userRow.walletBalancePaise < packPricing.totalChargedPaise) {
        const shortfall = Math.max(0, packPricing.totalChargedPaise - userRow.walletBalancePaise);
        const msg = `Add ₹${(shortfall / 100).toFixed(2)} more to your wallet via 0%-fee UPI (Min ₹29) to launch ${bundle.name}.`;
        steps.push({ id: 'readiness', label: 'Wallet & Fulfillment Readiness', status: 'failed', detail: msg });
        res.json({
          ok: false,
          error: msg,
          insufficientBalance: true,
          normalizedLink,
          steps,
        });
        return;
      }

      steps.push({
        id: 'readiness',
        label: 'Wallet & Fulfillment Readiness',
        status: 'passed',
        detail: `Wallet ready · Payable ₹${(packPricing.totalChargedPaise / 100).toFixed(2)} with per-leg Auto-Refund protection.`,
      });

      res.json({
        ok: true,
        normalizedLink,
        steps,
        totalChargedPaise: packPricing.totalChargedPaise,
        normalTotalPaise: packPricing.normalTotalPaise,
        savingsPaise: packPricing.savingsPaise,
      });
    } catch (error) {
      console.error('Pack verify failed:', error);
      res.status(500).json({ ok: false, error: 'Unable to verify pack order right now.', steps: [] });
    }
  });

  // 1-Tap Viral & Creator Packs with Dynamic Profit-Safe Pricing (+35% floor), Strict LinkType, Idempotency & Per-Leg Auto-Refund Guard
  app.post('/api/order-bundle', requireAuth, orderLimiter, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const bundleId = String(req.body?.bundleId ?? '').trim();
      const idempotencyKey = sanitizeIdempotencyKey(req.body?.idempotencyKey);

      const bundle = getCreatorBundleById(bundleId);
      if (!bundle) {
        res.status(400).json({ error: 'Unknown Viral Pack selected.' });
        return;
      }

      // Idempotent replay protection: if leg 0 with this key already exists for this user, return it without double debit
      if (idempotencyKey) {
        const leg0Key = `${idempotencyKey}:leg:0`;
        const [existingLeg0] = await db
          .select()
          .from(orders)
          .where(and(eq(orders.userUid, uid), eq(orders.idempotencyKey, leg0Key)))
          .limit(1);
        if (existingLeg0) {
          const legKeys = bundle.legs.map((_, idx) => `${idempotencyKey}:leg:${idx}`);
          const existingAll = await db
            .select()
            .from(orders)
            .where(eq(orders.userUid, uid));
          const matchedOrders = existingAll.filter(
            (o) => o.idempotencyKey && legKeys.includes(o.idempotencyKey),
          );
          const [settings, [freshUser], weeklyStreak] = await Promise.all([
            getOrInitSettings(),
            db.select().from(users).where(eq(users.uid, uid)).limit(1),
            getUserWeeklyStreak(uid),
          ]);
          const avgTimes = getCachedAverageTimeSnapshot();
          const liveUser = freshUser
            ? await buildLiveUserProfile(freshUser, settings.goldVipMaxCapPct)
            : undefined;
          res.status(200).json({
            orders: matchedOrders.map((o) => enrichOrderWithEta(o, avgTimes)),
            succeededCount: matchedOrders.filter((o) => o.status !== 'Refunded').length,
            refundedCount: matchedOrders.filter((o) => o.status === 'Refunded').length,
            refundedPaise: matchedOrders.reduce((acc, o) => acc + (o.refundedPaise || 0), 0),
            totalChargedPaise: matchedOrders.reduce((acc, o) => acc + o.chargedPaise, 0),
            user: liveUser,
            weeklyStreak,
            idempotentReplay: true,
          });
          return;
        }
      }

      const linkCheck = validateOrderLinkForPlatform({
        rawLink: String(req.body?.link ?? ''),
        platform: bundle.platform,
        serviceName: bundle.name,
        linkType: bundle.linkType,
      });
      if (!linkCheck.ok) {
        res.status(400).json({
          error: linkCheck.error,
          code: 'LINK_PLATFORM_MISMATCH',
          detectedPlatform: linkCheck.detectedPlatform,
        });
        return;
      }
      const link = linkCheck.normalizedLink;

      const settings = await getOrInitSettings();
      if (settings.maintenanceMode && !isFounderUser(req.user)) {
        res.status(503).json({
          error: 'GOD PANEL is briefly in maintenance mode. Please try again in a few minutes.',
        });
        return;
      }

      const [activeCatalog, liveSnapshot, recentOrders] = await Promise.all([
        buildCatalogWithOverrides(settings.globalMarkupPct, false),
        getCachedWholesaleCatalogSnapshot(),
        getUserOrdersLast30d(uid),
      ]);

      // Step 1: Atomic single debit, Cashback Vault redemption/accrual, & leg order creation
      const txResult = await db.transaction(async (tx) => {
        const [userRow] = await tx
          .select()
          .from(users)
          .where(eq(users.uid, uid))
          .for('update')
          .limit(1);
        if (!userRow) throw new Error('USER_NOT_FOUND');
        if (userRow.isSuspended) throw new Error('USER_SUSPENDED');

        const nowMs = Date.now();
        const membership = getEffectiveMembershipStatus(userRow.membershipTier, userRow.membershipExpiresAt, nowMs);
        const spend30d = computeRolling30dSpendPaise(recentOrders, nowMs);
        const ladder = calculateSpendLadder(spend30d);
        const hotStreak = calculateHotStreakStatus(recentOrders, nowMs);
        const vault = getEffectiveVaultStatus(userRow.vaultBalancePaise, userRow.vaultExpiresAt, nowMs);
        const extraUserDiscountPct = Math.min(
          MAX_VIP_DISCOUNT_HARD_CAP,
          Math.max(membership.discountPct, ladder.discountPct + hotStreak.discountPct),
        );

        const allocated = calculatePackPricing({
          bundle,
          catalogServices: activeCatalog,
          liveWholesaleRates: liveSnapshot.ratesPer1kPaise,
          extraUserDiscountPct,
          vaultBalancePaise: vault.active ? vault.balancePaise : 0,
          globalMarkupPct: settings.globalMarkupPct,
        });

        if (allocated.outOfRangeError) {
          throw new Error(`OUT_OF_RANGE:${allocated.outOfRangeError}`);
        }
        if (
          allocated.isBelowProfitFloor ||
          allocated.totalChargedPaise < computeMinProfitFloorPaise(allocated.totalWholesalePaise)
        ) {
          throw new Error('BELOW_PROFIT_FLOOR');
        }
        if (
          allocated.totalChargedPaise > MAX_DB_SAFE_INT ||
          allocated.normalTotalPaise > MAX_DB_SAFE_INT
        ) {
          throw new Error('ORDER_AMOUNT_TOO_LARGE');
        }
        if (userRow.walletBalancePaise < allocated.totalChargedPaise) {
          throw new Error(`INSUFFICIENT_BALANCE:${allocated.totalChargedPaise}`);
        }

        const newBalance = userRow.walletBalancePaise - allocated.totalChargedPaise;
        const newTotalSpent = userRow.totalSpentPaise + allocated.totalChargedPaise;
        const newVip = calculateVipTier(newTotalSpent, settings.goldVipMaxCapPct);

        const nextVaultBalance =
          (vault.active ? vault.balancePaise : 0) -
          allocated.vaultRedeemedPaise +
          allocated.vaultEarnedPaise;
        const nextVaultExpiresAt =
          nextVaultBalance > 0
            ? new Date(nowMs + VAULT_EXPIRY_MS)
            : null;

        await tx
          .update(users)
          .set({
            walletBalancePaise: newBalance,
            totalSpentPaise: newTotalSpent,
            vipTier: newVip.tier,
            vaultBalancePaise: Math.max(0, nextVaultBalance),
            vaultExpiresAt: nextVaultExpiresAt,
            updatedAt: new Date(),
          })
          .where(eq(users.uid, uid));

        const createdLegs: Array<{
          order: typeof orders.$inferSelect;
          leg: (typeof allocated.legs)[number];
        }> = [];

        for (let idx = 0; idx < allocated.legs.length; idx++) {
          const leg = allocated.legs[idx];
          const orderCode = generateOrderCode();
          const legIdemKey = idempotencyKey ? `${idempotencyKey}:leg:${idx}` : null;
          const [createdOrder] = await tx
            .insert(orders)
            .values({
              orderCode,
              userUid: uid,
              serviceId: leg.service.id,
              serviceName: `${bundle.name} · ${leg.service.name}`,
              platform: leg.service.platform,
              link,
              quantity: leg.quantity,
              dripFeed: false,
              runs: 1,
              intervalMinutes: 60,
              basePricePaise: leg.normalPaise,
              vipDiscountPct: allocated.appliedDiscountPct,
              chargedPaise: leg.chargedPaise,
              wholesaleCostPaise: leg.wholesaleCostPaise,
              status: 'Pending',
              deliveredCount: 0,
              refillProtected: leg.service.refillProtected,
              idempotencyKey: legIdemKey,
            })
            .returning();
          createdLegs.push({ order: createdOrder, leg });
        }

        await tx.insert(walletLedger).values({
          userUid: uid,
          type: 'order_debit',
          amountPaise: -allocated.totalChargedPaise,
          title: `Viral Pack · ${bundle.name} (${allocated.legs.length} parts)`,
          referenceId: createdLegs[0]?.order.orderCode ?? bundle.id,
        });

        if (allocated.vaultRedeemedPaise > 0) {
          await tx.insert(walletLedger).values({
            userUid: uid,
            type: 'vault_redeem',
            amountPaise: allocated.vaultRedeemedPaise,
            title: `Cashback Vault auto-applied on ${bundle.name}`,
            referenceId: createdLegs[0]?.order.orderCode ?? bundle.id,
          });
        }

        return { createdLegs, userRow, allocated };
      });

      const { allocated } = txResult;

      // Step 2: Dispatch each leg live to supplier API with Per-Leg Idempotent Auto-Refund Guard
      const finalOrders: Array<typeof orders.$inferSelect> = [];
      let succeededCount = 0;
      let refundedCount = 0;
      let refundedPaise = 0;
      let firstRejectionReason: string | null = null;
      let firstUpstreamDetail: string | null = null;

      for (const item of txResult.createdLegs) {
        try {
          if (!isSmmConfigured()) {
            throw new Error('FULFILLMENT_NOT_CONFIGURED');
          }
          const upstream = await placeWholesaleOrder({
            serviceId: item.leg.service.id,
            link,
            quantity: item.leg.quantity,
            dripFeed: false,
            runs: 1,
            intervalMinutes: 60,
          });
          const [updated] = await db
            .update(orders)
            .set({ upstreamOrderId: upstream.upstreamOrderId, updatedAt: new Date() })
            .where(eq(orders.id, item.order.id))
            .returning();
          finalOrders.push(updated);
          succeededCount += 1;
        } catch (legError) {
          if (!firstRejectionReason && legError instanceof FulfillmentRejectedError) {
            firstRejectionReason = legError.userMessage;
          }
          if (!firstUpstreamDetail) {
            firstUpstreamDetail = getUpstreamDetail(legError);
          }
          // Per-leg Idempotent Auto-Refund Guard: restore ONLY this failed leg's chargedPaise atomically
          await db.transaction(async (tx) => {
            const [lockedOrd] = await tx
              .select()
              .from(orders)
              .where(eq(orders.id, item.order.id))
              .for('update')
              .limit(1);
            if (!lockedOrd || lockedOrd.refundedPaise > 0 || lockedOrd.status === 'Refunded') {
              if (lockedOrd) finalOrders.push(lockedOrd);
              return;
            }
            const [u] = await tx
              .select()
              .from(users)
              .where(eq(users.uid, uid))
              .for('update')
              .limit(1);
            if (!u) return;
            const restoredSpend = Math.max(0, u.totalSpentPaise - item.leg.chargedPaise);
            const restoredVip = calculateVipTier(restoredSpend, settings.goldVipMaxCapPct);
            await tx
              .update(users)
              .set({
                walletBalancePaise: u.walletBalancePaise + item.leg.chargedPaise,
                totalSpentPaise: restoredSpend,
                vipTier: restoredVip.tier,
                updatedAt: new Date(),
              })
              .where(eq(users.uid, uid));

            const [refundedOrder] = await tx
              .update(orders)
              .set({
                status: 'Refunded',
                refundedPaise: item.leg.chargedPaise,
                refundedAt: new Date(),
                updatedAt: new Date(),
              })
              .where(eq(orders.id, item.order.id))
              .returning();
            if (refundedOrder) finalOrders.push(refundedOrder);

            await tx.insert(walletLedger).values({
              userUid: uid,
              type: 'auto_refund',
              amountPaise: item.leg.chargedPaise,
              title: `Auto-Refund · ${bundle.name} (${item.leg.label})`,
              referenceId: item.order.orderCode,
            });
          });
          refundedCount += 1;
          refundedPaise += item.leg.chargedPaise;
        }
      }

      // Referral bonus if at least one leg succeeded and first paid order
      const netChargedPaise = allocated.totalChargedPaise - refundedPaise;
      if (
        succeededCount > 0 &&
        netChargedPaise > 0 &&
        txResult.userRow.referredBy &&
        !txResult.userRow.referralRewarded
      ) {
        const bonusPaise = Math.max(
          1,
          Math.round((netChargedPaise * Math.min(5, settings.referralPct)) / 100),
        );
        await db.transaction(async (tx) => {
          const [freshUser] = await tx
            .select()
            .from(users)
            .where(eq(users.uid, uid))
            .for('update')
            .limit(1);
          if (!freshUser || freshUser.referralRewarded || !freshUser.referredBy) return;
          await tx
            .update(users)
            .set({ referralRewarded: true, updatedAt: new Date() })
            .where(eq(users.uid, uid));
          await tx
            .update(users)
            .set({
              walletBalancePaise: sql`${users.walletBalancePaise} + ${bonusPaise}`,
              updatedAt: new Date(),
            })
            .where(eq(users.uid, freshUser.referredBy));
          await tx.insert(walletLedger).values({
            userUid: freshUser.referredBy,
            type: 'referral_bonus',
            amountPaise: bonusPaise,
            title: `5% Refer & Earn bonus from ${freshUser.displayName}'s first order`,
            referenceId: bundle.id,
          });
        });
      }

      const [[freshUser], weeklyStreak] = await Promise.all([
        db.select().from(users).where(eq(users.uid, uid)).limit(1),
        getUserWeeklyStreak(uid),
      ]);

      const bundleAvgTimes = getCachedAverageTimeSnapshot();
      const enrichedBundleOrders = finalOrders.map((o) => enrichOrderWithEta(o, bundleAvgTimes));
      const bundleLiveUser = await buildLiveUserProfile(freshUser, settings.goldVipMaxCapPct);

      if (succeededCount === 0) {
        const baseBundleError = !isSmmConfigured()
          ? 'Live fulfillment credentials are not configured yet — your full wallet balance was automatically refunded.'
          : firstRejectionReason || DEFAULT_ORDER_REJECTED_MESSAGE;
        const bundleError =
          isFounderUser(req.user) && firstUpstreamDetail
            ? `${baseBundleError} [Founder Debug: ${firstUpstreamDetail}]`
            : baseBundleError;
        res.status(422).json({
          error: bundleError,
          autoRefunded: true,
          orders: enrichedBundleOrders,
          succeededCount,
          refundedCount,
          refundedPaise,
          user: bundleLiveUser,
          weeklyStreak,
        });
        return;
      }

      const partialMessage =
        refundedCount > 0
          ? `${bundle.name} launched (${succeededCount}/${allocated.legs.length} parts active · ₹${(refundedPaise / 100).toFixed(2)} auto-refunded for the failed part).`
          : `${bundle.name} launched! All ${succeededCount} parts are live in Orders.`;

      res.status(201).json({
        orders: enrichedBundleOrders,
        succeededCount,
        refundedCount,
        refundedPaise,
        totalChargedPaise: netChargedPaise,
        normalTotalPaise: allocated.normalTotalPaise,
        savingsPaise: allocated.savingsPaise,
        message: partialMessage,
        user: bundleLiveUser,
        weeklyStreak,
      });
    } catch (error) {
      if (error instanceof Error) {
        if (error.message.startsWith('INSUFFICIENT_BALANCE:')) {
          res.status(402).json({
            error: 'Insufficient wallet balance for this pack. Add funds via 0%-fee UPI (Min ₹29).',
            code: 'INSUFFICIENT_BALANCE',
          });
          return;
        }
        if (error.message.startsWith('OUT_OF_RANGE:')) {
          res.status(400).json({ error: error.message.slice('OUT_OF_RANGE:'.length) });
          return;
        }
        if (error.message === 'BELOW_PROFIT_FLOOR') {
          res.status(400).json({
            error: 'This pack is temporarily refreshing live rates. Please try again shortly.',
          });
          return;
        }
        if (error.message === 'USER_SUSPENDED') {
          res.status(403).json({ error: 'Your account is suspended. Contact WhatsApp support.' });
          return;
        }
      }
      console.error('Order bundle failed:', error);
      res.status(500).json({ error: 'Unable to launch pack right now.' });
    }
  });

  // Weekly Order Streak -> Abuse-Proof Mystery GOD TOKEN Claim (max 1 per rolling 7-day window)
  app.post('/api/weekly-streak/claim', requireAuth, redeemTokenLimiter, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const settings = await getOrInitSettings();
      const nowMs = Date.now();
      const windowStart = new Date(nowMs - WEEKLY_STREAK_WINDOW_MS);

      const result = await db.transaction(async (tx) => {
        const [userRow] = await tx
          .select()
          .from(users)
          .where(eq(users.uid, uid))
          .for('update')
          .limit(1);
        if (!userRow) throw new Error('USER_NOT_FOUND');
        if (userRow.isSuspended) throw new Error('USER_SUSPENDED');

        const [latestClaim] = await tx
          .select()
          .from(weeklyStreakClaims)
          .where(eq(weeklyStreakClaims.userUid, uid))
          .orderBy(desc(weeklyStreakClaims.createdAt))
          .limit(1);

        const recentOrders = await tx
          .select({
            status: orders.status,
            chargedPaise: orders.chargedPaise,
            createdAt: orders.createdAt,
          })
          .from(orders)
          .where(and(eq(orders.userUid, uid), gte(orders.createdAt, windowStart)));

        const streak = computeWeeklyStreakStatus({
          orders: recentOrders,
          lastClaimAt: latestClaim?.createdAt ?? null,
          now: nowMs,
        });

        if (streak.claimedThisWeek) {
          throw new Error('STREAK_ALREADY_CLAIMED');
        }
        if (!streak.eligible) {
          throw new Error('STREAK_NOT_ELIGIBLE');
        }

        // Random ₹2 to ₹5 bonus (200 to 500 paise in whole rupees)
        const awardedPaise = crypto.randomInt(2, 6) * 100;

        await tx.insert(weeklyStreakClaims).values({
          userUid: uid,
          awardedPaise,
          qualifyingOrders: streak.paidOrdersCount,
          qualifyingSpendPaise: streak.spentPaise,
        });

        const [updatedUser] = await tx
          .update(users)
          .set({
            walletBalancePaise: sql`${users.walletBalancePaise} + ${awardedPaise}`,
            updatedAt: new Date(),
          })
          .where(eq(users.uid, uid))
          .returning();

        const [ledgerRow] = await tx
          .insert(walletLedger)
          .values({
            userUid: uid,
            type: 'mystery_token',
            amountPaise: awardedPaise,
            title: 'Weekly Streak Mystery GOD TOKEN Bonus',
            referenceId: 'WEEKLY-STREAK',
          })
          .returning();

        return { awardedPaise, updatedUser, ledgerRow };
      });

      const [weeklyStreak, liveUser] = await Promise.all([
        getUserWeeklyStreak(uid),
        buildLiveUserProfile(result.updatedUser, settings.goldVipMaxCapPct),
      ]);
      res.json({
        awardedPaise: result.awardedPaise,
        user: liveUser,
        ledgerEntry: result.ledgerRow,
        weeklyStreak,
      });
    } catch (error) {
      if (error instanceof Error) {
        if (error.message === 'STREAK_ALREADY_CLAIMED') {
          res.status(409).json({
            error: 'Weekly Streak bonus already claimed this week. Come back next week!',
          });
          return;
        }
        if (error.message === 'STREAK_NOT_ELIGIBLE') {
          res.status(400).json({
            error: `Complete ${WEEKLY_STREAK_TARGET_ORDERS} paid orders (min ₹${WEEKLY_STREAK_TARGET_SPEND_PAISE / 100} total spent) this week to unlock your Free Mystery GOD TOKEN.`,
          });
          return;
        }
        if (error.message === 'USER_SUSPENDED') {
          res.status(403).json({ error: 'Account is suspended.' });
          return;
        }
      }
      console.error('Weekly streak claim failed:', error);
      res.status(500).json({ error: 'Unable to claim Weekly Streak token right now.' });
    }
  });

  // Phase 4: 1-Tap Refill with strict 24-hour per-order cooldown
  app.post('/api/refill', requireAuth, refillLimiter, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const orderId = Number(req.body?.orderId);
      const rows = await db
        .select()
        .from(orders)
        .where(eq(orders.id, orderId))
        .limit(1);
      const order = rows[0];
      if (!order || order.userUid !== uid) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      if (!order.refillProtected || order.status !== 'Completed') {
        res.status(400).json({ error: 'Refill is available on refill-protected completed orders.' });
        return;
      }

      const cooldownMs = getRefillCooldownRemainingMs(order.refillRequestedAt);
      if (cooldownMs > 0) {
        const hoursLeft = Math.max(1, Math.ceil(cooldownMs / (60 * 60 * 1000)));
        res.status(429).json({
          error: `Refill already requested recently. You can request another refill in ~${hoursLeft}h.`,
        });
        return;
      }

      if (order.upstreamOrderId && isSmmConfigured()) {
        await requestWholesaleRefill(order.upstreamOrderId);
      }
      const now = new Date();
      const [updated] = await db
        .update(orders)
        .set({ refillRequested: true, refillRequestedAt: now, updatedAt: now })
        .where(eq(orders.id, order.id))
        .returning();
      res.json({
        order: enrichOrderWithEta(updated, getCachedAverageTimeSnapshot()),
        message: '30D Refill Shield activated — refill queued!',
      });
    } catch (error) {
      console.error('Refill error:', error);
      res.status(422).json({ error: 'Refill request could not be queued right now.' });
    }
  });

  // Phase 5: Mystery GOD TOKEN Atomic Redemption
  app.post('/api/redeem-token', requireAuth, redeemTokenLimiter, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const code = String(req.body?.code ?? '').trim().toUpperCase();
      if (!code || code.length < 3 || code.length > 32) {
        res.status(400).json({ error: 'Please enter a valid Mystery GOD TOKEN code.' });
        return;
      }

      const settings = await getOrInitSettings();
      const result = await db.transaction(async (tx) => {
        const [tokenRow] = await tx
          .select()
          .from(mysteryTokens)
          .where(eq(mysteryTokens.code, code))
          .for('update')
          .limit(1);

        if (!tokenRow || !tokenRow.enabled) {
          throw new Error('TOKEN_INVALID');
        }
        if (tokenRow.claimedCount >= tokenRow.maxClaims) {
          throw new Error('TOKEN_EXHAUSTED');
        }

        const claimKey = `${code}_${uid}`;
        const existingClaim = await tx
          .select()
          .from(tokenClaims)
          .where(eq(tokenClaims.claimKey, claimKey))
          .limit(1);
        if (existingClaim[0]) {
          throw new Error('ALREADY_CLAIMED');
        }

        if (tokenRow.requireFirstDeposit) {
          const approvedDeposits = await tx
            .select({ utr: upiDeposits.utr })
            .from(upiDeposits)
            .where(eq(upiDeposits.userUid, uid))
            .limit(10);
          const hasApproved = approvedDeposits.length > 0;
          if (!hasApproved) {
            throw new Error('FIRST_DEPOSIT_REQUIRED');
          }
        }

        const minP = Math.max(100, tokenRow.minPaise);
        const maxP = Math.max(minP, tokenRow.maxPaise);
        const awardedPaise =
          tokenRow.mode === 'fixed' || minP === maxP
            ? minP
            : crypto.randomInt(Math.floor(minP / 100), Math.floor(maxP / 100) + 1) * 100;

        await tx.insert(tokenClaims).values({
          claimKey,
          code,
          userUid: uid,
          awardedPaise,
        });

        await tx
          .update(mysteryTokens)
          .set({ claimedCount: tokenRow.claimedCount + 1 })
          .where(eq(mysteryTokens.code, code));

        const [updatedUser] = await tx
          .update(users)
          .set({
            walletBalancePaise: sql`${users.walletBalancePaise} + ${awardedPaise}`,
            updatedAt: new Date(),
          })
          .where(eq(users.uid, uid))
          .returning();

        const [ledgerRow] = await tx
          .insert(walletLedger)
          .values({
            userUid: uid,
            type: 'mystery_token',
            amountPaise: awardedPaise,
            title: `Mystery GOD TOKEN Reward (${code})`,
            referenceId: code,
          })
          .returning();

        return { awardedPaise, updatedUser, ledgerRow };
      });

      res.json({
        awardedPaise: result.awardedPaise,
        user: await buildLiveUserProfile(result.updatedUser, settings.goldVipMaxCapPct),
        ledgerEntry: result.ledgerRow,
      });
    } catch (error) {
      if (error instanceof Error) {
        if (error.message === 'ALREADY_CLAIMED') {
          res.status(409).json({ error: 'Already claimed this Mystery GOD TOKEN on your account.' });
          return;
        }
        if (error.message === 'TOKEN_EXHAUSTED') {
          res.status(410).json({ error: 'All drops for this Mystery GOD TOKEN have been claimed.' });
          return;
        }
        if (error.message === 'FIRST_DEPOSIT_REQUIRED') {
          res.status(403).json({
            error: 'Complete your first ₹29+ UPI deposit to unlock this exclusive token drop.',
          });
          return;
        }
        if (error.message === 'TOKEN_INVALID') {
          res.status(404).json({ error: 'Invalid or expired Mystery GOD TOKEN.' });
          return;
        }
      }
      console.error('Redeem token failed:', error);
      res.status(500).json({ error: 'Unable to redeem Mystery GOD TOKEN right now.' });
    }
  });

  // Phase 5: Ultra-Fast Streaming Gemini Growth Assistant (SSE)
  app.post('/api/assistant/stream', requireAuth, assistantLimiter, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const messages = Array.isArray(req.body?.messages) ? req.body.messages : [];
      const deepThinking = Boolean(req.body?.deepThinking);
      if (messages.length === 0) {
        res.status(400).json({ error: 'Please enter a message.' });
        return;
      }

      const [userRows, settings] = await Promise.all([
        db.select().from(users).where(eq(users.uid, uid)).limit(1),
        getOrInitSettings(),
      ]);
      const userRow = userRows[0];
      if (!userRow) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }
      const liveCatalog = await buildCatalogWithOverrides(settings.globalMarkupPct, false);

      const cleanHistory = messages
        .filter(
          (m: unknown): m is { role: 'user' | 'assistant'; text: string } =>
            Boolean(m && typeof m === 'object' && typeof (m as { text?: unknown }).text === 'string'),
        )
        .map((m: { role: 'user' | 'assistant'; text: string }) => ({
          role: m.role === 'assistant' ? ('assistant' as const) : ('user' as const),
          text: m.text.slice(0, 1000),
        }));

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders();

      const sendEvent = (payload: Record<string, unknown>) => {
        if (!res.writableEnded) {
          res.write(`data: ${JSON.stringify(payload)}\n\n`);
        }
      };

      const result = await streamGrowthAssistant({
        history: cleanHistory,
        userContext: {
          displayName: userRow.displayName,
          walletBalancePaise: userRow.walletBalancePaise,
          totalSpentPaise: userRow.totalSpentPaise,
          goldVipMaxCapPct: settings.goldVipMaxCapPct,
          globalMarkupPct: settings.globalMarkupPct,
          liveCatalog,
        },
        deepThinking,
        onChunk: (delta) => {
          sendEvent({ type: 'delta', text: delta });
        },
      });

      sendEvent({
        type: 'done',
        reply: result.replyText,
        replyText: result.replyText,
        actionCards: result.actionCards,
      });
      res.end();
    } catch (error) {
      console.error('Streaming AI Assistant error:', error);
      const errMsg =
        'The Growth Assistant is momentarily busy. Please try again in a second.';
      if (res.headersSent) {
        if (!res.writableEnded) {
          res.write(`data: ${JSON.stringify({ type: 'error', error: errMsg })}\n\n`);
          res.end();
        }
      } else {
        res.status(502).json({ error: errMsg });
      }
    }
  });

  // Phase 5: Non-streaming Gemini Assistant endpoint (single-pass fast)
  app.post('/api/assistant', requireAuth, assistantLimiter, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const messages = Array.isArray(req.body?.messages) ? req.body.messages : [];
      const deepThinking = Boolean(req.body?.deepThinking);
      if (messages.length === 0) {
        res.status(400).json({ error: 'Please enter a message.' });
        return;
      }

      const [userRows, settings] = await Promise.all([
        db.select().from(users).where(eq(users.uid, uid)).limit(1),
        getOrInitSettings(),
      ]);
      const userRow = userRows[0];
      if (!userRow) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }
      const liveCatalog = await buildCatalogWithOverrides(settings.globalMarkupPct, false);

      const cleanHistory = messages
        .filter(
          (m: unknown): m is { role: 'user' | 'assistant'; text: string } =>
            Boolean(m && typeof m === 'object' && typeof (m as { text?: unknown }).text === 'string'),
        )
        .map((m: { role: 'user' | 'assistant'; text: string }) => ({
          role: m.role === 'assistant' ? ('assistant' as const) : ('user' as const),
          text: m.text.slice(0, 1000),
        }));

      const result = await runGrowthAssistant({
        history: cleanHistory,
        userContext: {
          displayName: userRow.displayName,
          walletBalancePaise: userRow.walletBalancePaise,
          totalSpentPaise: userRow.totalSpentPaise,
          goldVipMaxCapPct: settings.goldVipMaxCapPct,
          globalMarkupPct: settings.globalMarkupPct,
          liveCatalog,
        },
        deepThinking,
      });

      res.json(result);
    } catch (error) {
      console.error('AI Assistant error:', error);
      res.status(502).json({
        error: 'The Growth Assistant is momentarily busy. Please try again in a second.',
      });
    }
  });

  // Phase 6: Global /api/admin/* First Lock — strictly verified FOUNDER_EMAILS only (403 even with valid PIN)
  app.use('/api/admin', requireAuth, requireFounderEmail);
  // Global /api/founder/* Dual Lock — strictly verified FOUNDER_EMAILS + valid Founder Passphrase HMAC session token
  app.use('/api/founder', requireAuth, requireFounderAdmin);

  // Phase 6: Founder Admin Console Unlock (Second Lock: Founder Passphrase + Brute-Force Lockout)
  app.post(
    '/api/admin/unlock',
    requireAuth,
    requireFounderEmail,
    adminUnlockLimiter,
    async (req: AuthRequest, res) => {
      try {
        const uidKey = getClientKey(req, 'unlock');
        const ipKey = `unlock:ip:${req.ip || req.socket?.remoteAddress || 'unknown'}`;
        const uidGuard = adminUnlockBruteForce.check(uidKey);
        const ipGuard = adminUnlockBruteForce.check(ipKey);
        if (uidGuard.blocked || ipGuard.blocked) {
          const retryAfterSec = Math.max(uidGuard.retryAfterSec, ipGuard.retryAfterSec);
          const mins = Math.max(1, Math.ceil(retryAfterSec / 60));
          res.setHeader('Retry-After', String(retryAfterSec));
          res.status(429).json({
            error: `Too many failed attempts. Founder unlock is paused for ${mins} min.`,
            retryAfterSec,
          });
          return;
        }

        const pin = String(req.body?.pin ?? '').trim();
        const settings = await getOrInitSettings();
        if (!verifyPin(pin, settings.founderPinHash)) {
          const failUid = adminUnlockBruteForce.recordFailure(uidKey);
          const failIp = adminUnlockBruteForce.recordFailure(ipKey);
          const remaining = Math.min(failUid.remainingAttempts, failIp.remainingAttempts);
          if (failUid.locked || failIp.locked) {
            const retryAfterSec = Math.max(failUid.retryAfterSec, failIp.retryAfterSec);
            res.setHeader('Retry-After', String(retryAfterSec));
            res.status(429).json({
              error: 'Too many failed attempts. Founder unlock is locked for 15 minutes.',
              retryAfterSec,
            });
            return;
          }
          res.status(401).json({
            error: `Incorrect Founder Admin Password. (${remaining} attempt${remaining === 1 ? '' : 's'} remaining)`,
          });
          return;
        }

        adminUnlockBruteForce.reset(uidKey);
        adminUnlockBruteForce.reset(ipKey);
        const sessionToken = createFounderSessionToken(req.user!.uid);
        res.json({ sessionToken });
      } catch (error) {
        console.error('Admin unlock error:', error);
        res.status(500).json({ error: 'Failed to verify Founder Admin Password.' });
      }
    },
  );

  // Phase 6: Founder Admin Overview
  app.get('/api/admin/overview', requireAuth, requireFounderAdmin, async (_req, res) => {
    try {
      const settings = await getOrInitSettings();
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);

      const cutoff24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const [
        apiBalance,
        allDeposits,
        allTokens,
        allPromos,
        allUsers,
        recentOrders,
        todayOrders,
        last24hOrders,
        allServices,
      ] = await Promise.all([
        fetchWholesaleBalance(),
        db.select().from(upiDeposits).orderBy(desc(upiDeposits.createdAt)).limit(60),
        db.select().from(mysteryTokens).orderBy(desc(mysteryTokens.createdAt)).limit(50),
        db.select().from(promoCodes).orderBy(desc(promoCodes.createdAt)).limit(50),
        db.select().from(users).orderBy(desc(users.createdAt)).limit(100),
        db.select().from(orders).orderBy(desc(orders.createdAt)).limit(50),
        db.select().from(orders).where(gte(orders.createdAt, startOfDay)),
        db
          .select({
            serviceId: orders.serviceId,
            status: orders.status,
            createdAt: orders.createdAt,
            updatedAt: orders.updatedAt,
          })
          .from(orders)
          .where(gte(orders.updatedAt, cutoff24h)),
        buildCatalogWithOverrides(settings.globalMarkupPct, true),
      ]);

      const { countsByServiceId: canceled24hByServiceId } = computeBadServices24h(last24hOrders);

      const todayProfitPaise = todayOrders
        .filter((o) => o.status !== 'Refunded' && o.status !== 'Canceled')
        .reduce((sum, o) => sum + Math.max(0, o.chargedPaise - o.wholesaleCostPaise), 0);

      const membershipByUid = new Map<string, MembershipTier>();
      const nowMs = Date.now();
      for (const u of allUsers) {
        const m = getEffectiveMembershipStatus(u.membershipTier, u.membershipExpiresAt, nowMs);
        membershipByUid.set(u.uid, m.tier);
      }
      const tierPriorityRank: Record<MembershipTier, number> = {
        ultra: 0,
        premium: 1,
        none: 2,
      };
      const pendingDeposits = allDeposits
        .filter((d) => d.status === 'pending')
        .map((d) => ({
          ...d,
          userMembershipTier: membershipByUid.get(d.userUid) ?? ('none' as MembershipTier),
        }))
        .sort((a, b) => {
          const rankDiff =
            tierPriorityRank[a.userMembershipTier] - tierPriorityRank[b.userMembershipTier];
          if (rankDiff !== 0) return rankDiff;
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        });

      res.json({
        apiBalanceInr: apiBalance.balanceInr,
        apiConfigured: apiBalance.configured,
        apiBalanceError: apiBalance.error,
        todayProfitPaise,
        pendingUpiCount: pendingDeposits.length,
        activeUsersCount: allUsers.length,
        globalMarkupPct: settings.globalMarkupPct,
        pendingDeposits,
        recentDeposits: allDeposits.slice(0, 20).map((d) => ({
          ...d,
          screenshotDataUrl: undefined,
          userMembershipTier: membershipByUid.get(d.userUid) ?? ('none' as MembershipTier),
        })),
        tokens: allTokens,
        promos: allPromos.map((p) => ({
          ...p,
          expiresAt: p.expiresAt ? p.expiresAt.toISOString() : null,
          createdAt: p.createdAt.toISOString(),
        })),
        users: allUsers.map((u) => ({
          ...toUserProfile(u, settings.goldVipMaxCapPct, [], nowMs),
          createdAt: u.createdAt.toISOString(),
        })),
        recentOrders,
        settings: toPublicSettings(settings),
        services: allServices,
        canceled24hByServiceId,
        launchReadiness: {
          wholesaleApiConfigured: apiBalance.configured,
          customFounderPasswordSet: Boolean(
            (process.env['FOUNDER_PIN'] ?? '').trim().length >= 4 || settings.founderPinHash,
          ),
          receivingUpiConfigured: Boolean(
            settings.receivingUpiId && settings.receivingUpiId.includes('@'),
          ),
          rateLimitingActive: true,
        },
      });
    } catch (error) {
      console.error('Admin overview failed:', error);
      res.status(500).json({ error: 'Unable to load Founder Console data.' });
    }
  });

  // Tab 1: Approve Pending UPI Deposit (Atomic Credit + Passbook Log)
  app.post('/api/admin/deposits/:utr/approve', requireAuth, requireFounderAdmin, async (req, res) => {
    try {
      const utr = String(req.params['utr'] ?? '').trim();
      if (!validateUtr(utr)) {
        res.status(400).json({ error: 'Invalid 12-digit UTR.' });
        return;
      }

      const approved = await approvePendingDepositTx(utr);
      res.json({
        approved: true,
        utr: approved.deposit.utr,
        amountPaise: approved.deposit.amountPaise,
        promoBonusPaise: approved.promoBonusPaise,
        promoCodeApplied: approved.promoCodeApplied,
        welcomeBonusPaise: approved.welcomeBonusPaise,
      });
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('ALREADY_PROCESSED')) {
        res.status(409).json({ error: 'This deposit has already been processed.' });
        return;
      }
      if (error instanceof Error && error.message === 'NOT_FOUND') {
        res.status(404).json({ error: 'Deposit not found.' });
        return;
      }
      console.error('Approve deposit failed:', error);
      res.status(500).json({ error: 'Failed to approve deposit.' });
    }
  });

  app.post('/api/admin/deposits/:utr/reject', requireAuth, requireFounderAdmin, async (req, res) => {
    try {
      const utr = String(req.params['utr'] ?? '').trim();
      if (!validateUtr(utr)) {
        res.status(400).json({ error: 'Invalid 12-digit UTR.' });
        return;
      }
      await rejectPendingDepositTx(utr);
      res.json({ rejected: true, utr });
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('ALREADY_PROCESSED')) {
        res.status(409).json({ error: 'This deposit has already been processed.' });
        return;
      }
      if (error instanceof Error && error.message === 'NOT_FOUND') {
        res.status(404).json({ error: 'Deposit not found.' });
        return;
      }
      console.error('Reject deposit failed:', error);
      res.status(500).json({ error: 'Failed to reject deposit.' });
    }
  });

  // Tab 2: Create & Toggle Mystery GOD TOKEN drops
  app.post('/api/admin/tokens', requireAuth, requireFounderAdmin, async (req, res) => {
    try {
      const code = String(req.body?.code ?? '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '');
      const mode = req.body?.mode === 'fixed' ? 'fixed' : 'random';
      const minInr = Math.max(1, Number(req.body?.minInr ?? 2));
      const maxInr = mode === 'fixed' ? minInr : Math.max(minInr, Number(req.body?.maxInr ?? 5));
      const maxClaims = Math.min(10000, Math.max(1, Math.floor(Number(req.body?.maxClaims ?? 50))));
      const requireFirstDeposit = Boolean(req.body?.requireFirstDeposit);

      if (code.length < 3 || code.length > 32) {
        res.status(400).json({ error: 'Token code must be 3–32 alphanumeric/hyphen characters.' });
        return;
      }

      const [created] = await db
        .insert(mysteryTokens)
        .values({
          code,
          mode,
          minPaise: Math.round(minInr * 100),
          maxPaise: Math.round(maxInr * 100),
          maxClaims,
          claimedCount: 0,
          requireFirstDeposit,
          enabled: true,
        })
        .onConflictDoUpdate({
          target: mysteryTokens.code,
          set: {
            mode,
            minPaise: Math.round(minInr * 100),
            maxPaise: Math.round(maxInr * 100),
            maxClaims,
            requireFirstDeposit,
            enabled: true,
          },
        })
        .returning();

      res.status(201).json({ token: created });
    } catch (error) {
      console.error('Create token failed:', error);
      res.status(500).json({ error: 'Failed to create Mystery GOD TOKEN.' });
    }
  });

  app.patch('/api/admin/tokens/:code', requireAuth, requireFounderAdmin, async (req, res) => {
    try {
      const code = String(req.params['code'] ?? '').trim().toUpperCase();
      const enabled = Boolean(req.body?.enabled);
      const [updated] = await db
        .update(mysteryTokens)
        .set({ enabled })
        .where(eq(mysteryTokens.code, code))
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'Token not found.' });
        return;
      }
      res.json({ token: updated });
    } catch (error) {
      console.error('Toggle token failed:', error);
      res.status(500).json({ error: 'Failed to update token.' });
    }
  });

  // Tab 3: Reset All Pricing to Default (clear all overrides & set Global Markup to 75% Smart Reasonable mode)
  app.post('/api/admin/pricing/reset', requireAuth, requireFounderAdmin, async (_req, res) => {
    try {
      await getOrInitSettings();
      await db.transaction(async (tx) => {
        await tx.delete(serviceOverrides);
        await tx
          .update(appSettings)
          .set({ globalMarkupPct: 75, updatedAt: new Date() })
          .where(eq(appSettings.id, 'global'));
      });
      const services = await buildCatalogWithOverrides(75, true);
      res.json({ globalMarkupPct: 75, services });
    } catch (error) {
      console.error('Pricing reset failed:', error);
      res.status(500).json({ error: 'Failed to reset pricing to default.' });
    }
  });

  // Tab 3: Founder-Only 1-Tap "Apply Reasonable Prices to All Services"
  // Recalculates retail prices for ALL curated + imported services in PostgreSQL using live wholesale rates
  // and the High-Trust Reasonable 3-Tier formula, clearing stale high custom overrides (preserving hidden flags).
  app.post(
    '/api/founder/pricing/apply-reasonable-all',
    requireAuth,
    requireFounderAdmin,
    async (_req, res) => {
      try {
        await getOrInitSettings();

        // Fetch freshest live wholesale rates if supplier credentials are configured; fall back safely to cache
        let liveRatesMap = new Map<number, number>();
        try {
          const strict = await fetchUpstreamServicesStrict(true);
          if (strict.configured && !strict.error && strict.services.length > 0) {
            for (const item of strict.services) {
              liveRatesMap.set(item.serviceId, item.wholesalePer1kPaise);
            }
          } else {
            const snap = await getCachedWholesaleCatalogSnapshot();
            liveRatesMap = snap.ratesPer1kPaise;
          }
        } catch {
          const snap = await getCachedWholesaleCatalogSnapshot();
          liveRatesMap = snap.ratesPer1kPaise;
        }

        const customRows = await db.select().from(customCatalogServices);
        const existingOverrides = await db.select().from(serviceOverrides);
        const clearedOverridesCount = existingOverrides.filter(
          (ov) => ov.customSellPer1kPaise !== null,
        ).length;

        let importedUpdatedCount = 0;

        await db.transaction(async (tx) => {
          // 1. Reset globalMarkupPct to 75 (Smart 3-Tier Reasonable default)
          await tx
            .update(appSettings)
            .set({ globalMarkupPct: 75, updatedAt: new Date() })
            .where(eq(appSettings.id, 'global'));

          // 2. Clear stale high customSellPer1kPaise overrides while preserving hidden flags
          await tx
            .update(serviceOverrides)
            .set({ customSellPer1kPaise: null, updatedAt: new Date() });

          // 3. Recalculate every imported service in PostgreSQL with live wholesale + 3-tier reasonable formula
          for (const row of customRows) {
            const liveWholesale = liveRatesMap.get(row.serviceId) ?? row.apiPer1kPaise;
            const safeWholesale = Math.max(1, Math.round(liveWholesale));
            const smart = calculateSmart3TierRetail(safeWholesale);
            const minProfitFloor = computeMinProfitFloorPaise(safeWholesale);
            const newSell = Math.max(minProfitFloor, smart.retailPer1kPaise);
            const newMinFloor = Math.max(300, Math.ceil(minProfitFloor / 100) * 100);

            await tx
              .update(customCatalogServices)
              .set({
                apiPer1kPaise: safeWholesale,
                sellPer1kPaise: newSell,
                minRetailFloorPer1kPaise: newMinFloor,
                updatedAt: new Date(),
              })
              .where(eq(customCatalogServices.serviceId, row.serviceId));
            importedUpdatedCount += 1;
          }
        });

        const services = await buildCatalogWithOverrides(75, true);
        const curatedCount = CURATED_SERVICES.length;
        const updatedCount = curatedCount + importedUpdatedCount;

        res.json({
          ok: true,
          updatedCount,
          curatedCount,
          importedCount: importedUpdatedCount,
          clearedOverridesCount,
          globalMarkupPct: 75,
          services,
          message: `Applied High-Trust Reasonable Prices to ${updatedCount} services (${curatedCount} curated + ${importedUpdatedCount} imported) · +35% profit floor locked.`,
        });
      } catch (error) {
        console.error('Apply reasonable pricing to all services failed:', error);
        res.status(500).json({ error: 'Failed to recalculate reasonable prices right now.' });
      }
    },
  );

  // Tab 3: Global Markup & Per-Service Overrides
  app.put('/api/admin/pricing', requireAuth, requireFounderAdmin, async (req, res) => {
    try {
      if (typeof req.body?.globalMarkupPct === 'number') {
        const clamped = Math.min(150, Math.max(30, Math.round(req.body.globalMarkupPct)));
        await getOrInitSettings();
        await db
          .update(appSettings)
          .set({ globalMarkupPct: clamped, updatedAt: new Date() })
          .where(eq(appSettings.id, 'global'));
      }

      if (typeof req.body?.serviceId === 'number') {
        const svc = await resolveServiceById(req.body.serviceId);
        if (!svc) {
          res.status(400).json({ error: 'Unknown service ID.' });
          return;
        }
        const customSellInr =
          req.body.customSellPer1kInr === null || req.body.customSellPer1kInr === ''
            ? null
            : Number(req.body.customSellPer1kInr);
        const customSellPaise =
          customSellInr !== null && Number.isFinite(customSellInr) && customSellInr > 0
            ? Math.round(customSellInr * 100)
            : null;
        const hidden = Boolean(req.body.hidden);

        await db
          .insert(serviceOverrides)
          .values({
            serviceId: svc.id,
            customSellPer1kPaise: customSellPaise,
            hidden,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: serviceOverrides.serviceId,
            set: {
              customSellPer1kPaise: customSellPaise,
              hidden,
              updatedAt: new Date(),
            },
          });
      }

      const settings = await getOrInitSettings();
      const services = await buildCatalogWithOverrides(settings.globalMarkupPct, true);
      res.json({ globalMarkupPct: settings.globalMarkupPct, services });
    } catch (error) {
      console.error('Pricing update failed:', error);
      res.status(500).json({ error: 'Failed to update pricing.' });
    }
  });

  // Tab 3: Founder Live Supplier Catalog (shared by /api/founder/services/supplier-catalog & /api/admin/upstream-services)
  const handleFetchSupplierCatalog = async (req: express.Request, res: express.Response) => {
    try {
      const forceRefresh = req.query['refresh'] === '1';
      const [upstream, existingCustom] = await Promise.all([
        fetchUpstreamServicesStrict(forceRefresh),
        db.select({ serviceId: customCatalogServices.serviceId }).from(customCatalogServices),
      ]);

      if (!upstream.configured) {
        res.status(503).json({
          configured: false,
          services: [],
          error:
            upstream.error ||
            'Configure SMM_API_URL and SMM_API_KEY in Secrets to browse live services.',
        });
        return;
      }

      if (upstream.error) {
        res.status(502).json({
          configured: true,
          services: [],
          error: upstream.error,
        });
        return;
      }

      const existingIds = new Set<number>([
        ...CURATED_SERVICES.map((s) => s.id),
        ...existingCustom.map((r) => r.serviceId),
      ]);

      const list: UpstreamLiveService[] = [];
      for (const item of upstream.services) {
        const strict = classifySupplierServicePlatform(item.category, item.name);
        if (!strict.platform || strict.conflict || strict.platform === 'Other') {
          continue;
        }
        const suggestedPlatform = strict.platform;
        const suggestedCleanName = sanitizeSupplierServiceName(item.name, suggestedPlatform);
        if (isMisclassifiedImportedService({ platform: suggestedPlatform, name: suggestedCleanName })) {
          continue;
        }
        const suggestedSubCategory = deriveServiceSubCategory(
          suggestedCleanName,
          item.category,
          null,
          suggestedPlatform,
        );
        const smartPricing = calculateSmart3TierRetail(item.wholesalePer1kPaise);

        list.push({
          serviceId: item.serviceId,
          name: suggestedCleanName,
          category: item.category,
          suggestedPlatform,
          suggestedSubCategory,
          suggestedCleanName,
          wholesalePer1kPaise: item.wholesalePer1kPaise,
          suggestedSellPer1kPaise: smartPricing.retailPer1kPaise,
          markupTier: smartPricing.tier,
          markupLabel: smartPricing.label,
          minQty: item.minQty,
          maxQty: item.maxQty,
          refill: item.refill,
          alreadyAdded: existingIds.has(item.serviceId),
        });
      }

      res.json({ configured: true, services: list });
    } catch (error) {
      console.error('Fetch upstream services failed:', error);
      res.status(502).json({ error: 'Unable to fetch live services list right now.' });
    }
  };

  app.get(
    '/api/founder/services/supplier-catalog',
    requireAuth,
    requireFounderAdmin,
    handleFetchSupplierCatalog,
  );
  app.get(
    '/api/admin/upstream-services',
    requireAuth,
    requireFounderAdmin,
    handleFetchSupplierCatalog,
  );

  // Tab 3: 1-Click "Auto-Import Top 200 Real Services" Engine (Founder-only, live supplier API -> PostgreSQL)
  app.post(
    '/api/founder/services/auto-import',
    requireAuth,
    requireFounderAdmin,
    async (req, res) => {
      try {
        const rawTarget = Number(req.body?.targetCount ?? 200);
        const targetCount = Number.isFinite(rawTarget)
          ? Math.max(1, Math.min(200, Math.floor(rawTarget)))
          : 200;

        const [upstream, existingCustom] = await Promise.all([
          fetchUpstreamServicesStrict(true),
          db.select({ serviceId: customCatalogServices.serviceId }).from(customCatalogServices),
        ]);

        if (!upstream.configured) {
          res.status(503).json({
            error:
              upstream.error ||
              'Configure SMM_API_URL and SMM_API_KEY in Secrets to auto-import live services.',
          });
          return;
        }

        if (upstream.error) {
          res.status(502).json({ error: upstream.error });
          return;
        }

        if (upstream.services.length === 0) {
          res.status(502).json({
            error: 'Live catalog returned 0 valid services. Please retry shortly.',
          });
          return;
        }

        const existingIds = new Set<number>([
          ...CURATED_SERVICES.map((s) => s.id),
          ...existingCustom.map((r) => r.serviceId),
        ]);

        const selection = selectTopBalancedServices({
          rawServices: upstream.services,
          existingServiceIds: existingIds,
          targetCount,
        });

        if (selection.selected.length > 0) {
          const rowsToInsert = selection.selected.map((svc) => ({
            serviceId: svc.serviceId,
            platform: svc.platform,
            subCategory: svc.subCategory,
            name: svc.name,
            tag: svc.tag,
            apiPer1kPaise: svc.apiPer1kPaise,
            sellPer1kPaise: svc.sellPer1kPaise,
            minRetailFloorPer1kPaise: svc.minRetailFloorPer1kPaise,
            minQty: svc.minQty,
            maxQty: svc.maxQty,
            refillProtected: svc.refillProtected,
            active: true,
          }));

          await db
            .insert(customCatalogServices)
            .values(rowsToInsert)
            .onConflictDoNothing({ target: customCatalogServices.serviceId });
        }

        const settings = await getOrInitSettings();
        const activeCatalog = await buildCatalogWithOverrides(settings.globalMarkupPct, false);
        const allAdminServices = await buildCatalogWithOverrides(settings.globalMarkupPct, true);
        const importedCount = selection.selected.length;
        const totalActiveCount = activeCatalog.length;

        const message =
          importedCount > 0
            ? `Imported ${importedCount} real services · ${totalActiveCount} total active`
            : `All top live services are already imported · ${totalActiveCount} total active`;

        res.status(importedCount > 0 ? 201 : 200).json({
          ok: true,
          importedCount,
          totalActiveCount,
          platformBreakdown: selection.platformBreakdown,
          message,
          services: allAdminServices,
        });
      } catch (error) {
        console.error('Auto-import top services failed:', error);
        res.status(500).json({
          error: 'Failed to auto-import live services. Please check server logs and try again.',
        });
      }
    },
  );

  // Tab 3: 1-Click "Clean & Re-Import Verified Services" (Founder-only, cleans misclassified imported rows + strict re-import)
  app.post(
    '/api/founder/services/clean-and-reimport',
    requireAuth,
    requireFounderAdmin,
    async (req, res) => {
      try {
        const rawTarget = Number(req.body?.targetCount ?? 200);
        const targetCount = Number.isFinite(rawTarget)
          ? Math.max(1, Math.min(200, Math.floor(rawTarget)))
          : 200;

        const upstream = await fetchUpstreamServicesStrict(true);
        if (!upstream.configured) {
          res.status(503).json({
            error:
              upstream.error ||
              'Configure SMM_API_URL and SMM_API_KEY in Secrets to clean & re-import live services.',
          });
          return;
        }
        if (upstream.error) {
          res.status(502).json({ error: upstream.error });
          return;
        }
        if (upstream.services.length === 0) {
          res.status(502).json({
            error: 'Live catalog returned 0 valid services. Please retry shortly.',
          });
          return;
        }

        const liveById = new Map<number, { category: string; name: string }>();
        for (const item of upstream.services) {
          liveById.set(item.serviceId, { category: item.category, name: item.name });
        }

        // Step 1: Clean all misclassified / conflicting imported rows (never touches 50 curated services or user data)
        const cleanup = await cleanupMisclassifiedImportedServices(liveById);

        // Step 2: Re-import balanced Top 200 strictly classified real services
        const remainingCustom = await db
          .select({ serviceId: customCatalogServices.serviceId })
          .from(customCatalogServices);

        const existingIds = new Set<number>([
          ...CURATED_SERVICES.map((s) => s.id),
          ...remainingCustom.map((r) => r.serviceId),
        ]);

        const selection = selectTopBalancedServices({
          rawServices: upstream.services,
          existingServiceIds: existingIds,
          targetCount,
        });

        if (selection.selected.length > 0) {
          const rowsToInsert = selection.selected.map((svc) => ({
            serviceId: svc.serviceId,
            platform: svc.platform,
            subCategory: svc.subCategory,
            name: svc.name,
            tag: svc.tag,
            apiPer1kPaise: svc.apiPer1kPaise,
            sellPer1kPaise: svc.sellPer1kPaise,
            minRetailFloorPer1kPaise: svc.minRetailFloorPer1kPaise,
            minQty: svc.minQty,
            maxQty: svc.maxQty,
            refillProtected: svc.refillProtected,
            active: true,
          }));

          await db
            .insert(customCatalogServices)
            .values(rowsToInsert)
            .onConflictDoNothing({ target: customCatalogServices.serviceId });
        }

        const settings = await getOrInitSettings();
        const activeCatalog = await buildCatalogWithOverrides(settings.globalMarkupPct, false);
        const allAdminServices = await buildCatalogWithOverrides(settings.globalMarkupPct, true);
        const importedCount = selection.selected.length;
        const totalActiveCount = activeCatalog.length;

        const message = `Cleaned ${cleanup.removedCount} misclassified & imported ${importedCount} verified services · ${totalActiveCount} total active`;

        res.status(200).json({
          ok: true,
          removedCount: cleanup.removedCount,
          importedCount,
          totalActiveCount,
          platformBreakdown: selection.platformBreakdown,
          message,
          services: allAdminServices,
        });
      } catch (error) {
        console.error('Clean and re-import services failed:', error);
        res.status(500).json({
          error: 'Failed to clean and re-import verified services. Please try again.',
        });
      }
    },
  );

  // Tab 3: Publish a real live service to GOD PANEL catalog
  app.post('/api/admin/custom-services', requireAuth, requireFounderAdmin, async (req, res) => {
    try {
      const serviceId = Math.floor(Number(req.body?.serviceId));
      const platform = String(req.body?.platform ?? '')
        .trim()
        .slice(0, 32);
      const rawName = String(req.body?.name ?? '').trim();
      const name = rawName ? sanitizeSupplierServiceName(rawName, platform).slice(0, 80) : '';
      const refillProtected = Boolean(req.body?.refillProtected);
      const tag =
        String(req.body?.tag ?? '')
          .trim()
          .slice(0, 48) || deriveCleanServiceTag(rawName, refillProtected);
      const subCategory = deriveServiceSubCategory(
        name,
        tag,
        typeof req.body?.subCategory === 'string' ? req.body.subCategory.trim() : null,
        platform,
      );
      const apiPer1kPaise = Math.max(1, Math.round(Number(req.body?.apiPer1kPaise)));
      const sellPer1kPaise = Math.max(100, Math.round(Number(req.body?.sellPer1kPaise)));
      const minQty = Math.max(1, Math.floor(Number(req.body?.minQty ?? 100)));
      const maxQty = Math.max(minQty, Math.floor(Number(req.body?.maxQty ?? 100000)));

      if (!Number.isInteger(serviceId) || serviceId <= 0) {
        res.status(400).json({ error: 'Valid numeric live Service ID is required.' });
        return;
      }
      if (!platform || !name) {
        res.status(400).json({ error: 'Platform and display name are required.' });
        return;
      }
      if (!Number.isFinite(apiPer1kPaise) || !Number.isFinite(sellPer1kPaise)) {
        res.status(400).json({ error: 'Valid wholesale and retail prices are required.' });
        return;
      }
      const minProfitSellPaise = computeMinProfitFloorPaise(apiPer1kPaise);
      if (sellPer1kPaise < minProfitSellPaise) {
        res.status(400).json({
          error: `Profit-Floor Guard: retail price must be at least ₹${(minProfitSellPaise / 100).toFixed(2)}/1K (+35% net profit minimum).`,
        });
        return;
      }

      const minRetailFloorPer1kPaise = Math.max(
        300,
        Math.ceil(minProfitSellPaise / 100) * 100,
      );

      const [saved] = await db
        .insert(customCatalogServices)
        .values({
          serviceId,
          platform,
          subCategory,
          name,
          tag,
          apiPer1kPaise,
          sellPer1kPaise,
          minRetailFloorPer1kPaise,
          minQty,
          maxQty,
          refillProtected,
          active: true,
        })
        .onConflictDoUpdate({
          target: customCatalogServices.serviceId,
          set: {
            platform,
            subCategory,
            name,
            tag,
            apiPer1kPaise,
            sellPer1kPaise,
            minRetailFloorPer1kPaise,
            minQty,
            maxQty,
            refillProtected,
            active: true,
            updatedAt: new Date(),
          },
        })
        .returning();

      const settings = await getOrInitSettings();
      const services = await buildCatalogWithOverrides(settings.globalMarkupPct, true);
      res.status(201).json({ customService: saved, services });
    } catch (error) {
      console.error('Import custom service failed:', error);
      res.status(500).json({ error: 'Failed to publish live service.' });
    }
  });

  // Tab 3: 1-Click Batch Import up to 250 verified live services (Smart 3-Tier Markup Engine)
  app.post('/api/admin/custom-services/batch', requireAuth, requireFounderAdmin, async (req, res) => {
    try {
      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
      if (rawItems.length === 0 || rawItems.length > 250) {
        res.status(400).json({ error: 'Select between 1 and 250 live services to batch import.' });
        return;
      }

      const settings = await getOrInitSettings();
      let importedCount = 0;
      let skippedCount = 0;

      for (const item of rawItems) {
        const serviceId = Math.floor(Number(item?.serviceId));
        const platform = String(item?.platform ?? '').trim().slice(0, 32);
        const name = String(item?.name ?? '').trim().slice(0, 80);
        const apiPer1kPaise = Math.max(1, Math.round(Number(item?.apiPer1kPaise)));
        if (!Number.isInteger(serviceId) || serviceId <= 0 || !platform || !name || !Number.isFinite(apiPer1kPaise)) {
          skippedCount += 1;
          continue;
        }

        const refillProtected = Boolean(item?.refillProtected);
        const tag =
          String(item?.tag ?? '').trim().slice(0, 48) ||
          (refillProtected ? '30D Refill · Fast' : 'Instant · Live');
        const subCategory = deriveServiceSubCategory(
          name,
          tag,
          typeof item?.subCategory === 'string' ? item.subCategory.trim() : null,
          platform,
        );
        const minProfitSellPaise = computeMinProfitFloorPaise(apiPer1kPaise);
        const autoRetailPaise = calculateImportedRetailPaise(apiPer1kPaise);
        const requestedSell = Number(item?.sellPer1kPaise);
        const sellPer1kPaise =
          Number.isFinite(requestedSell) && requestedSell >= minProfitSellPaise
            ? Math.round(requestedSell)
            : Math.max(minProfitSellPaise, autoRetailPaise);

        const minQty = Math.max(1, Math.floor(Number(item?.minQty ?? 100)));
        const maxQty = Math.max(minQty, Math.floor(Number(item?.maxQty ?? 100000)));
        const minRetailFloorPer1kPaise = Math.max(
          300,
          Math.ceil(minProfitSellPaise / 100) * 100,
        );

        await db
          .insert(customCatalogServices)
          .values({
            serviceId,
            platform,
            subCategory,
            name,
            tag,
            apiPer1kPaise,
            sellPer1kPaise,
            minRetailFloorPer1kPaise,
            minQty,
            maxQty,
            refillProtected,
            active: true,
          })
          .onConflictDoUpdate({
            target: customCatalogServices.serviceId,
            set: {
              platform,
              subCategory,
              name,
              tag,
              apiPer1kPaise,
              sellPer1kPaise,
              minRetailFloorPer1kPaise,
              minQty,
              maxQty,
              refillProtected,
              active: true,
              updatedAt: new Date(),
            },
          });
        importedCount += 1;
      }

      if (importedCount === 0) {
        res.status(400).json({ error: 'No valid services found in batch payload.' });
        return;
      }

      const services = await buildCatalogWithOverrides(settings.globalMarkupPct, true);
      res.status(201).json({ importedCount, skippedCount, services });
    } catch (error) {
      console.error('Batch import custom services failed:', error);
      res.status(500).json({ error: 'Failed to batch import live services.' });
    }
  });

  app.delete(
    '/api/admin/custom-services/:serviceId',
    requireAuth,
    requireFounderAdmin,
    async (req, res) => {
      try {
        const serviceId = Math.floor(Number(req.params['serviceId']));
        if (!Number.isInteger(serviceId) || serviceId <= 0) {
          res.status(400).json({ error: 'Invalid service ID.' });
          return;
        }
        await db
          .delete(customCatalogServices)
          .where(eq(customCatalogServices.serviceId, serviceId));
        const settings = await getOrInitSettings();
        const services = await buildCatalogWithOverrides(settings.globalMarkupPct, true);
        res.json({ deleted: true, services });
      } catch (error) {
        console.error('Delete custom service failed:', error);
        res.status(500).json({ error: 'Failed to remove imported service.' });
      }
    },
  );

  // Tab 2: Founder Deposit Promo Codes (Profit-safe <= 20% of minDepositPaise, max ₹500)
  app.post('/api/admin/promos', requireAuth, requireFounderAdmin, async (req, res) => {
    try {
      const validation = validatePromoCodeConfig({
        code: String(req.body?.code ?? ''),
        bonusInr: Number(req.body?.bonusInr),
        minDepositInr: Number(req.body?.minDepositInr),
        maxUses: Number(req.body?.maxUses ?? 50),
      });
      if (!validation.ok) {
        res.status(400).json({ error: validation.error });
        return;
      }

      let expiresAt: Date | null = null;
      if (typeof req.body?.expiresAt === 'string' && req.body.expiresAt.trim()) {
        const parsed = new Date(req.body.expiresAt.trim());
        if (!Number.isFinite(parsed.getTime())) {
          res.status(400).json({ error: 'Invalid expiration date.' });
          return;
        }
        expiresAt = parsed;
      }

      const [saved] = await db
        .insert(promoCodes)
        .values({
          code: validation.code,
          bonusPaise: validation.bonusPaise,
          minDepositPaise: validation.minDepositPaise,
          maxUses: validation.maxUses,
          usedCount: 0,
          active: true,
          expiresAt,
        })
        .onConflictDoUpdate({
          target: promoCodes.code,
          set: {
            bonusPaise: validation.bonusPaise,
            minDepositPaise: validation.minDepositPaise,
            maxUses: validation.maxUses,
            active: true,
            expiresAt,
          },
        })
        .returning();

      res.status(201).json({
        promo: {
          ...saved,
          expiresAt: saved.expiresAt ? saved.expiresAt.toISOString() : null,
          createdAt: saved.createdAt.toISOString(),
        },
      });
    } catch (error) {
      console.error('Create promo code failed:', error);
      res.status(500).json({ error: 'Failed to save deposit promo code.' });
    }
  });

  app.patch('/api/admin/promos/:code', requireAuth, requireFounderAdmin, async (req, res) => {
    try {
      const code = String(req.params['code'] ?? '')
        .trim()
        .toUpperCase();
      const active = Boolean(req.body?.active);
      const [updated] = await db
        .update(promoCodes)
        .set({ active })
        .where(eq(promoCodes.code, code))
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'Promo code not found.' });
        return;
      }
      res.json({
        promo: {
          ...updated,
          expiresAt: updated.expiresAt ? updated.expiresAt.toISOString() : null,
          createdAt: updated.createdAt.toISOString(),
        },
      });
    } catch (error) {
      console.error('Toggle promo code failed:', error);
      res.status(500).json({ error: 'Failed to update promo code.' });
    }
  });

  // Tab 4: Users — Grant Bonus, Broadcast ₹2 Gift, Suspend/Unsuspend, Refund Order, Export CSV
  app.post('/api/admin/users/:uid/grant', requireAuth, requireFounderAdmin, async (req, res) => {
    try {
      const targetUid = String(req.params['uid'] ?? '').trim();
      const amountInr = Number(req.body?.amountInr);
      const note = String(req.body?.note ?? 'Founder Bonus Credit').trim().slice(0, 120);
      if (!Number.isFinite(amountInr) || amountInr <= 0 || amountInr > 50000) {
        res.status(400).json({ error: 'Enter a valid bonus amount between ₹1 and ₹50,000.' });
        return;
      }
      const amountPaise = Math.round(amountInr * 100);
      await db.transaction(async (tx) => {
        await tx
          .update(users)
          .set({
            walletBalancePaise: sql`${users.walletBalancePaise} + ${amountPaise}`,
            updatedAt: new Date(),
          })
          .where(eq(users.uid, targetUid));
        await tx.insert(walletLedger).values({
          userUid: targetUid,
          type: 'admin_grant',
          amountPaise,
          title: note,
          referenceId: 'FOUNDER',
        });
      });
      res.json({ granted: true, amountPaise });
    } catch (error) {
      console.error('Grant bonus failed:', error);
      res.status(500).json({ error: 'Failed to grant wallet bonus.' });
    }
  });

  app.post('/api/admin/users/broadcast', requireAuth, requireFounderAdmin, async (req, res) => {
    try {
      const amountInr = Math.min(100, Math.max(1, Number(req.body?.amountInr ?? 2)));
      const amountPaise = Math.round(amountInr * 100);
      const count = await db.transaction(async (tx) => {
        const activeUsers = await tx
          .select({ uid: users.uid })
          .from(users)
          .where(eq(users.isSuspended, false));
        for (const u of activeUsers) {
          await tx
            .update(users)
            .set({
              walletBalancePaise: sql`${users.walletBalancePaise} + ${amountPaise}`,
              updatedAt: new Date(),
            })
            .where(eq(users.uid, u.uid));
          await tx.insert(walletLedger).values({
            userUid: u.uid,
            type: 'admin_grant',
            amountPaise,
            title: `Founder Gift Broadcast (+₹${amountInr})`,
            referenceId: 'BROADCAST',
          });
        }
        return activeUsers.length;
      });
      res.json({ broadcasted: true, recipients: count, amountPaise });
    } catch (error) {
      console.error('Broadcast gift failed:', error);
      res.status(500).json({ error: 'Failed to broadcast gift.' });
    }
  });

  app.post('/api/admin/users/:uid/suspend', requireAuth, requireFounderAdmin, async (req, res) => {
    try {
      const targetUid = String(req.params['uid'] ?? '').trim();
      const suspended = Boolean(req.body?.suspended);
      await db
        .update(users)
        .set({ isSuspended: suspended, updatedAt: new Date() })
        .where(eq(users.uid, targetUid));
      res.json({ updated: true, suspended });
    } catch (error) {
      console.error('Suspend user failed:', error);
      res.status(500).json({ error: 'Failed to update account status.' });
    }
  });

  // Shared idempotent Founder manual refund transaction (prevents double-refunds via row lock + ledger check)
  async function executeFounderManualRefund(
    orderId: number,
    settings: Awaited<ReturnType<typeof getOrInitSettings>>,
  ): Promise<{ order: typeof orders.$inferSelect; refundedPaise: number }> {
    return db.transaction(async (tx) => {
      const [order] = await tx
        .select()
        .from(orders)
        .where(eq(orders.id, orderId))
        .for('update')
        .limit(1);
      if (!order) throw new Error('NOT_FOUND');

      const existingRefunds = await tx
        .select({ amountPaise: walletLedger.amountPaise })
        .from(walletLedger)
        .where(
          and(
            eq(walletLedger.userUid, order.userUid),
            eq(walletLedger.type, 'auto_refund'),
            eq(walletLedger.referenceId, order.orderCode),
          ),
        );
      const ledgerRefundedPaise = existingRefunds.reduce(
        (acc, r) => acc + Math.max(0, r.amountPaise),
        0,
      );
      const alreadyRefundedPaise = Math.max(order.refundedPaise, ledgerRefundedPaise);
      if (order.status === 'Refunded' || alreadyRefundedPaise >= order.chargedPaise) {
        throw new Error('ALREADY_REFUNDED');
      }
      const remainingRefundPaise = Math.max(0, order.chargedPaise - alreadyRefundedPaise);
      if (remainingRefundPaise <= 0) throw new Error('ALREADY_REFUNDED');

      const now = new Date();
      const [updatedOrder] = await tx
        .update(orders)
        .set({
          status: 'Refunded',
          refundedPaise: order.chargedPaise,
          refundedAt: order.refundedAt ?? now,
          updatedAt: now,
        })
        .where(eq(orders.id, orderId))
        .returning();

      const [userRow] = await tx
        .select()
        .from(users)
        .where(eq(users.uid, order.userUid))
        .for('update')
        .limit(1);
      if (userRow) {
        const restoredSpend = Math.max(0, userRow.totalSpentPaise - remainingRefundPaise);
        const restoredVip = calculateVipTier(restoredSpend, settings.goldVipMaxCapPct);
        await tx
          .update(users)
          .set({
            walletBalancePaise: userRow.walletBalancePaise + remainingRefundPaise,
            totalSpentPaise: restoredSpend,
            vipTier: restoredVip.tier,
            updatedAt: now,
          })
          .where(eq(users.uid, order.userUid));
      }

      await tx.insert(walletLedger).values({
        userUid: order.userUid,
        type: 'auto_refund',
        amountPaise: remainingRefundPaise,
        title: `Founder Refund · Order #${order.orderCode}`,
        referenceId: order.orderCode,
      });

      return {
        order: updatedOrder ?? { ...order, status: 'Refunded', refundedPaise: order.chargedPaise },
        refundedPaise: remainingRefundPaise,
      };
    });
  }

  function toFounderOrderItem(
    orderRow: typeof orders.$inferSelect,
    userRow: typeof users.$inferSelect | undefined,
    avgTimeMap: Map<number, number>,
    nowMs = Date.now(),
  ): FounderOrderItem {
    const eta = computeOrderEta({
      status: orderRow.status,
      quantity: orderRow.quantity,
      deliveredCount: orderRow.deliveredCount,
      createdAt: orderRow.createdAt,
      averageTimeMinutes: avgTimeMap.get(orderRow.serviceId) ?? null,
    });
    const membership = userRow
      ? getEffectiveMembershipStatus(userRow.membershipTier, userRow.membershipExpiresAt, nowMs).tier
      : ('none' as MembershipTier);
    const financials = computeOrderNetFinancials(orderRow);
    const remainsCount =
      orderRow.status === 'Completed'
        ? 0
        : Math.max(0, orderRow.quantity - Math.max(0, orderRow.deliveredCount));

    return {
      id: orderRow.id,
      orderCode: orderRow.orderCode,
      userUid: orderRow.userUid,
      userEmail: userRow?.email ?? 'Unknown user',
      userName: userRow?.displayName ?? 'Creator',
      userMembershipTier: membership,
      serviceId: orderRow.serviceId,
      serviceName: orderRow.serviceName,
      platform: orderRow.platform as Platform,
      link: orderRow.link,
      quantity: orderRow.quantity,
      dripFeed: orderRow.dripFeed,
      runs: orderRow.runs,
      intervalMinutes: orderRow.intervalMinutes,
      basePricePaise: orderRow.basePricePaise,
      vipDiscountPct: orderRow.vipDiscountPct,
      chargedPaise: orderRow.chargedPaise,
      wholesaleCostPaise: orderRow.wholesaleCostPaise,
      netProfitPaise: financials.netProfitPaise,
      upstreamOrderId: orderRow.upstreamOrderId ?? null,
      status: orderRow.status,
      deliveredCount: orderRow.deliveredCount,
      remainsCount,
      startCount: orderRow.startCount ?? null,
      estimatedMinutesRemaining: eta.estimatedMinutesRemaining,
      estimatedCompletionLabel: eta.estimatedCompletionLabel,
      refillProtected: orderRow.refillProtected,
      refillRequested: orderRow.refillRequested,
      refillRequestedAt: orderRow.refillRequestedAt
        ? orderRow.refillRequestedAt.toISOString()
        : null,
      priorityTier:
        orderRow.priorityTier === 'ultra' || orderRow.priorityTier === 'premium'
          ? orderRow.priorityTier
          : 'standard',
      vaultRedeemedPaise: orderRow.vaultRedeemedPaise,
      vaultEarnedPaise: orderRow.vaultEarnedPaise,
      refundedPaise: orderRow.refundedPaise,
      refundedAt: orderRow.refundedAt ? orderRow.refundedAt.toISOString() : null,
      founderNote: orderRow.founderNote ?? null,
      lastRefillAt: orderRow.lastRefillAt ? orderRow.lastRefillAt.toISOString() : null,
      retryCount: orderRow.retryCount ?? 0,
      createdAt: orderRow.createdAt.toISOString(),
      updatedAt: orderRow.updatedAt.toISOString(),
    };
  }

  function toFounderUserSummary(
    u: typeof users.$inferSelect,
    userOrders: Array<typeof orders.$inferSelect>,
    approvedDepositsPaise: number,
    nowMs = Date.now(),
  ): FounderUserSummary {
    const spend30dPaise = computeRolling30dSpendPaise(userOrders, nowMs);
    const derived = deriveFounderUserSummaryFields({
      spend30dPaise,
      membershipTier: u.membershipTier,
      membershipExpiresAt: u.membershipExpiresAt,
      vaultBalancePaise: u.vaultBalancePaise,
      vaultExpiresAt: u.vaultExpiresAt,
      nowMs,
    });
    return {
      uid: u.uid,
      email: u.email,
      displayName: u.displayName,
      createdAt: u.createdAt.toISOString(),
      walletBalancePaise: u.walletBalancePaise,
      vaultBalancePaise: derived.vaultBalancePaise,
      vaultExpiresAt: derived.vaultExpiresAt,
      spend30dPaise,
      spendTier: derived.spendTier,
      spendDiscountPct: derived.spendDiscountPct,
      totalSpentPaise: u.totalSpentPaise,
      membershipTier: derived.membershipTier,
      membershipExpiresAt: derived.membershipExpiresAt,
      referralCode: u.referralCode,
      totalOrdersCount: userOrders.length,
      totalDepositsPaise: approvedDepositsPaise,
      isAdmin: u.isAdmin,
      isSuspended: u.isSuspended,
    };
  }

  // Founder Command Center: 1. Real-Time Business Overview KPIs
  app.get('/api/founder/overview', requireAuth, requireFounderAdmin, async (_req, res) => {
    try {
      const [apiBalance, allUsers, allOrders, pendingDeps] = await Promise.all([
        fetchWholesaleBalance(),
        db
          .select({
            uid: users.uid,
            walletBalancePaise: users.walletBalancePaise,
            membershipTier: users.membershipTier,
            membershipExpiresAt: users.membershipExpiresAt,
          })
          .from(users),
        db
          .select({
            serviceId: orders.serviceId,
            status: orders.status,
            chargedPaise: orders.chargedPaise,
            wholesaleCostPaise: orders.wholesaleCostPaise,
            refundedPaise: orders.refundedPaise,
            createdAt: orders.createdAt,
            updatedAt: orders.updatedAt,
          })
          .from(orders),
        db
          .select({ utr: upiDeposits.utr })
          .from(upiDeposits)
          .where(eq(upiDeposits.status, 'pending')),
      ]);

      const metrics = computeFounderOverviewMetrics({
        users: allUsers,
        orders: allOrders,
        pendingDepositsCount: pendingDeps.length,
      });
      const { countsByServiceId: canceled24hByServiceId } = computeBadServices24h(allOrders);

      res.json({
        ...metrics,
        apiBalanceInr: apiBalance.balanceInr,
        apiConfigured: apiBalance.configured,
        apiBalanceError: apiBalance.error,
        canceled24hByServiceId,
      });
    } catch (error) {
      console.error('Founder overview failed:', error);
      res.status(500).json({ error: 'Unable to load live Founder business overview.' });
    }
  });

  // Founder Command Center: 2. Searchable & Filterable Users Directory
  app.get('/api/founder/users', requireAuth, requireFounderAdmin, async (req, res) => {
    try {
      const search = String(req.query['search'] ?? '').trim();
      const rawFilter = String(req.query['filter'] ?? 'all').trim().toLowerCase();
      const filter: FounderUserFilter =
        rawFilter === 'ultra' || rawFilter === 'premium' || rawFilter === 'has_balance'
          ? rawFilter
          : 'all';

      const [allUsers, allOrders, approvedDeposits] = await Promise.all([
        db.select().from(users).orderBy(desc(users.createdAt)),
        db.select().from(orders),
        db
          .select({ userUid: upiDeposits.userUid, amountPaise: upiDeposits.amountPaise })
          .from(upiDeposits)
          .where(eq(upiDeposits.status, 'approved')),
      ]);

      const ordersByUid = new Map<string, Array<typeof orders.$inferSelect>>();
      for (const o of allOrders) {
        const list = ordersByUid.get(o.userUid);
        if (list) list.push(o);
        else ordersByUid.set(o.userUid, [o]);
      }

      const depositsByUid = new Map<string, number>();
      for (const d of approvedDeposits) {
        depositsByUid.set(d.userUid, (depositsByUid.get(d.userUid) ?? 0) + Math.max(0, d.amountPaise));
      }

      const nowMs = Date.now();
      const summaries = allUsers.map((u) =>
        toFounderUserSummary(u, ordersByUid.get(u.uid) ?? [], depositsByUid.get(u.uid) ?? 0, nowMs),
      );
      const filtered = filterFounderUsers(summaries, search, filter);

      res.json({
        users: filtered,
        totalCount: summaries.length,
        filteredCount: filtered.length,
      });
    } catch (error) {
      console.error('Founder users directory failed:', error);
      res.status(500).json({ error: 'Unable to load Founder users directory.' });
    }
  });

  // Founder Command Center: 3. Full User Detail Drawer Payload
  app.get('/api/founder/users/:userId', requireAuth, requireFounderAdmin, async (req, res) => {
    try {
      const userId = String(req.params['userId'] ?? '').trim();
      if (!userId) {
        res.status(400).json({ error: 'Missing user ID.' });
        return;
      }

      const [userRows, userOrders, userDeposits, userLedger] = await Promise.all([
        db.select().from(users).where(eq(users.uid, userId)).limit(1),
        db.select().from(orders).where(eq(orders.userUid, userId)).orderBy(desc(orders.createdAt)).limit(200),
        db.select().from(upiDeposits).where(eq(upiDeposits.userUid, userId)).orderBy(desc(upiDeposits.createdAt)).limit(100),
        db.select().from(walletLedger).where(eq(walletLedger.userUid, userId)).orderBy(desc(walletLedger.createdAt)).limit(150),
      ]);

      const userRow = userRows[0];
      if (!userRow) {
        res.status(404).json({ error: 'User account not found.' });
        return;
      }

      const nowMs = Date.now();
      const approvedDepositsPaise = userDeposits
        .filter((d) => d.status === 'approved')
        .reduce((acc, d) => acc + Math.max(0, d.amountPaise), 0);
      const avgTimeMap = getCachedAverageTimeSnapshot();
      const membershipTier = getEffectiveMembershipStatus(
        userRow.membershipTier,
        userRow.membershipExpiresAt,
        nowMs,
      ).tier;

      res.json({
        user: toFounderUserSummary(userRow, userOrders, approvedDepositsPaise, nowMs),
        orders: userOrders.map((o) => toFounderOrderItem(o, userRow, avgTimeMap, nowMs)),
        deposits: userDeposits.map((d) => ({
          ...d,
          userMembershipTier: membershipTier,
          createdAt: d.createdAt.toISOString(),
          reviewedAt: d.reviewedAt ? d.reviewedAt.toISOString() : null,
        })),
        ledger: userLedger.map((entry) => ({
          ...entry,
          createdAt: entry.createdAt.toISOString(),
        })),
      });
    } catch (error) {
      console.error('Founder user detail failed:', error);
      res.status(500).json({ error: 'Unable to load user details.' });
    }
  });

  // Founder Command Center: 4. Atomic Wallet Adjustment (Add or Deduct ₹ + Required Reason Note)
  app.post(
    '/api/founder/users/:userId/adjust-balance',
    requireAuth,
    requireFounderAdmin,
    async (req, res) => {
      try {
        const userId = String(req.params['userId'] ?? '').trim();
        const mode = req.body?.mode === 'deduct' ? 'deduct' : req.body?.mode === 'add' ? 'add' : null;
        const amountInr = Number(req.body?.amountInr);
        const reason = String(req.body?.reason ?? '').trim();

        if (!userId || !mode) {
          res.status(400).json({ error: 'Specify userId and mode ("add" or "deduct").' });
          return;
        }

        const result = await db.transaction(async (tx) => {
          const [userRow] = await tx
            .select()
            .from(users)
            .where(eq(users.uid, userId))
            .for('update')
            .limit(1);
          if (!userRow) throw new Error('NOT_FOUND');

          const calc = computeFounderWalletAdjustment({
            currentBalancePaise: userRow.walletBalancePaise,
            mode,
            amountInr,
            reason,
          });
          if (!calc.ok) {
            throw new Error(`VALIDATION:${calc.error}`);
          }

          const now = new Date();
          const [updatedUser] = await tx
            .update(users)
            .set({
              walletBalancePaise: calc.nextBalancePaise,
              updatedAt: now,
            })
            .where(eq(users.uid, userId))
            .returning();

          const ledgerTitle =
            mode === 'add'
              ? `${calc.cleanReason} (+₹${(calc.amountPaise / 100).toFixed(2)})`
              : `${calc.cleanReason} (-₹${(calc.amountPaise / 100).toFixed(2)})`;

          await tx.insert(walletLedger).values({
            userUid: userId,
            type: 'admin_grant',
            amountPaise: calc.deltaPaise,
            title: ledgerTitle.slice(0, 140),
            referenceId: mode === 'add' ? 'FOUNDER_ADD' : 'FOUNDER_DEDUCT',
          });

          return {
            walletBalancePaise: updatedUser?.walletBalancePaise ?? calc.nextBalancePaise,
            deltaPaise: calc.deltaPaise,
            reason: calc.cleanReason,
          };
        });

        res.json({ ok: true, ...result });
      } catch (error) {
        if (error instanceof Error && error.message === 'NOT_FOUND') {
          res.status(404).json({ error: 'User account not found.' });
          return;
        }
        if (error instanceof Error && error.message.startsWith('VALIDATION:')) {
          res.status(400).json({ error: error.message.slice('VALIDATION:'.length) });
          return;
        }
        console.error('Founder wallet adjust failed:', error);
        res.status(500).json({ error: 'Unable to update user wallet balance.' });
      }
    },
  );

  // Founder Command Center: 5. Quick Membership Manager (Grant / Switch / Extend / Revoke)
  app.post(
    '/api/founder/users/:userId/membership',
    requireAuth,
    requireFounderAdmin,
    async (req, res) => {
      try {
        const userId = String(req.params['userId'] ?? '').trim();
        const nextTier = String(req.body?.tier ?? '').trim().toLowerCase();
        const days = Number(req.body?.days ?? 30);
        const extendIfActive = Boolean(req.body?.extendIfActive);

        if (!userId) {
          res.status(400).json({ error: 'Missing user ID.' });
          return;
        }

        const result = await db.transaction(async (tx) => {
          const [userRow] = await tx
            .select()
            .from(users)
            .where(eq(users.uid, userId))
            .for('update')
            .limit(1);
          if (!userRow) throw new Error('NOT_FOUND');

          const calc = computeFounderMembershipUpdate({
            currentTier: userRow.membershipTier,
            currentExpiresAt: userRow.membershipExpiresAt,
            nextTier,
            days,
            extendIfActive,
          });
          if (!calc.ok) {
            throw new Error(`VALIDATION:${calc.error}`);
          }

          await tx
            .update(users)
            .set({
              membershipTier: calc.membershipTier,
              membershipExpiresAt: calc.membershipExpiresAt,
              updatedAt: new Date(),
            })
            .where(eq(users.uid, userId));

          return {
            membershipTier: calc.membershipTier,
            membershipExpiresAt: calc.membershipExpiresAt
              ? calc.membershipExpiresAt.toISOString()
              : null,
            message: calc.actionSummary,
          };
        });

        res.json({ ok: true, ...result });
      } catch (error) {
        if (error instanceof Error && error.message === 'NOT_FOUND') {
          res.status(404).json({ error: 'User account not found.' });
          return;
        }
        if (error instanceof Error && error.message.startsWith('VALIDATION:')) {
          res.status(400).json({ error: error.message.slice('VALIDATION:'.length) });
          return;
        }
        console.error('Founder membership update failed:', error);
        res.status(500).json({ error: 'Unable to update membership.' });
      }
    },
  );

  // Founder Command Center: 6. All-Users Live Orders Monitor
  app.get('/api/founder/orders', requireAuth, requireFounderAdmin, async (req, res) => {
    try {
      const search = String(req.query['search'] ?? '').trim();
      const rawStatus = String(req.query['status'] ?? 'all').trim().toLowerCase();
      const statusFilter: FounderOrderStatusFilter =
        rawStatus === 'active' ||
        rawStatus === 'completed' ||
        rawStatus === 'partial' ||
        rawStatus === 'refunded'
          ? rawStatus
          : 'all';

      const [allOrders, allUsers] = await Promise.all([
        db.select().from(orders).orderBy(desc(orders.createdAt)).limit(300),
        db.select().from(users),
      ]);

      const userMap = new Map(allUsers.map((u) => [u.uid, u]));
      const avgTimeMap = getCachedAverageTimeSnapshot();
      const nowMs = Date.now();
      const enriched = allOrders.map((o) => toFounderOrderItem(o, userMap.get(o.userUid), avgTimeMap, nowMs));
      const filtered = filterFounderOrders(enriched, search, statusFilter);

      res.json({
        orders: filtered,
        totalCount: enriched.length,
        activeCount: enriched.filter((o) => isActiveOrderStatus(o.status)).length,
      });
    } catch (error) {
      console.error('Founder orders monitor failed:', error);
      res.status(500).json({ error: 'Unable to load Founder orders monitor.' });
    }
  });

  // Founder Command Center: 7. Sync All Active Orders Across All Users
  app.post('/api/founder/orders/sync-all', requireAuth, requireFounderAdmin, async (_req, res) => {
    try {
      const settings = await getOrInitSettings();
      if (!isSmmConfigured()) {
        res.status(503).json({
          error: 'Live supplier API credentials are not configured yet.',
        });
        return;
      }

      const allOrders = await db.select().from(orders).orderBy(desc(orders.createdAt)).limit(400);
      const activeOrders = allOrders.filter(
        (o) => isActiveOrderStatus(o.status) && Boolean(o.upstreamOrderId),
      );

      let completedCount = 0;
      let refundedCount = 0;
      let partialCount = 0;
      let failedCount = 0;

      // Bounded concurrency (6 at a time) so supplier API stays fast and never throttles
      const CHUNK_SIZE = 6;
      for (let i = 0; i < activeOrders.length; i += CHUNK_SIZE) {
        const chunk = activeOrders.slice(i, i + CHUNK_SIZE);
        const settled = await Promise.allSettled(
          chunk.map((o) => syncSingleOrderStatus(o, settings)),
        );
        for (const item of settled) {
          if (item.status === 'rejected') {
            failedCount += 1;
            continue;
          }
          const st = item.value.order.status;
          if (st === 'Completed') completedCount += 1;
          else if (st === 'Refunded') refundedCount += 1;
          else if (st === 'Partial') partialCount += 1;
        }
      }

      const parts: string[] = [`Synced ${activeOrders.length} active order${activeOrders.length === 1 ? '' : 's'}`];
      if (completedCount > 0) parts.push(`${completedCount} completed`);
      if (refundedCount > 0) parts.push(`${refundedCount} canceled & refunded`);
      if (partialCount > 0) parts.push(`${partialCount} partial & refunded`);
      if (failedCount > 0) parts.push(`${failedCount} temporarily unreachable`);

      res.json({
        ok: true,
        syncedCount: activeOrders.length,
        completedCount,
        refundedCount,
        partialCount,
        failedCount,
        summary: parts.join(' · '),
      });
    } catch (error) {
      console.error('Founder sync-all orders failed:', error);
      res.status(500).json({ error: 'Unable to sync active orders right now.' });
    }
  });

  // Founder Command Center: 8. Real-Time Live Status Check on Single Order (+ Instant Auto-Refund)
  app.post(
    '/api/founder/orders/:orderId/check-status',
    requireAuth,
    requireFounderAdmin,
    async (req, res) => {
      try {
        const orderId = Number(req.params['orderId']);
        if (!Number.isInteger(orderId) || orderId <= 0) {
          res.status(400).json({ error: 'Invalid order ID.' });
          return;
        }
        const [orderRow] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
        if (!orderRow) {
          res.status(404).json({ error: 'Order not found.' });
          return;
        }

        const settings = await getOrInitSettings();
        const prevRefundedPaise = orderRow.refundedPaise;
        let syncedOrder = orderRow;
        let autoRefunded = false;

        if (orderRow.upstreamOrderId && isSmmConfigured()) {
          const synced = await syncSingleOrderStatus(orderRow, settings);
          syncedOrder = synced.order;
          autoRefunded = synced.autoRefunded;
        } else if (!orderRow.upstreamOrderId) {
          res.status(400).json({ error: 'This order does not have a live supplier order ID.' });
          return;
        } else {
          res.status(503).json({ error: 'Live supplier API credentials are not configured yet.' });
          return;
        }

        const [userRow] = await db
          .select()
          .from(users)
          .where(eq(users.uid, syncedOrder.userUid))
          .limit(1);
        const avgTimeMap = getCachedAverageTimeSnapshot();
        const enriched = toFounderOrderItem(syncedOrder, userRow, avgTimeMap);
        const newlyRefundedPaise = Math.max(0, syncedOrder.refundedPaise - prevRefundedPaise);

        const message = autoRefunded
          ? `Live status: ${syncedOrder.status} · Auto-refunded ₹${(newlyRefundedPaise / 100).toFixed(2)} to user wallet`
          : `Live status refreshed: ${syncedOrder.status} (${enriched.deliveredCount.toLocaleString('en-IN')}/${enriched.quantity.toLocaleString('en-IN')} delivered)`;

        res.json({
          ok: true,
          order: enriched,
          autoRefunded,
          refundedPaise: newlyRefundedPaise,
          message,
        });
      } catch (error) {
        console.error('Founder check-status failed:', error);
        res.status(502).json({
          error: 'Could not fetch live supplier status right now. Try again in a few seconds.',
        });
      }
    },
  );

  // Founder Command Center: 9. Idempotent 1-Tap Manual Founder Refund
  app.post(
    '/api/founder/orders/:orderId/refund',
    requireAuth,
    requireFounderAdmin,
    async (req, res) => {
      try {
        const orderId = Number(req.params['orderId']);
        if (!Number.isInteger(orderId) || orderId <= 0) {
          res.status(400).json({ error: 'Invalid order ID.' });
          return;
        }
        const settings = await getOrInitSettings();
        const result = await executeFounderManualRefund(orderId, settings);
        const [userRow] = await db
          .select()
          .from(users)
          .where(eq(users.uid, result.order.userUid))
          .limit(1);
        const avgTimeMap = getCachedAverageTimeSnapshot();

        res.json({
          ok: true,
          refunded: true,
          refundedPaise: result.refundedPaise,
          order: toFounderOrderItem(result.order, userRow, avgTimeMap),
        });
      } catch (error) {
        if (error instanceof Error && error.message === 'NOT_FOUND') {
          res.status(404).json({ error: 'Order not found.' });
          return;
        }
        if (error instanceof Error && error.message === 'ALREADY_REFUNDED') {
          res.status(409).json({ error: 'Order has already been fully refunded.' });
          return;
        }
        console.error('Founder manual refund failed:', error);
        res.status(500).json({ error: 'Failed to refund order.' });
      }
    },
  );

  // Founder Order Recovery: 10. Smart 1-Tap Re-Order / Switch Service (Zero Double-Charge & Zero Double-Freebie Guard)
  app.post(
    '/api/founder/orders/:orderId/reorder',
    requireAuth,
    requireFounderAdmin,
    async (req, res) => {
      try {
        const orderId = Number(req.params['orderId']);
        if (!Number.isInteger(orderId) || orderId <= 0) {
          res.status(400).json({ error: 'Invalid order ID.' });
          return;
        }
        if (!isSmmConfigured()) {
          res.status(503).json({
            error: 'Live fulfillment API is not configured yet. Set SMM_API_URL and SMM_API_KEY in Secrets.',
          });
          return;
        }

        const [orderRow] = await db
          .select()
          .from(orders)
          .where(eq(orders.id, orderId))
          .limit(1);
        if (!orderRow) {
          res.status(404).json({ error: 'Order not found.' });
          return;
        }

        const settings = await getOrInitSettings();
        const activeCatalog = await buildCatalogWithOverrides(settings.globalMarkupPct, false);

        const requestedServiceId =
          req.body?.serviceId !== undefined && req.body?.serviceId !== null && req.body?.serviceId !== ''
            ? Number(req.body.serviceId)
            : orderRow.serviceId;
        if (!Number.isInteger(requestedServiceId) || requestedServiceId <= 0) {
          res.status(400).json({ error: 'Invalid target service ID.' });
          return;
        }

        const catalogMatch = activeCatalog.find((s) => s.id === requestedServiceId);
        const fallbackOriginal =
          requestedServiceId === orderRow.serviceId
            ? (await buildCatalogWithOverrides(settings.globalMarkupPct, true)).find(
                (s) => s.id === requestedServiceId,
              )
            : undefined;
        const targetService = catalogMatch ?? fallbackOriginal;

        if (!targetService) {
          res.status(400).json({ error: 'Selected service is not active in the verified catalog.' });
          return;
        }
        if (targetService.platform !== orderRow.platform) {
          res.status(400).json({
            error: `Platform mismatch: can only switch to another verified ${orderRow.platform} service.`,
          });
          return;
        }
        if (orderRow.quantity < targetService.minQty || orderRow.quantity > targetService.maxQty) {
          res.status(400).json({
            error: `Order quantity (${orderRow.quantity.toLocaleString('en-IN')}) is outside ${targetService.name}'s limits (${targetService.minQty.toLocaleString('en-IN')} – ${targetService.maxQty.toLocaleString('en-IN')}).`,
          });
          return;
        }

        const rawTargetLink =
          typeof req.body?.targetLink === 'string' && req.body.targetLink.trim() !== ''
            ? req.body.targetLink.trim()
            : orderRow.link;
        const linkValidation = validateOrderLinkForPlatform({
          rawLink: rawTargetLink,
          platform: targetService.platform,
          subCategory: targetService.subCategory,
          serviceName: targetService.name,
        });
        if (!linkValidation.ok) {
          res.status(400).json({ error: linkValidation.error });
          return;
        }
        const normalizedLink = linkValidation.normalizedLink;

        const nextFounderNote =
          req.body?.founderNote !== undefined ? sanitizeFounderNote(req.body.founderNote) : undefined;
        const rawBillingMode =
          typeof req.body?.billingMode === 'string' ? req.body.billingMode.trim() : undefined;

        // Atomic billing guard & optional re-debit before upstream submission
        const billingStep = await db.transaction(async (tx) => {
          const [lockedOrder] = await tx
            .select()
            .from(orders)
            .where(eq(orders.id, orderId))
            .for('update')
            .limit(1);
          if (!lockedOrder) {
            return { ok: false as const, status: 404, error: 'Order not found.' };
          }
          const [lockedUser] = await tx
            .select()
            .from(users)
            .where(eq(users.uid, lockedOrder.userUid))
            .for('update')
            .limit(1);
          if (!lockedUser) {
            return { ok: false as const, status: 404, error: 'User account not found.' };
          }

          const evalRes = evaluateFounderReorderBilling({
            orderStatus: lockedOrder.status,
            chargedPaise: lockedOrder.chargedPaise,
            refundedPaise: lockedOrder.refundedPaise,
            userWalletBalancePaise: lockedUser.walletBalancePaise,
            billingMode: rawBillingMode,
          });
          if (!evalRes.ok) {
            return { ok: false as const, status: 400, error: evalRes.error };
          }

          const prevRefundedPaise = lockedOrder.refundedPaise;
          const prevRefundedAt = lockedOrder.refundedAt;

          if (evalRes.deductPaise > 0) {
            const now = new Date();
            const nextWallet = lockedUser.walletBalancePaise - evalRes.deductPaise;
            const nextTotalSpent = lockedUser.totalSpentPaise + evalRes.deductPaise;
            const nextVip = calculateVipTier(nextTotalSpent, settings.goldVipMaxCapPct);

            await tx
              .update(users)
              .set({
                walletBalancePaise: nextWallet,
                totalSpentPaise: nextTotalSpent,
                vipTier: nextVip.tier,
                updatedAt: now,
              })
              .where(eq(users.uid, lockedUser.uid));

            await tx.insert(walletLedger).values({
              userUid: lockedUser.uid,
              type: 'order_debit',
              amountPaise: -evalRes.deductPaise,
              title: `Re-Order Billing · Order #${lockedOrder.orderCode}`,
              referenceId: lockedOrder.orderCode,
            });
          }

          return {
            ok: true as const,
            lockedOrder,
            resolvedMode: evalRes.resolvedMode,
            deductPaise: evalRes.deductPaise,
            resetRefundFields: evalRes.resetRefundFields,
            prevRefundedPaise,
            prevRefundedAt,
          };
        });

        if (!billingStep.ok) {
          res.status(billingStep.status).json({ error: billingStep.error });
          return;
        }

        // Submit live re-order using dual link + url payload
        let placed: { upstreamOrderId: string };
        try {
          placed = await placeWholesaleOrder({
            serviceId: targetService.id,
            link: normalizedLink,
            quantity: billingStep.lockedOrder.quantity,
            dripFeed: billingStep.lockedOrder.dripFeed,
            runs: billingStep.lockedOrder.runs,
            intervalMinutes: billingStep.lockedOrder.intervalMinutes,
          });
        } catch (upstreamErr) {
          // Immediately rollback any wallet deduction if upstream rejected the retry
          if (billingStep.deductPaise > 0) {
            await db.transaction(async (tx) => {
              const [u] = await tx
                .select()
                .from(users)
                .where(eq(users.uid, billingStep.lockedOrder.userUid))
                .for('update')
                .limit(1);
              if (u) {
                const restoredSpent = Math.max(0, u.totalSpentPaise - billingStep.deductPaise);
                const restoredVip = calculateVipTier(restoredSpent, settings.goldVipMaxCapPct);
                await tx
                  .update(users)
                  .set({
                    walletBalancePaise: u.walletBalancePaise + billingStep.deductPaise,
                    totalSpentPaise: restoredSpent,
                    vipTier: restoredVip.tier,
                    updatedAt: new Date(),
                  })
                  .where(eq(users.uid, u.uid));
                await tx.insert(walletLedger).values({
                  userUid: u.uid,
                  type: 'auto_refund',
                  amountPaise: billingStep.deductPaise,
                  title: `Re-Order Failed Rollback · Order #${billingStep.lockedOrder.orderCode}`,
                  referenceId: billingStep.lockedOrder.orderCode,
                });
              }
            });
          }
          const detail =
            upstreamErr instanceof FulfillmentRejectedError
              ? upstreamErr.upstreamDetail || upstreamErr.userMessage
              : getUpstreamDetail(upstreamErr) || 'Fulfillment server rejected the retry.';
          res.status(502).json({
            error: `Re-order could not be accepted by fulfillment server (${detail}).${billingStep.deductPaise > 0 ? ' Wallet charge was rolled back automatically.' : ''}`,
          });
          return;
        }

        const nextWholesaleCostPaise = Math.max(
          1,
          Math.ceil((targetService.apiPer1kPaise * billingStep.lockedOrder.quantity) / 1000),
        );
        const now = new Date();
        const [updatedOrder] = await db
          .update(orders)
          .set({
            serviceId: targetService.id,
            serviceName: targetService.name,
            link: normalizedLink,
            wholesaleCostPaise: nextWholesaleCostPaise,
            refillProtected: targetService.refillProtected,
            upstreamOrderId: placed.upstreamOrderId,
            status: 'Pending',
            deliveredCount: 0,
            startCount: null,
            retryCount: (billingStep.lockedOrder.retryCount ?? 0) + 1,
            refundedPaise: billingStep.resetRefundFields ? 0 : billingStep.lockedOrder.refundedPaise,
            refundedAt: billingStep.resetRefundFields ? null : billingStep.lockedOrder.refundedAt,
            founderNote:
              nextFounderNote !== undefined ? nextFounderNote : billingStep.lockedOrder.founderNote,
            updatedAt: now,
          })
          .where(eq(orders.id, orderId))
          .returning();

        const [userRow] = await db
          .select()
          .from(users)
          .where(eq(users.uid, billingStep.lockedOrder.userUid))
          .limit(1);
        const avgTimeMap = getCachedAverageTimeSnapshot();
        const enriched = toFounderOrderItem(updatedOrder ?? billingStep.lockedOrder, userRow, avgTimeMap);

        const switchedLabel =
          targetService.id !== billingStep.lockedOrder.serviceId
            ? ` switched to #${targetService.id} (${targetService.name})`
            : '';
        const billingLabel =
          billingStep.deductPaise > 0
            ? ` · Deducted ₹${(billingStep.deductPaise / 100).toFixed(2)} from wallet`
            : billingStep.resolvedMode === 'complimentary'
              ? ' · Complimentary ₹0 retry'
              : ' · Original payment reused (₹0 extra)';

        res.json({
          ok: true,
          order: enriched,
          billingModeUsed: billingStep.resolvedMode,
          deductedPaise: billingStep.deductPaise,
          message: `Re-ordered #${enriched.orderCode}${switchedLabel} (Live ID #${placed.upstreamOrderId})${billingLabel}`,
        });
      } catch (error) {
        console.error('Founder reorder failed:', error);
        res.status(500).json({ error: 'Unable to re-order right now.' });
      }
    },
  );

  // Founder Order Recovery: 11. Cancel / Mark Not Completed with Safe Refund Toggle + Founder Note
  app.post(
    '/api/founder/orders/:orderId/cancel',
    requireAuth,
    requireFounderAdmin,
    async (req, res) => {
      try {
        const orderId = Number(req.params['orderId']);
        if (!Number.isInteger(orderId) || orderId <= 0) {
          res.status(400).json({ error: 'Invalid order ID.' });
          return;
        }

        const refundToWallet = req.body?.refundToWallet !== false;
        const cleanNote =
          req.body?.founderNote !== undefined ? sanitizeFounderNote(req.body.founderNote) : undefined;

        const [existingOrder] = await db
          .select()
          .from(orders)
          .where(eq(orders.id, orderId))
          .limit(1);
        if (!existingOrder) {
          res.status(404).json({ error: 'Order not found.' });
          return;
        }
        if (existingOrder.status === 'Completed') {
          res.status(409).json({
            error: 'Completed orders cannot be canceled. Use Manual Refund if you need to issue a refund.',
          });
          return;
        }

        // Best-effort upstream cancellation (never throws)
        const upstreamCancel = existingOrder.upstreamOrderId
          ? await cancelWholesaleOrder(existingOrder.upstreamOrderId)
          : { ok: false, attempted: false, detail: 'No upstream order ID on record.' };

        const settings = await getOrInitSettings();

        const txResult = await db.transaction(async (tx) => {
          const [lockedOrder] = await tx
            .select()
            .from(orders)
            .where(eq(orders.id, orderId))
            .for('update')
            .limit(1);
          if (!lockedOrder) {
            throw new Error('NOT_FOUND');
          }

          const existingRefunds = await tx
            .select({ amountPaise: walletLedger.amountPaise })
            .from(walletLedger)
            .where(
              and(
                eq(walletLedger.userUid, lockedOrder.userUid),
                eq(walletLedger.type, 'auto_refund'),
                eq(walletLedger.referenceId, lockedOrder.orderCode),
              ),
            );
          const ledgerRefundedSum = existingRefunds.reduce(
            (sum, row) => sum + Math.max(0, row.amountPaise),
            0,
          );
          const alreadyRefundedPaise = Math.max(lockedOrder.refundedPaise, ledgerRefundedSum);

          const plan = computeFounderCancelPlan({
            orderCode: lockedOrder.orderCode,
            chargedPaise: lockedOrder.chargedPaise,
            alreadyRefundedPaise,
            refundToWallet,
          });

          const now = new Date();
          const [updatedOrder] = await tx
            .update(orders)
            .set({
              status: plan.nextStatus,
              refundedPaise: plan.totalRefundedPaise,
              refundedAt: plan.refundPaise > 0 ? now : lockedOrder.refundedAt,
              founderNote: cleanNote !== undefined ? cleanNote : lockedOrder.founderNote,
              updatedAt: now,
            })
            .where(eq(orders.id, lockedOrder.id))
            .returning();

          if (plan.refundPaise > 0) {
            const [lockedUser] = await tx
              .select()
              .from(users)
              .where(eq(users.uid, lockedOrder.userUid))
              .for('update')
              .limit(1);
            if (lockedUser) {
              const restoredSpend = Math.max(0, lockedUser.totalSpentPaise - plan.refundPaise);
              const restoredVip = calculateVipTier(restoredSpend, settings.goldVipMaxCapPct);
              await tx
                .update(users)
                .set({
                  walletBalancePaise: lockedUser.walletBalancePaise + plan.refundPaise,
                  totalSpentPaise: restoredSpend,
                  vipTier: restoredVip.tier,
                  updatedAt: now,
                })
                .where(eq(users.uid, lockedUser.uid));
            }

            await tx.insert(walletLedger).values({
              userUid: lockedOrder.userUid,
              type: 'auto_refund',
              amountPaise: plan.refundPaise,
              title: plan.ledgerTitle,
              referenceId: lockedOrder.orderCode,
            });
          }

          return {
            order: updatedOrder ?? lockedOrder,
            refundedPaise: plan.refundPaise,
            nextStatus: plan.nextStatus,
          };
        });

        const [userRow] = await db
          .select()
          .from(users)
          .where(eq(users.uid, txResult.order.userUid))
          .limit(1);
        const avgTimeMap = getCachedAverageTimeSnapshot();
        const enriched = toFounderOrderItem(txResult.order, userRow, avgTimeMap);

        const message =
          txResult.refundedPaise > 0
            ? `Order #${enriched.orderCode} canceled & refunded ₹${(txResult.refundedPaise / 100).toFixed(2)} to user wallet.`
            : refundToWallet
              ? `Order #${enriched.orderCode} marked Refunded (full refund was already credited).`
              : `Order #${enriched.orderCode} marked Canceled (Not Completed) with no wallet refund.`;

        res.json({
          ok: true,
          order: enriched,
          refundedPaise: txResult.refundedPaise,
          upstreamCancelAttempted: upstreamCancel.attempted,
          upstreamCancelDetail: upstreamCancel.detail,
          message,
        });
      } catch (error) {
        if (error instanceof Error && error.message === 'NOT_FOUND') {
          res.status(404).json({ error: 'Order not found.' });
          return;
        }
        console.error('Founder cancel order failed:', error);
        res.status(500).json({ error: 'Unable to cancel order right now.' });
      }
    },
  );

  // Founder Order Recovery: 12. 1-Tap Founder Refill Trigger
  app.post(
    '/api/founder/orders/:orderId/refill',
    requireAuth,
    requireFounderAdmin,
    async (req, res) => {
      try {
        const orderId = Number(req.params['orderId']);
        if (!Number.isInteger(orderId) || orderId <= 0) {
          res.status(400).json({ error: 'Invalid order ID.' });
          return;
        }
        if (!isSmmConfigured()) {
          res.status(503).json({
            error: 'Live fulfillment API is not configured yet.',
          });
          return;
        }

        const [orderRow] = await db
          .select()
          .from(orders)
          .where(eq(orders.id, orderId))
          .limit(1);
        if (!orderRow) {
          res.status(404).json({ error: 'Order not found.' });
          return;
        }
        if (orderRow.status !== 'Completed') {
          res.status(400).json({ error: 'Refill can only be triggered on Completed orders.' });
          return;
        }
        if (!orderRow.refillProtected) {
          res.status(400).json({ error: 'This service does not include Refill protection.' });
          return;
        }
        if (!orderRow.upstreamOrderId) {
          res.status(400).json({ error: 'Order has no live upstream ID for refill.' });
          return;
        }

        const refillRes = await requestWholesaleRefill(orderRow.upstreamOrderId);
        const now = new Date();
        const [updatedOrder] = await db
          .update(orders)
          .set({
            lastRefillAt: now,
            refillRequested: true,
            refillRequestedAt: now,
            updatedAt: now,
          })
          .where(eq(orders.id, orderId))
          .returning();

        const [userRow] = await db
          .select()
          .from(users)
          .where(eq(users.uid, orderRow.userUid))
          .limit(1);
        const avgTimeMap = getCachedAverageTimeSnapshot();
        const enriched = toFounderOrderItem(updatedOrder ?? orderRow, userRow, avgTimeMap);

        const message = refillRes.message
          ? `Refill triggered (#${refillRes.refillId}): ${refillRes.message}`
          : `Refill triggered successfully (Refill ID: ${refillRes.refillId})`;

        res.json({
          ok: true,
          order: enriched,
          refillId: refillRes.refillId,
          message,
        });
      } catch (error) {
        if (error instanceof FulfillmentRejectedError) {
          res.status(502).json({
            error: error.upstreamDetail
              ? `Refill rejected (${error.upstreamDetail})`
              : error.userMessage,
          });
          return;
        }
        console.error('Founder refill failed:', error);
        res.status(502).json({
          error: 'Could not reach fulfillment server for refill. Try again shortly.',
        });
      }
    },
  );

  app.post('/api/admin/orders/:id/refund', requireAuth, requireFounderAdmin, async (req, res) => {
    try {
      const orderId = Number(req.params['id']);
      if (!Number.isInteger(orderId) || orderId <= 0) {
        res.status(400).json({ error: 'Invalid order ID.' });
        return;
      }
      const settings = await getOrInitSettings();
      const result = await executeFounderManualRefund(orderId, settings);
      res.json({ refunded: true, refundedPaise: result.refundedPaise });
    } catch (error) {
      if (error instanceof Error && error.message === 'NOT_FOUND') {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      if (error instanceof Error && error.message === 'ALREADY_REFUNDED') {
        res.status(409).json({ error: 'Order already refunded.' });
        return;
      }
      console.error('Admin refund failed:', error);
      res.status(500).json({ error: 'Failed to refund order.' });
    }
  });

  app.get('/api/admin/users/export.csv', requireAuth, requireFounderAdmin, async (_req, res) => {
    try {
      const rows = await db.select().from(users).orderBy(desc(users.createdAt));
      const header = 'uid,email,displayName,walletInr,totalSpentInr,vipTier,referralCode,isSuspended,createdAt';
      const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;
      const lines = rows.map((u) =>
        [
          escapeCsv(u.uid),
          escapeCsv(u.email),
          escapeCsv(u.displayName),
          (u.walletBalancePaise / 100).toFixed(2),
          (u.totalSpentPaise / 100).toFixed(2),
          escapeCsv(u.vipTier),
          escapeCsv(u.referralCode),
          String(u.isSuspended),
          u.createdAt.toISOString(),
        ].join(','),
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="god-panel-users.csv"');
      res.send([header, ...lines].join('\n'));
    } catch (error) {
      console.error('Export CSV failed:', error);
      res.status(500).json({ error: 'Failed to export users CSV.' });
    }
  });

  // Tab 5: Global App Settings + Founder PIN Updater
  app.put('/api/admin/settings', requireAuth, requireFounderAdmin, async (req, res) => {
    try {
      const current = await getOrInitSettings();
      const announcementText =
        typeof req.body?.announcementText === 'string'
          ? req.body.announcementText.trim().slice(0, 200)
          : current.announcementText;
      const announcementEnabled =
        typeof req.body?.announcementEnabled === 'boolean'
          ? req.body.announcementEnabled
          : current.announcementEnabled;
      const minUpiInr =
        typeof req.body?.minUpiDepositInr === 'number'
          ? Math.max(10, Math.min(10000, Math.round(req.body.minUpiDepositInr)))
          : current.minUpiDepositPaise / 100;
      const receivingUpiId =
        typeof req.body?.receivingUpiId === 'string' && req.body.receivingUpiId.includes('@')
          ? req.body.receivingUpiId.trim().slice(0, 80)
          : current.receivingUpiId;
      const whatsappSupport =
        typeof req.body?.whatsappSupport === 'string' && req.body.whatsappSupport.trim().length >= 8
          ? req.body.whatsappSupport.trim().slice(0, 32)
          : current.whatsappSupport;
      const goldVipMaxCapPct =
        typeof req.body?.goldVipMaxCapPct === 'number'
          ? Math.min(MAX_VIP_DISCOUNT_HARD_CAP, Math.max(0, Math.round(req.body.goldVipMaxCapPct)))
          : current.goldVipMaxCapPct;
      const referralPct =
        typeof req.body?.referralPct === 'number'
          ? Math.min(5, Math.max(0, Math.round(req.body.referralPct)))
          : current.referralPct;
      const maintenanceMode =
        typeof req.body?.maintenanceMode === 'boolean'
          ? req.body.maintenanceMode
          : current.maintenanceMode;
      const welcomeBonusEnabled =
        typeof req.body?.welcomeBonusEnabled === 'boolean'
          ? req.body.welcomeBonusEnabled
          : current.welcomeBonusEnabled;
      const welcomeBonusMinDepositInr =
        typeof req.body?.welcomeBonusMinDepositInr === 'number' &&
        Number.isFinite(req.body.welcomeBonusMinDepositInr)
          ? Math.max(29, Math.min(10000, Math.round(req.body.welcomeBonusMinDepositInr)))
          : Math.round(current.welcomeBonusMinDepositPaise / 100);
      const welcomeBonusMinDepositPaise = Math.round(welcomeBonusMinDepositInr * 100);
      const requestedWelcomeBonusInr =
        typeof req.body?.welcomeBonusInr === 'number' &&
        Number.isFinite(req.body.welcomeBonusInr)
          ? Math.max(0, Math.min(250, Math.round(req.body.welcomeBonusInr)))
          : Math.round(current.welcomeBonusPaise / 100);
      const maxSafeWelcomePaise = Math.floor(welcomeBonusMinDepositPaise * 0.25);
      const welcomeBonusPaise = Math.min(
        maxSafeWelcomePaise,
        Math.round(requestedWelcomeBonusInr * 100),
      );

      let founderPinHash = current.founderPinHash;
      if (typeof req.body?.newFounderPin === 'string' && req.body.newFounderPin.trim() !== '') {
        const cleanPin = req.body.newFounderPin.trim();
        if (!isValidFounderPassphrase(cleanPin)) {
          res.status(400).json({ error: 'Founder Admin Password must be 4 to 32 characters.' });
          return;
        }
        founderPinHash = hashPin(cleanPin);
      }

      const [updated] = await db
        .update(appSettings)
        .set({
          announcementText,
          announcementEnabled,
          minUpiDepositPaise: Math.round(minUpiInr * 100),
          receivingUpiId,
          whatsappSupport,
          goldVipMaxCapPct,
          referralPct,
          maintenanceMode,
          welcomeBonusEnabled,
          welcomeBonusPaise,
          welcomeBonusMinDepositPaise,
          founderPinHash,
          updatedAt: new Date(),
        })
        .where(eq(appSettings.id, 'global'))
        .returning();

      res.json({ settings: toPublicSettings(updated) });
    } catch (error) {
      console.error('Settings update failed:', error);
      res.status(500).json({ error: 'Failed to save settings.' });
    }
  });

  // Mount Vite middleware in development or static dist in production
  const isProd = process.env['NODE_ENV'] === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        setHeaders(res, filePath) {
          const rel = `/${path.relative(distPath, filePath).replace(/\\/g, '/')}`;
          const cacheControl = getStaticAssetCacheControl(rel);
          if (cacheControl) {
            res.setHeader('Cache-Control', cacheControl);
          }
        },
      }),
    );
    app.get('/{*splat}', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env['PORT'] ?? 3000);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GOD PANEL server running on http://0.0.0.0:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start GOD PANEL server:', err);
  process.exit(1);
});
