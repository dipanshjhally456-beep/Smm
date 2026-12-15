import type {
  CuratedService,
  MembershipTier,
  Platform,
  ServiceLinkType,
  ServiceSubCategory,
  SmartMarkupTier,
  SpendLadderTier,
  VipTier,
} from '../shared/catalog';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  walletBalancePaise: number;
  totalSpentPaise: number;
  spend30dPaise: number;
  spendLadderTier: SpendLadderTier;
  spendLadderDiscountPct: number;
  hotStreakOrders24h: number;
  hotStreakDiscountPct: number;
  hotStreakExpiresAt: string | null;
  membershipTier: MembershipTier;
  membershipExpiresAt: string | null;
  membershipDiscountPct: number;
  vaultBalancePaise: number;
  vaultExpiresAt: string | null;
  vipTier: VipTier;
  vipDiscountPct: number;
  referralCode: string;
  referredBy: string | null;
  welcomeBonusClaimed?: boolean;
  isAdmin: boolean;
  isSuspended: boolean;
}

export interface PublicSettings {
  globalMarkupPct: number;
  announcementText: string;
  announcementEnabled: boolean;
  minUpiDepositPaise: number;
  receivingUpiId: string;
  whatsappSupport: string;
  goldVipMaxCapPct: number;
  referralPct: number;
  maintenanceMode: boolean;
  welcomeBonusEnabled: boolean;
  welcomeBonusPaise: number;
  welcomeBonusMinDepositPaise: number;
}

export interface ServiceCatalogItem extends CuratedService {
  subCategory: ServiceSubCategory;
  linkType?: ServiceLinkType;
  effectiveSellPer1kPaise: number;
  per100Paise: number;
  hidden: boolean;
  customSellPer1kPaise: number | null;
  isCustom?: boolean;
}

export interface PublicCatalogService {
  id: number;
  platform: Platform;
  subCategory: ServiceSubCategory;
  linkType?: ServiceLinkType;
  name: string;
  tag: string;
  effectiveSellPer1kPaise: number;
  per100Paise: number;
  minQty: number;
  maxQty: number;
  refillProtected: boolean;
}

export interface PendingDepositSummary {
  utr: string;
  amountPaise: number;
  createdAt: string;
}

export interface UpstreamLiveService {
  serviceId: number;
  name: string;
  category: string;
  suggestedPlatform: Platform;
  suggestedSubCategory: ServiceSubCategory;
  suggestedCleanName: string;
  wholesalePer1kPaise: number;
  suggestedSellPer1kPaise: number;
  markupTier?: SmartMarkupTier;
  markupLabel?: string;
  minQty: number;
  maxQty: number;
  refill: boolean;
  alreadyAdded: boolean;
}

export interface AutoImportTopServicesResult {
  ok: boolean;
  removedCount?: number;
  importedCount?: number;
  totalActiveCount?: number;
  platformBreakdown?: Record<string, number>;
  message?: string;
  error?: string;
}

export interface PromoCodeItem {
  code: string;
  bonusPaise: number;
  minDepositPaise: number;
  maxUses: number;
  usedCount: number;
  active: boolean;
  expiresAt: string | null;
  createdAt: string;
}

export interface OrderItem {
  id: number;
  orderCode: string;
  userUid: string;
  serviceId: number;
  serviceName: string;
  platform: Platform;
  link: string;
  quantity: number;
  dripFeed: boolean;
  runs: number;
  intervalMinutes: number;
  basePricePaise: number;
  vipDiscountPct: number;
  chargedPaise: number;
  status: string;
  deliveredCount: number;
  startCount?: number | null;
  estimatedMinutesRemaining?: number | null;
  estimatedCompletionLabel?: string | null;
  refillProtected: boolean;
  refillRequested: boolean;
  refillRequestedAt?: string | null;
  priorityTier?: 'standard' | 'premium' | 'ultra';
  vaultRedeemedPaise?: number;
  vaultEarnedPaise?: number;
  refundedPaise?: number;
  refundedAt?: string | null;
  founderNote?: string | null;
  lastRefillAt?: string | null;
  retryCount?: number;
  createdAt: string;
  updatedAt?: string;
}

export type PreOrderVerifyStepId = 'link_type' | 'reachability' | 'duplicate' | 'readiness';

export interface PreOrderVerifyStep {
  id: PreOrderVerifyStepId;
  label: string;
  status: 'passed' | 'failed';
  detail: string;
  graceful?: boolean;
}

export interface PreOrderVerifyResult {
  ok: boolean;
  steps: PreOrderVerifyStep[];
  failedStepId?: PreOrderVerifyStepId;
  error?: string;
  insufficientBalance?: boolean;
  detectedPlatform?: Platform | null;
  expectedLinkType?: ServiceLinkType;
  detectedLinkType?: ServiceLinkType | null;
  suggestedServiceId?: number | null;
  suggestedServiceName?: string | null;
  suggestedPlatform?: Platform | null;
  normalizedLink?: string;
  totalPayablePaise?: number;
}

export interface SavedProfileItem {
  id: number;
  label: string;
  url: string;
  platform: Platform | null;
  createdAt: string;
}

export interface WeeklyStreakStatus {
  paidOrdersCount: number;
  targetOrders: number;
  spentPaise: number;
  targetSpendPaise: number;
  eligible: boolean;
  claimedThisWeek: boolean;
  nextClaimAvailableAt: string | null;
}

export interface LedgerEntry {
  id: number;
  userUid: string;
  type:
    | 'upi_deposit'
    | 'promo_bonus'
    | 'welcome_bonus'
    | 'streak_bonus'
    | 'membership_purchase'
    | 'order_debit'
    | 'auto_refund'
    | 'mystery_token'
    | 'referral_bonus'
    | 'admin_grant';
  amountPaise: number;
  title: string;
  referenceId: string | null;
  createdAt: string;
}

export interface UpiDepositItem {
  utr: string;
  userUid: string;
  userEmail: string;
  userName: string;
  userMembershipTier?: MembershipTier;
  amountPaise: number;
  aiVerified: boolean;
  aiSummary: string | null;
  screenshotDataUrl?: string | null;
  promoCode?: string | null;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  reviewedAt: string | null;
}

export interface MysteryTokenItem {
  code: string;
  mode: 'fixed' | 'random';
  minPaise: number;
  maxPaise: number;
  maxClaims: number;
  claimedCount: number;
  requireFirstDeposit: boolean;
  enabled: boolean;
  createdAt: string;
}

export interface AssistantActionCard {
  serviceId: number;
  serviceName: string;
  platform: Platform;
  quantity: number;
  estimatedPaise: number;
  reason: string;
}

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  actionCards?: AssistantActionCard[];
  thinkingMode?: 'fast' | 'deep';
}

export interface AdminOverviewData {
  apiBalanceInr: number | null;
  apiConfigured: boolean;
  apiBalanceError: string | null;
  todayProfitPaise: number;
  pendingUpiCount: number;
  activeUsersCount: number;
  globalMarkupPct: number;
  pendingDeposits: UpiDepositItem[];
  recentDeposits: UpiDepositItem[];
  tokens: MysteryTokenItem[];
  promos: PromoCodeItem[];
  users: Array<UserProfile & { createdAt: string }>;
  recentOrders: OrderItem[];
  settings: PublicSettings;
  services: ServiceCatalogItem[];
  canceled24hByServiceId?: Record<number, number>;
  launchReadiness?: {
    wholesaleApiConfigured: boolean;
    customFounderPasswordSet: boolean;
    receivingUpiConfigured: boolean;
    rateLimitingActive: boolean;
  };
}

export interface FounderOverviewKpis {
  totalUsers: number;
  premiumMembersCount: number;
  ultraMembersCount: number;
  activePaidMembersCount: number;
  totalUserWalletPaise: number;
  apiBalanceInr: number | null;
  apiConfigured: boolean;
  apiBalanceError: string | null;
  todayRevenuePaise: number;
  todayProfitPaise: number;
  totalRevenuePaise: number;
  totalProfitPaise: number;
  pendingDepositsCount: number;
  activeOrdersCount: number;
  canceled24hByServiceId?: Record<number, number>;
}

export interface FounderUserSummary {
  uid: string;
  email: string;
  displayName: string;
  createdAt: string;
  walletBalancePaise: number;
  vaultBalancePaise: number;
  vaultExpiresAt: string | null;
  spend30dPaise: number;
  spendTier: SpendLadderTier;
  spendDiscountPct: number;
  totalSpentPaise: number;
  membershipTier: MembershipTier;
  membershipExpiresAt: string | null;
  referralCode: string;
  totalOrdersCount: number;
  totalDepositsPaise: number;
  isAdmin: boolean;
  isSuspended: boolean;
}

export interface FounderOrderItem extends OrderItem {
  userEmail: string;
  userName: string;
  userMembershipTier: MembershipTier;
  wholesaleCostPaise: number;
  netProfitPaise: number;
  upstreamOrderId: string | null;
  remainsCount: number;
  updatedAt?: string;
}

export interface FounderUserDetailResponse {
  user: FounderUserSummary;
  orders: FounderOrderItem[];
  deposits: UpiDepositItem[];
  ledger: LedgerEntry[];
}

export interface FounderOrderStatusCheckResult {
  ok: boolean;
  order?: FounderOrderItem;
  autoRefunded?: boolean;
  refundedPaise?: number;
  message?: string;
  error?: string;
}

export interface FounderSyncAllOrdersResult {
  ok: boolean;
  syncedCount?: number;
  completedCount?: number;
  refundedCount?: number;
  partialCount?: number;
  failedCount?: number;
  summary?: string;
  error?: string;
}

export type FounderReorderBillingMode = 'original' | 'deduct_wallet' | 'complimentary';

export interface FounderReorderPayload {
  serviceId?: number;
  targetLink?: string;
  billingMode?: FounderReorderBillingMode;
  founderNote?: string;
}

export interface FounderReorderResult {
  ok: boolean;
  order?: FounderOrderItem;
  billingModeUsed?: FounderReorderBillingMode;
  deductedPaise?: number;
  message?: string;
  error?: string;
}

export interface FounderCancelPayload {
  refundToWallet: boolean;
  founderNote?: string;
}

export interface FounderCancelResult {
  ok: boolean;
  order?: FounderOrderItem;
  refundedPaise?: number;
  upstreamCancelAttempted?: boolean;
  upstreamCancelDetail?: string;
  message?: string;
  error?: string;
}

export interface FounderRefillResult {
  ok: boolean;
  order?: FounderOrderItem;
  refillId?: string;
  message?: string;
  error?: string;
}


