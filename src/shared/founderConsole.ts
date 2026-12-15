import {
  calculateSpendLadder,
  getEffectiveMembershipStatus,
  getEffectiveVaultStatus,
  isActiveOrderStatus,
  type MembershipTier,
  type SpendLadderTier,
} from './catalog';

export type FounderUserFilter = 'all' | 'ultra' | 'premium' | 'has_balance';
export type FounderOrderStatusFilter = 'all' | 'active' | 'completed' | 'partial' | 'refunded';

export interface FounderOverviewInputUser {
  uid: string;
  walletBalancePaise: number;
  membershipTier: string;
  membershipExpiresAt: Date | string | null;
}

export interface FounderOverviewInputOrder {
  status: string;
  chargedPaise: number;
  wholesaleCostPaise: number;
  refundedPaise: number;
  createdAt: Date | string;
}

export interface FounderOverviewMetrics {
  totalUsers: number;
  premiumMembersCount: number;
  ultraMembersCount: number;
  activePaidMembersCount: number;
  totalUserWalletPaise: number;
  todayRevenuePaise: number;
  todayProfitPaise: number;
  totalRevenuePaise: number;
  totalProfitPaise: number;
  pendingDepositsCount: number;
  activeOrdersCount: number;
}

/**
 * Computes net revenue and net profit for a single order row.
 * Fully refunded orders contribute ₹0 revenue and ₹0 profit.
 * Partial orders contribute their unrefunded charged share minus pro-rata wholesale cost.
 */
export function computeOrderNetFinancials(order: {
  status: string;
  chargedPaise: number;
  wholesaleCostPaise: number;
  refundedPaise: number;
}): { netRevenuePaise: number; effectiveWholesalePaise: number; netProfitPaise: number } {
  const statusLower = String(order.status ?? '').trim().toLowerCase();
  const charged = Math.max(0, Math.floor(Number(order.chargedPaise) || 0));
  const wholesale = Math.max(0, Math.floor(Number(order.wholesaleCostPaise) || 0));
  const refunded = Math.min(charged, Math.max(0, Math.floor(Number(order.refundedPaise) || 0)));

  if (statusLower === 'refunded' || statusLower === 'canceled' || statusLower === 'cancelled' || statusLower === 'failed') {
    return { netRevenuePaise: 0, effectiveWholesalePaise: 0, netProfitPaise: 0 };
  }

  const netRevenuePaise = Math.max(0, charged - refunded);
  if (charged === 0 || netRevenuePaise === 0) {
    return { netRevenuePaise: 0, effectiveWholesalePaise: 0, netProfitPaise: 0 };
  }

  const retainedRatio = netRevenuePaise / charged;
  const effectiveWholesalePaise = Math.round(wholesale * retainedRatio);
  const netProfitPaise = netRevenuePaise - effectiveWholesalePaise;

  return { netRevenuePaise, effectiveWholesalePaise, netProfitPaise };
}

export function computeFounderOverviewMetrics(params: {
  users: FounderOverviewInputUser[];
  orders: FounderOverviewInputOrder[];
  pendingDepositsCount: number;
  nowMs?: number;
  startOfTodayMs?: number;
}): FounderOverviewMetrics {
  const nowMs = params.nowMs ?? Date.now();
  const startOfTodayMs =
    params.startOfTodayMs ??
    (() => {
      const d = new Date(nowMs);
      d.setHours(0, 0, 0, 0);
      return d.getTime();
    })();

  let premiumMembersCount = 0;
  let ultraMembersCount = 0;
  let totalUserWalletPaise = 0;

  for (const u of params.users) {
    totalUserWalletPaise += Math.max(0, Math.floor(Number(u.walletBalancePaise) || 0));
    const membership = getEffectiveMembershipStatus(u.membershipTier, u.membershipExpiresAt, nowMs);
    if (membership.tier === 'premium') premiumMembersCount += 1;
    else if (membership.tier === 'ultra') ultraMembersCount += 1;
  }

  let todayRevenuePaise = 0;
  let todayProfitPaise = 0;
  let totalRevenuePaise = 0;
  let totalProfitPaise = 0;
  let activeOrdersCount = 0;

  for (const o of params.orders) {
    if (isActiveOrderStatus(o.status)) {
      activeOrdersCount += 1;
    }
    const { netRevenuePaise, netProfitPaise } = computeOrderNetFinancials(o);
    totalRevenuePaise += netRevenuePaise;
    totalProfitPaise += netProfitPaise;

    const createdMs = new Date(o.createdAt).getTime();
    if (Number.isFinite(createdMs) && createdMs >= startOfTodayMs) {
      todayRevenuePaise += netRevenuePaise;
      todayProfitPaise += netProfitPaise;
    }
  }

  return {
    totalUsers: params.users.length,
    premiumMembersCount,
    ultraMembersCount,
    activePaidMembersCount: premiumMembersCount + ultraMembersCount,
    totalUserWalletPaise,
    todayRevenuePaise,
    todayProfitPaise,
    totalRevenuePaise,
    totalProfitPaise,
    pendingDepositsCount: Math.max(0, Math.floor(params.pendingDepositsCount)),
    activeOrdersCount,
  };
}

export interface FounderDirectoryUserFilterable {
  displayName: string;
  email: string;
  referralCode?: string;
  walletBalancePaise: number;
  membershipTier: MembershipTier;
}

export function filterFounderUsers<T extends FounderDirectoryUserFilterable>(
  list: T[],
  search: string,
  filter: FounderUserFilter,
): T[] {
  const q = search.trim().toLowerCase();
  return list.filter((u) => {
    if (filter === 'ultra' && u.membershipTier !== 'ultra') return false;
    if (filter === 'premium' && u.membershipTier !== 'premium') return false;
    if (filter === 'has_balance' && u.walletBalancePaise <= 0) return false;
    if (!q) return true;
    return (
      u.displayName.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.referralCode ?? '').toLowerCase().includes(q)
    );
  });
}

export interface FounderMonitorOrderFilterable {
  orderCode: string;
  userEmail: string;
  userName?: string;
  serviceName: string;
  link: string;
  status: string;
  upstreamOrderId?: string | null;
}

export function matchesFounderOrderStatusFilter(
  status: string,
  filter: FounderOrderStatusFilter,
): boolean {
  if (filter === 'all') return true;
  const s = String(status ?? '').trim().toLowerCase();
  if (filter === 'active') return isActiveOrderStatus(status);
  if (filter === 'completed') return s === 'completed';
  if (filter === 'partial') return s === 'partial';
  if (filter === 'refunded') {
    return s === 'refunded' || s === 'canceled' || s === 'cancelled' || s === 'failed';
  }
  return true;
}

export function filterFounderOrders<T extends FounderMonitorOrderFilterable>(
  list: T[],
  search: string,
  statusFilter: FounderOrderStatusFilter,
): T[] {
  const q = search.trim().toLowerCase().replace(/^#/, '');
  return list.filter((o) => {
    if (!matchesFounderOrderStatusFilter(o.status, statusFilter)) return false;
    if (!q) return true;
    const codeNorm = o.orderCode.toLowerCase().replace(/^#/, '');
    return (
      codeNorm.includes(q) ||
      o.userEmail.toLowerCase().includes(q) ||
      (o.userName ?? '').toLowerCase().includes(q) ||
      o.serviceName.toLowerCase().includes(q) ||
      o.link.toLowerCase().includes(q) ||
      String(o.upstreamOrderId ?? '').toLowerCase().includes(q)
    );
  });
}

export function computeFounderWalletAdjustment(params: {
  currentBalancePaise: number;
  mode: 'add' | 'deduct';
  amountInr: number;
  reason: string;
}):
  | {
      ok: true;
      deltaPaise: number;
      nextBalancePaise: number;
      amountPaise: number;
      cleanReason: string;
    }
  | { ok: false; error: string } {
  const mode = params.mode === 'deduct' ? 'deduct' : params.mode === 'add' ? 'add' : null;
  if (!mode) {
    return { ok: false, error: 'Adjustment mode must be add or deduct.' };
  }
  const amountInr = Number(params.amountInr);
  if (!Number.isFinite(amountInr) || amountInr <= 0 || amountInr > 100000) {
    return { ok: false, error: 'Enter a valid amount between ₹1 and ₹1,00,000.' };
  }
  const cleanReason = String(params.reason ?? '').trim().replace(/\s+/g, ' ').slice(0, 120);
  if (cleanReason.length < 2) {
    return { ok: false, error: 'Please enter a short reason note (e.g. "Founder Bonus").' };
  }
  const amountPaise = Math.round(amountInr * 100);
  if (amountPaise <= 0) {
    return { ok: false, error: 'Enter a valid amount greater than ₹0.' };
  }

  const current = Math.max(0, Math.floor(Number(params.currentBalancePaise) || 0));
  if (mode === 'deduct' && amountPaise > current) {
    return {
      ok: false,
      error: `Cannot deduct ₹${(amountPaise / 100).toFixed(2)} — user wallet only has ₹${(current / 100).toFixed(2)}.`,
    };
  }

  const deltaPaise = mode === 'add' ? amountPaise : -amountPaise;
  return {
    ok: true,
    deltaPaise,
    nextBalancePaise: current + deltaPaise,
    amountPaise,
    cleanReason,
  };
}

export function computeFounderMembershipUpdate(params: {
  currentTier: string;
  currentExpiresAt: Date | string | null;
  nextTier: string;
  days?: number;
  extendIfActive?: boolean;
  nowMs?: number;
}):
  | {
      ok: true;
      membershipTier: MembershipTier;
      membershipExpiresAt: Date | null;
      actionSummary: string;
    }
  | { ok: false; error: string } {
  const normalized = String(params.nextTier ?? '').trim().toLowerCase();
  if (normalized !== 'none' && normalized !== 'premium' && normalized !== 'ultra') {
    return { ok: false, error: 'Membership tier must be none, premium, or ultra.' };
  }

  if (normalized === 'none') {
    return {
      ok: true,
      membershipTier: 'none',
      membershipExpiresAt: null,
      actionSummary: 'Membership revoked (set to Standard)',
    };
  }

  const nowMs = params.nowMs ?? Date.now();
  const safeDays = Math.min(365, Math.max(1, Math.floor(Number(params.days) || 30)));
  const durationMs = safeDays * 24 * 60 * 60 * 1000;
  const effectiveCurrent = getEffectiveMembershipStatus(
    params.currentTier,
    params.currentExpiresAt,
    nowMs,
  );
  const currentExpMs = effectiveCurrent.expiresAt ? new Date(effectiveCurrent.expiresAt).getTime() : 0;

  const shouldExtend =
    Boolean(params.extendIfActive) &&
    effectiveCurrent.active &&
    effectiveCurrent.tier === normalized &&
    currentExpMs > nowMs;

  const targetMs = shouldExtend ? currentExpMs + durationMs : nowMs + durationMs;
  const tierLabel = normalized === 'ultra' ? 'GOD ULTRA' : 'GOD PREMIUM';

  return {
    ok: true,
    membershipTier: normalized,
    membershipExpiresAt: new Date(targetMs),
    actionSummary: shouldExtend
      ? `${tierLabel} extended by +${safeDays} days`
      : `${tierLabel} granted for ${safeDays} days`,
  };
}

export function deriveFounderUserSummaryFields(params: {
  spend30dPaise: number;
  membershipTier: string;
  membershipExpiresAt: Date | string | null;
  vaultBalancePaise: number;
  vaultExpiresAt: Date | string | null;
  nowMs?: number;
}): {
  spendTier: SpendLadderTier;
  spendDiscountPct: number;
  membershipTier: MembershipTier;
  membershipExpiresAt: string | null;
  vaultBalancePaise: number;
  vaultExpiresAt: string | null;
} {
  const nowMs = params.nowMs ?? Date.now();
  const ladder = calculateSpendLadder(params.spend30dPaise);
  const membership = getEffectiveMembershipStatus(
    params.membershipTier,
    params.membershipExpiresAt,
    nowMs,
  );
  const vault = getEffectiveVaultStatus(params.vaultBalancePaise, params.vaultExpiresAt, nowMs);
  return {
    spendTier: ladder.tier,
    spendDiscountPct: ladder.discountPct,
    membershipTier: membership.tier,
    membershipExpiresAt: membership.expiresAt,
    vaultBalancePaise: vault.balancePaise,
    vaultExpiresAt: vault.expiresAt,
  };
}

export function sanitizeExternalHref(rawUrl: string): string | null {
  const trimmed = String(rawUrl ?? '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function sanitizeFounderNote(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const clean = String(raw).replace(/\s+/g, ' ').trim().slice(0, 200);
  return clean.length > 0 ? clean : null;
}

export type FounderReorderBillingMode = 'original' | 'deduct_wallet' | 'complimentary';

/**
 * Zero Double-Charge / Zero Accidental Double-Freebie Guard for Founder Re-Order.
 * - If the order has NOT been refunded (refundedPaise === 0 and status !== 'Refunded'):
 *   re-dispatch uses the original payment (₹0 extra charge). Rejects 'deduct_wallet' so user is never double-charged.
 * - If the order WAS already refunded (refundedPaise > 0 or status === 'Refunded'):
 *   requires explicit billingMode of either 'deduct_wallet' (checks sufficient wallet balance and deducts refunded amount / chargedPaise)
 *   or 'complimentary' (explicit ₹0 Founder retry). Rejects 'original' or omitted mode so accidental double-freebies cannot occur.
 */
export function evaluateFounderReorderBilling(params: {
  orderStatus: string;
  chargedPaise: number;
  refundedPaise: number;
  userWalletBalancePaise: number;
  billingMode?: string | null;
}):
  | {
      ok: true;
      wasRefunded: boolean;
      resolvedMode: FounderReorderBillingMode;
      deductPaise: number;
      resetRefundFields: boolean;
    }
  | { ok: false; error: string } {
  const statusLower = String(params.orderStatus ?? '').trim().toLowerCase();
  const charged = Math.max(0, Math.floor(Number(params.chargedPaise) || 0));
  const refunded = Math.max(0, Math.floor(Number(params.refundedPaise) || 0));
  const wallet = Math.max(0, Math.floor(Number(params.userWalletBalancePaise) || 0));
  const rawMode = String(params.billingMode ?? '').trim().toLowerCase();

  const wasRefunded = refunded > 0 || statusLower === 'refunded';

  if (!wasRefunded) {
    if (rawMode === 'deduct_wallet') {
      return {
        ok: false,
        error:
          'This order was NOT refunded — re-ordering uses the original payment with ₹0 extra charge so the user is never double-charged.',
      };
    }
    return {
      ok: true,
      wasRefunded: false,
      resolvedMode: rawMode === 'complimentary' ? 'complimentary' : 'original',
      deductPaise: 0,
      resetRefundFields: false,
    };
  }

  // Order WAS refunded — require explicit choice so we never silently give a freebie
  if (rawMode !== 'deduct_wallet' && rawMode !== 'complimentary') {
    return {
      ok: false,
      error:
        'This order was already refunded. Choose "Deduct from User Wallet" or "Complimentary ₹0 Retry" before re-ordering.',
    };
  }

  if (rawMode === 'complimentary') {
    return {
      ok: true,
      wasRefunded: true,
      resolvedMode: 'complimentary',
      deductPaise: 0,
      resetRefundFields: false,
    };
  }

  // rawMode === 'deduct_wallet'
  const amountToDeduct = refunded > 0 ? Math.min(charged, refunded) : charged;
  if (amountToDeduct <= 0) {
    return {
      ok: true,
      wasRefunded: true,
      resolvedMode: 'complimentary',
      deductPaise: 0,
      resetRefundFields: true,
    };
  }
  if (wallet < amountToDeduct) {
    return {
      ok: false,
      error: `User wallet has ₹${(wallet / 100).toFixed(2)}, which is less than the ₹${(amountToDeduct / 100).toFixed(2)} needed to re-bill this refunded order. Top up their wallet or choose Complimentary ₹0 Retry.`,
    };
  }

  return {
    ok: true,
    wasRefunded: true,
    resolvedMode: 'deduct_wallet',
    deductPaise: amountToDeduct,
    resetRefundFields: true,
  };
}

export function computeFounderCancelPlan(params: {
  orderCode: string;
  chargedPaise: number;
  alreadyRefundedPaise: number;
  refundToWallet: boolean;
}): {
  nextStatus: 'Refunded' | 'Canceled';
  refundPaise: number;
  totalRefundedPaise: number;
  ledgerTitle: string;
} {
  const charged = Math.max(0, Math.floor(Number(params.chargedPaise) || 0));
  const alreadyRefunded = Math.min(charged, Math.max(0, Math.floor(Number(params.alreadyRefundedPaise) || 0)));

  if (!params.refundToWallet) {
    return {
      nextStatus: 'Canceled',
      refundPaise: 0,
      totalRefundedPaise: alreadyRefunded,
      ledgerTitle: `Founder Cancel · Order #${params.orderCode}`,
    };
  }

  const refundPaise = Math.max(0, charged - alreadyRefunded);
  return {
    nextStatus: 'Refunded',
    refundPaise,
    totalRefundedPaise: alreadyRefunded + refundPaise,
    ledgerTitle: `Founder Cancel & Refund · Order #${params.orderCode}`,
  };
}

export function computeBadServices24h(
  orders: Array<{ serviceId: number; status: string; createdAt: Date | string; updatedAt?: Date | string | null }>,
  nowMs: number = Date.now(),
): {
  countsByServiceId: Record<number, number>;
  flaggedServiceIds: number[];
} {
  const cutoffMs = nowMs - 24 * 60 * 60 * 1000;
  const countsByServiceId: Record<number, number> = {};

  for (const o of orders) {
    const s = String(o.status ?? '').trim().toLowerCase();
    if (s !== 'refunded' && s !== 'canceled' && s !== 'cancelled' && s !== 'failed') {
      continue;
    }
    const eventTimeMs = Math.max(
      new Date(o.createdAt).getTime() || 0,
      o.updatedAt ? new Date(o.updatedAt).getTime() || 0 : 0,
    );
    if (!Number.isFinite(eventTimeMs) || eventTimeMs < cutoffMs) continue;
    const svcId = Math.floor(Number(o.serviceId) || 0);
    if (svcId <= 0) continue;
    countsByServiceId[svcId] = (countsByServiceId[svcId] ?? 0) + 1;
  }

  const flaggedServiceIds = Object.entries(countsByServiceId)
    .filter(([, count]) => count >= 2)
    .map(([id]) => Number(id))
    .sort((a, b) => (countsByServiceId[b] ?? 0) - (countsByServiceId[a] ?? 0));

  return { countsByServiceId, flaggedServiceIds };
}

export const LOW_FULFILLMENT_BALANCE_INR = 50;

export function isLowFulfillmentBalance(
  apiBalanceInr: number | null | undefined,
  thresholdInr: number = LOW_FULFILLMENT_BALANCE_INR,
): boolean {
  if (apiBalanceInr === null || apiBalanceInr === undefined) return false;
  if (!Number.isFinite(apiBalanceInr)) return false;
  return apiBalanceInr < thresholdInr;
}

