export type CorePlatform =
  | 'Instagram'
  | 'YouTube'
  | 'Telegram'
  | 'WhatsApp'
  | 'Facebook'
  | 'X';

export type Platform = CorePlatform | (string & {});

export const PLATFORMS: CorePlatform[] = [
  'Instagram',
  'YouTube',
  'Telegram',
  'WhatsApp',
  'Facebook',
  'X',
];

export const EXPANDED_PLATFORMS = [
  'Snapchat',
  'Spotify',
  'Threads',
  'LinkedIn',
] as const;

export type ServiceSubCategory =
  | 'Views'
  | 'Followers'
  | 'Likes'
  | 'Members'
  | 'Reactions'
  | 'Subscribers'
  | 'Comments & Shares'
  | 'Watch Time'
  | 'Story Views'
  | 'Saves'
  | 'Live Views'
  | 'Broadcast Channel'
  | 'Shorts'
  | 'Live Viewers'
  | 'Spotlight Views'
  | 'Plays'
  | 'Monthly Listeners'
  | 'Post Likes';

export const SERVICE_SUBCATEGORIES: ServiceSubCategory[] = [
  'Views',
  'Followers',
  'Likes',
  'Story Views',
  'Saves',
  'Live Views',
  'Broadcast Channel',
  'Shorts',
  'Live Viewers',
  'Spotlight Views',
  'Plays',
  'Monthly Listeners',
  'Post Likes',
  'Members',
  'Reactions',
  'Subscribers',
  'Comments & Shares',
  'Watch Time',
];

export const MIN_PROFIT_FLOOR_MULTIPLIER = 1.35; // Hard >= +35% net profit floor on every order & pack
export const MAX_DB_SAFE_INT = 2_147_483_647; // PostgreSQL 32-bit signed integer upper bound
export const DEFAULT_WELCOME_BONUS_PAISE = 1000; // ₹10.00
export const DEFAULT_WELCOME_BONUS_MIN_DEPOSIT_PAISE = 10000; // ₹100.00

/**
 * Overflow-safe integer math for computing (ratePer1kPaise * quantity) / 1000 rounded half-up.
 * Prevents floating-point drift and 53-bit overflow on 1,000,000+ unit orders.
 */
export function computePer1kPaiseTotal(ratePer1kPaise: number, quantity: number): number {
  const safeRate = Math.max(0, Math.round(Number.isFinite(ratePer1kPaise) ? ratePer1kPaise : 0));
  const safeQty = Math.max(0, Math.floor(Number.isFinite(quantity) ? quantity : 0));
  if (safeRate === 0 || safeQty === 0) return 0;
  const product = BigInt(safeRate) * BigInt(safeQty);
  const rounded = (product + 500n) / 1000n;
  const maxSafe = BigInt(Number.MAX_SAFE_INTEGER);
  return rounded > maxSafe ? Number.MAX_SAFE_INTEGER : Number(rounded);
}

/**
 * Exact integer ceiling for the hard +35% net profit floor: ceil(wholesaleCostPaise * 1.35).
 * Uses BigInt (135/100) to avoid IEEE-754 float drift on large wholesale totals.
 */
export function computeMinProfitFloorPaise(wholesaleCostPaise: number): number {
  const safeWholesale = Math.max(
    0,
    Math.floor(Number.isFinite(wholesaleCostPaise) ? wholesaleCostPaise : 0),
  );
  if (safeWholesale === 0) return 0;
  const floored = (BigInt(safeWholesale) * 135n + 99n) / 100n;
  const maxSafe = BigInt(Number.MAX_SAFE_INTEGER);
  return floored > maxSafe ? Number.MAX_SAFE_INTEGER : Number(floored);
}

/**
 * Overlay live supplier minQty / maxQty onto any curated or imported service
 * when the upstream limits are valid positive integers (maxQty >= minQty).
 */
export function applyLiveServiceLimits<
  T extends { id: number; minQty: number; maxQty: number },
>(service: T, liveLimits?: { minQty: number; maxQty: number } | null): T {
  if (!liveLimits) return service;
  const minQty = Math.floor(Number(liveLimits.minQty));
  const maxQty = Math.floor(Number(liveLimits.maxQty));
  if (
    !Number.isInteger(minQty) ||
    !Number.isInteger(maxQty) ||
    minQty < 1 ||
    maxQty < minQty ||
    maxQty > MAX_DB_SAFE_INT
  ) {
    return service;
  }
  if (service.minQty === minQty && service.maxQty === maxQty) {
    return service;
  }
  return {
    ...service,
    minQty,
    maxQty,
  };
}

export function formatCompactQtyLabel(qty: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(qty) ? qty : 0));
  if (safe >= 1_000_000) {
    if (safe % 1_000_000 === 0) return `${safe / 1_000_000}M`;
    if (safe % 100_000 === 0) return `${(safe / 1_000_000).toFixed(1)}M`;
    return safe.toLocaleString('en-IN');
  }
  if (safe >= 1_000) {
    if (safe % 1_000 === 0) return `${safe / 1_000}K`;
    if (safe % 500 === 0) return `${(safe / 1_000).toFixed(1)}K`;
    return safe.toLocaleString('en-IN');
  }
  return safe.toLocaleString('en-IN');
}

/**
 * Generate up to 4 smart, distinct 1-tap preset quantities tailored to a service's real [minQty, maxQty].
 * Small-max services prioritize Min / 500 / 1K / 2.5K; large-max services prioritize 1K / 10K / 50K / 100K.
 * Every returned preset is guaranteed to satisfy minQty <= preset <= maxQty.
 */
export function buildDynamicQuantityPresets(minQty: number, maxQty: number): number[] {
  const safeMin = Math.max(1, Math.floor(Number.isFinite(minQty) ? minQty : 100));
  const safeMax = Math.max(safeMin, Math.floor(Number.isFinite(maxQty) ? maxQty : safeMin));
  if (safeMin === safeMax) return [safeMin];

  let candidates: number[];
  if (safeMax >= 200_000) {
    candidates =
      safeMin <= 1_000
        ? [1_000, 10_000, 50_000, 100_000]
        : [safeMin, 10_000, 50_000, 100_000, 250_000, 500_000, 1_000_000];
  } else if (safeMax >= 50_000) {
    candidates =
      safeMin <= 1_000
        ? [1_000, 5_000, 10_000, 25_000]
        : [safeMin, 5_000, 10_000, 25_000, 50_000];
  } else if (safeMax >= 10_000) {
    candidates = [safeMin, 500, 1_000, 2_500, 5_000];
  } else {
    candidates = [safeMin, 500, 1_000, 2_500, 5_000];
  }

  const picked: number[] = [];
  for (const val of candidates) {
    if (val >= safeMin && val <= safeMax && !picked.includes(val)) {
      picked.push(val);
    }
    if (picked.length >= 4) break;
  }

  if (picked.length === 0) {
    picked.push(safeMin);
  }

  if (picked.length < 4) {
    const fallbacks = [
      safeMin,
      Math.min(safeMax, safeMin * 2),
      Math.min(safeMax, safeMin * 5),
      Math.min(safeMax, safeMin * 10),
      Math.floor((safeMin + safeMax) / 2),
      safeMax,
    ];
    for (const cand of fallbacks) {
      if (picked.length >= 4) break;
      if (cand >= safeMin && cand <= safeMax && !picked.includes(cand)) {
        picked.push(cand);
      }
    }
  }

  return picked.sort((a, b) => a - b).slice(0, 4);
}

export type VipTier = 'Starter' | 'Bronze' | 'Silver' | 'Gold VIP';
export type MembershipTier = 'none' | 'premium' | 'ultra';
export type SpendLadderTier = 'Starter' | 'Spark' | 'Bronze' | 'Silver' | 'Gold' | 'GOD Crown';
export type SmartMarkupTier = 'Micro' | 'Mid' | 'Premium';

export const MEMBERSHIP_DURATION_DAYS = 30;
export const MEMBERSHIP_DURATION_MS = MEMBERSHIP_DURATION_DAYS * 24 * 60 * 60 * 1000;
export const SPEND_LADDER_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
export const HOT_STREAK_WINDOW_MS = 24 * 60 * 60 * 1000;
export const VAULT_ACCRUAL_RATE = 0.05; // 5% of chargedPaise
export const VAULT_EXPIRY_DAYS = 7;
export const VAULT_EXPIRY_MS = VAULT_EXPIRY_DAYS * 24 * 60 * 60 * 1000;
export const VAULT_MIN_UNLOCK_ORDER_PAISE = 3000; // ₹30.00 minimum order to spend vault
export const VAULT_MAX_ORDER_SHARE = 0.25; // Up to 25% of order payable
export const WELCOME_VAULT_PAISE = 500; // ₹5.00 welcome cashback vault for brand-new users (7-day expiry, unlocks on ₹30+ order)

export interface MembershipPlanInfo {
  tier: Exclude<MembershipTier, 'none'>;
  name: string;
  pricePaise: number;
  discountPct: number;
  speedBadge: string;
  priorityTag: string;
  durationDays: number;
  bestValue?: boolean;
  perks: string[];
}

export const MEMBERSHIP_PLANS: Record<Exclude<MembershipTier, 'none'>, MembershipPlanInfo> = {
  premium: {
    tier: 'premium',
    name: 'GOD PREMIUM',
    pricePaise: 3000, // ₹30 / 30 days
    discountPct: 6,
    speedBadge: '⚡ More Speed',
    priorityTag: 'Priority Dispatch',
    durationDays: 30,
    perks: [
      '6% OFF every order automatically for 30 days',
      '⚡ More Speed priority dispatch badge on orders',
      'Upgrade to GOD ULTRA anytime for just ₹20 difference',
    ],
  },
  ultra: {
    tier: 'ultra',
    name: 'GOD ULTRA',
    pricePaise: 5000, // ₹50 / 30 days
    discountPct: 14,
    speedBadge: '🚀 Max Speed',
    priorityTag: 'Highest-Priority Dispatch',
    durationDays: 30,
    bestValue: true,
    perks: [
      '14% OFF every order automatically for 30 days',
      '🚀 Max Speed highest-priority dispatch badge on orders',
      'Fast-track top highlight in Founder UPI deposit approvals',
    ],
  },
};

export interface EffectiveMembershipStatus {
  tier: MembershipTier;
  active: boolean;
  name: string | null;
  discountPct: number;
  speedBadge: string | null;
  expiresAt: string | null;
  remainingMs: number;
  daysRemaining: number;
}

export function getEffectiveMembershipStatus(
  rawTier?: string | null,
  expiresAt?: Date | string | null,
  nowMs = Date.now(),
): EffectiveMembershipStatus {
  const tier: MembershipTier =
    rawTier === 'ultra' ? 'ultra' : rawTier === 'premium' ? 'premium' : 'none';
  if (tier === 'none' || !expiresAt) {
    return {
      tier: 'none',
      active: false,
      name: null,
      discountPct: 0,
      speedBadge: null,
      expiresAt: null,
      remainingMs: 0,
      daysRemaining: 0,
    };
  }
  const expMs = new Date(expiresAt).getTime();
  if (!Number.isFinite(expMs) || expMs <= nowMs) {
    return {
      tier: 'none',
      active: false,
      name: null,
      discountPct: 0,
      speedBadge: null,
      expiresAt: null,
      remainingMs: 0,
      daysRemaining: 0,
    };
  }
  const plan = MEMBERSHIP_PLANS[tier];
  const remainingMs = expMs - nowMs;
  const daysRemaining = Math.max(1, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));
  return {
    tier,
    active: true,
    name: plan.name,
    discountPct: plan.discountPct,
    speedBadge: plan.speedBadge,
    expiresAt: new Date(expMs).toISOString(),
    remainingMs,
    daysRemaining,
  };
}

export function calculateMembershipPurchaseQuote(params: {
  currentTier?: string | null;
  currentExpiresAt?: Date | string | null;
  targetTier: Exclude<MembershipTier, 'none'>;
  nowMs?: number;
}):
  | {
      ok: true;
      kind: 'new' | 'upgrade' | 'renewal';
      targetTier: Exclude<MembershipTier, 'none'>;
      chargePaise: number;
      newExpiresAt: Date;
      plan: MembershipPlanInfo;
    }
  | { ok: false; error: string } {
  const nowMs = params.nowMs ?? Date.now();
  const current = getEffectiveMembershipStatus(params.currentTier, params.currentExpiresAt, nowMs);
  const plan = MEMBERSHIP_PLANS[params.targetTier];

  if (current.active && current.tier === 'ultra' && params.targetTier === 'premium') {
    return {
      ok: false,
      error:
        'You already have active GOD ULTRA (14% OFF). Renew GOD ULTRA anytime to extend by +30 days.',
    };
  }

  if (current.active && current.tier === 'premium' && params.targetTier === 'ultra') {
    const diffPaise = Math.max(0, MEMBERSHIP_PLANS.ultra.pricePaise - MEMBERSHIP_PLANS.premium.pricePaise);
    return {
      ok: true,
      kind: 'upgrade',
      targetTier: 'ultra',
      chargePaise: diffPaise, // ₹20 upgrade difference
      newExpiresAt: new Date(nowMs + MEMBERSHIP_DURATION_MS),
      plan,
    };
  }

  if (current.active && current.tier === params.targetTier && current.expiresAt) {
    const baseExpMs = new Date(current.expiresAt).getTime();
    return {
      ok: true,
      kind: 'renewal',
      targetTier: params.targetTier,
      chargePaise: plan.pricePaise,
      newExpiresAt: new Date(baseExpMs + MEMBERSHIP_DURATION_MS),
      plan,
    };
  }

  return {
    ok: true,
    kind: 'new',
    targetTier: params.targetTier,
    chargePaise: plan.pricePaise,
    newExpiresAt: new Date(nowMs + MEMBERSHIP_DURATION_MS),
    plan,
  };
}

export interface SpendLadderInfo {
  tier: SpendLadderTier;
  discountPct: number;
  spend30dPaise: number;
  nextTier: SpendLadderTier | null;
  nextTierDiscountPct: number | null;
  nextThresholdPaise: number | null;
  remainingPaise: number;
  progressPct: number;
}

export const SPEND_LADDER_TIERS: Array<{
  tier: SpendLadderTier;
  thresholdPaise: number;
  discountPct: number;
  label: string;
}> = [
  { tier: 'Starter', thresholdPaise: 0, discountPct: 0, label: '₹0–₹49' },
  { tier: 'Spark', thresholdPaise: 5000, discountPct: 2, label: '₹50+' },
  { tier: 'Bronze', thresholdPaise: 10000, discountPct: 4, label: '₹100+' },
  { tier: 'Silver', thresholdPaise: 20000, discountPct: 7, label: '₹200+' },
  { tier: 'Gold', thresholdPaise: 25000, discountPct: 10, label: '₹250+' },
  { tier: 'GOD Crown', thresholdPaise: 50000, discountPct: 15, label: '₹500+' },
];

export function calculateSpendLadder(spend30dPaise: number): SpendLadderInfo {
  const safeSpent = Math.max(0, Math.floor(spend30dPaise));
  let currentIdx = 0;
  for (let i = SPEND_LADDER_TIERS.length - 1; i >= 0; i--) {
    if (safeSpent >= SPEND_LADDER_TIERS[i].thresholdPaise) {
      currentIdx = i;
      break;
    }
  }
  const current = SPEND_LADDER_TIERS[currentIdx];
  const next = SPEND_LADDER_TIERS[currentIdx + 1] ?? null;

  if (!next) {
    return {
      tier: current.tier,
      discountPct: Math.min(MAX_VIP_DISCOUNT_HARD_CAP, current.discountPct),
      spend30dPaise: safeSpent,
      nextTier: null,
      nextTierDiscountPct: null,
      nextThresholdPaise: null,
      remainingPaise: 0,
      progressPct: 100,
    };
  }

  const span = Math.max(1, next.thresholdPaise - current.thresholdPaise);
  const progressPct = Math.min(
    100,
    Math.max(0, Math.round(((safeSpent - current.thresholdPaise) / span) * 100)),
  );
  return {
    tier: current.tier,
    discountPct: Math.min(MAX_VIP_DISCOUNT_HARD_CAP, current.discountPct),
    spend30dPaise: safeSpent,
    nextTier: next.tier,
    nextTierDiscountPct: next.discountPct,
    nextThresholdPaise: next.thresholdPaise,
    remainingPaise: Math.max(0, next.thresholdPaise - safeSpent),
    progressPct,
  };
}

export function computeRolling30dSpendPaise(
  orders: Array<{ status: string; chargedPaise: number; createdAt: Date | string }>,
  nowMs = Date.now(),
): number {
  const cutoff = nowMs - SPEND_LADDER_WINDOW_MS;
  let total = 0;
  for (const ord of orders) {
    if (ord.status === 'Refunded' || ord.chargedPaise <= 0) continue;
    const ts = new Date(ord.createdAt).getTime();
    if (Number.isFinite(ts) && ts >= cutoff && ts <= nowMs) {
      total += ord.chargedPaise;
    }
  }
  return total;
}

export interface HotStreakStatus {
  orders24hCount: number;
  discountPct: number;
  active: boolean;
  expiresAt: string | null;
  remainingMs: number;
}

export function calculateHotStreakStatus(
  orders: Array<{ status: string; chargedPaise: number; createdAt: Date | string }>,
  nowMs = Date.now(),
): HotStreakStatus {
  const cutoff = nowMs - HOT_STREAK_WINDOW_MS;
  const timestamps: number[] = [];
  for (const ord of orders) {
    if (ord.status === 'Refunded' || ord.chargedPaise <= 0) continue;
    const ts = new Date(ord.createdAt).getTime();
    if (Number.isFinite(ts) && ts >= cutoff && ts <= nowMs) {
      timestamps.push(ts);
    }
  }
  timestamps.sort((a, b) => b - a); // newest first
  const count = timestamps.length;
  if (count === 0) {
    return {
      orders24hCount: 0,
      discountPct: 0,
      active: false,
      expiresAt: null,
      remainingMs: 0,
    };
  }
  const discountPct = count >= 2 ? 4 : 2;
  // For +4%, countdown runs until the 2nd newest order ages out of the 24h window
  const anchorTs = count >= 2 ? timestamps[1] : timestamps[0];
  const expiresMs = anchorTs + HOT_STREAK_WINDOW_MS;
  const remainingMs = Math.max(0, expiresMs - nowMs);
  return {
    orders24hCount: count,
    discountPct,
    active: remainingMs > 0,
    expiresAt: new Date(expiresMs).toISOString(),
    remainingMs,
  };
}

export function formatCountdownShort(ms: number): string {
  const safeMs = Math.max(0, Math.floor(ms));
  const totalMinutes = Math.ceil(safeMs / 60000);
  if (totalMinutes <= 1) return '1m';
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;
  if (days >= 1) {
    return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  }
  if (hours >= 1) {
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  }
  return `${mins}m`;
}

export interface EffectiveVaultStatus {
  balancePaise: number;
  active: boolean;
  expiresAt: string | null;
  remainingMs: number;
  daysRemaining: number;
}

export function getEffectiveVaultStatus(
  vaultBalancePaise?: number | null,
  vaultExpiresAt?: Date | string | null,
  nowMs = Date.now(),
): EffectiveVaultStatus {
  const rawBalance = Math.max(0, Math.floor(vaultBalancePaise ?? 0));
  if (rawBalance <= 0 || !vaultExpiresAt) {
    return { balancePaise: 0, active: false, expiresAt: null, remainingMs: 0, daysRemaining: 0 };
  }
  const expMs = new Date(vaultExpiresAt).getTime();
  if (!Number.isFinite(expMs) || expMs <= nowMs) {
    return { balancePaise: 0, active: false, expiresAt: null, remainingMs: 0, daysRemaining: 0 };
  }
  const remainingMs = expMs - nowMs;
  const daysRemaining = Math.max(1, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));
  return {
    balancePaise: rawBalance,
    active: true,
    expiresAt: new Date(expMs).toISOString(),
    remainingMs,
    daysRemaining,
  };
}

export function calculateVaultAccrualPaise(params: {
  chargedPaise: number;
  wholesaleCostPaise: number;
}): number {
  const charged = Math.max(0, Math.floor(params.chargedPaise));
  const wholesale = Math.max(0, Math.floor(params.wholesaleCostPaise));
  if (charged <= 0) return 0;
  const rawEarn = Math.floor(charged * VAULT_ACCRUAL_RATE);
  const minProfitFloor = computeMinProfitFloorPaise(wholesale);
  const maxSafeEarn = Math.max(0, charged - minProfitFloor);
  return Math.min(rawEarn, maxSafeEarn);
}

export interface CuratedService {
  id: number;
  platform: Platform;
  subCategory?: ServiceSubCategory;
  linkType?: ServiceLinkType;
  name: string;
  tag: string;
  apiPer1kPaise: number;
  sellPer1kPaise: number;
  minRetailFloorPer1kPaise: number;
  minQty: number;
  maxQty: number;
  refillProtected: boolean;
  goalKeywords: string[];
  isCustom?: boolean;
}

export const FOUNDER_EMAILS = [
  'dipanshjhally@gmail.com',
  'dipanshjhally456@gmail.com',
] as const;

export const FOUNDER_EMAIL = FOUNDER_EMAILS[1];

export function isFounderEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return (FOUNDER_EMAILS as readonly string[]).includes(normalized);
}

export const DEFAULT_UPI_ID = 'dipanshjhally@ptaxis';
export const DEFAULT_WHATSAPP = '+91 76969 12501';
export const DEFAULT_WHATSAPP_URL = 'https://wa.me/917696912501';
export const MIN_UPI_DEPOSIT_PAISE = 2900; // ₹29.00
export const MAX_UPI_DEPOSIT_INR = 50000; // ₹50,000
export const MAX_UPI_DEPOSIT_PAISE = MAX_UPI_DEPOSIT_INR * 100; // ₹50,000.00
export const MAX_VIP_DISCOUNT_HARD_CAP = 15;

const RAW_CURATED_SERVICES: CuratedService[] = [
  // Instagram (14)
  {
    id: 4588,
    platform: 'Instagram',
    name: 'Reel & Video Views',
    tag: 'Instant · Refill',
    apiPer1kPaise: 5,
    sellPer1kPaise: 900,
    minRetailFloorPer1kPaise: 900,
    minQty: 100,
    maxQty: 100000,
    refillProtected: true,
    goalKeywords: ['views', 'reel', 'video', 'reach', 'fast', 'viral'],
  },
  {
    id: 8627,
    platform: 'Instagram',
    name: 'Ultra-Fast Viral Reel Views',
    tag: '100K+/hr · Instant',
    apiPer1kPaise: 120,
    sellPer1kPaise: 1200,
    minRetailFloorPer1kPaise: 1200,
    minQty: 100,
    maxQty: 200000,
    refillProtected: false,
    goalKeywords: ['views', 'reel', 'viral', 'ultra-fast', 'instant'],
  },
  {
    id: 6965,
    platform: 'Instagram',
    name: 'Indian Post Likes',
    tag: 'Fast · Real',
    apiPer1kPaise: 593,
    sellPer1kPaise: 1400,
    minRetailFloorPer1kPaise: 1200,
    minQty: 50,
    maxQty: 50000,
    refillProtected: false,
    goalKeywords: ['likes', 'indian', 'post', 'reel', 'fast', 'engagement'],
  },
  {
    id: 9130,
    platform: 'Instagram',
    name: 'Indian Likes + Reach Boost',
    tag: 'Discovery · Real',
    apiPer1kPaise: 2812,
    sellPer1kPaise: 4900,
    minRetailFloorPer1kPaise: 1200,
    minQty: 50,
    maxQty: 25000,
    refillProtected: false,
    goalKeywords: ['likes', 'reach', 'explore', 'indian', 'boost'],
  },
  {
    id: 9090,
    platform: 'Instagram',
    name: 'Budget HQ Followers',
    tag: 'Instant · Fast',
    apiPer1kPaise: 4285,
    sellPer1kPaise: 7500,
    minRetailFloorPer1kPaise: 1200,
    minQty: 50,
    maxQty: 50000,
    refillProtected: false,
    goalKeywords: ['followers', 'budget', 'hq', 'fast', 'profile'],
  },
  {
    id: 9091,
    platform: 'Instagram',
    name: 'Indian Followers',
    tag: 'High Retention',
    apiPer1kPaise: 6262,
    sellPer1kPaise: 10900,
    minRetailFloorPer1kPaise: 1200,
    minQty: 50,
    maxQty: 50000,
    refillProtected: true,
    goalKeywords: ['followers', 'indian', 'profile', 'growth', 'retention'],
  },
  {
    id: 8700,
    platform: 'Instagram',
    name: 'Real-Mix Followers',
    tag: 'Refill Protected',
    apiPer1kPaise: 14001,
    sellPer1kPaise: 24500,
    minRetailFloorPer1kPaise: 1200,
    minQty: 50,
    maxQty: 50000,
    refillProtected: true,
    goalKeywords: ['followers', 'real', 'refill', 'profile', 'premium'],
  },
  {
    id: 9104,
    platform: 'Instagram',
    name: 'Low-Drop HQ Followers',
    tag: 'Fast · Stable',
    apiPer1kPaise: 19940,
    sellPer1kPaise: 34900,
    minRetailFloorPer1kPaise: 1200,
    minQty: 50,
    maxQty: 50000,
    refillProtected: true,
    goalKeywords: ['followers', 'low-drop', 'stable', 'hq', 'profile'],
  },
  {
    id: 9106,
    platform: 'Instagram',
    name: '30-Day Refill HQ Followers',
    tag: '30-Day Refill',
    apiPer1kPaise: 28510,
    sellPer1kPaise: 49900,
    minRetailFloorPer1kPaise: 1200,
    minQty: 50,
    maxQty: 50000,
    refillProtected: true,
    goalKeywords: ['followers', '30-day', 'refill', 'hq', 'profile'],
  },
  {
    id: 9092,
    platform: 'Instagram',
    name: 'Real Active Task Followers',
    tag: 'Real Users · 30d',
    apiPer1kPaise: 33080,
    sellPer1kPaise: 57900,
    minRetailFloorPer1kPaise: 1200,
    minQty: 50,
    maxQty: 25000,
    refillProtected: true,
    goalKeywords: ['followers', 'real', 'active', 'organic', 'profile'],
  },
  {
    id: 9107,
    platform: 'Instagram',
    name: '365-Day Refill VIP Followers',
    tag: '1-Year Refill',
    apiPer1kPaise: 42800,
    sellPer1kPaise: 74900,
    minRetailFloorPer1kPaise: 1200,
    minQty: 50,
    maxQty: 25000,
    refillProtected: true,
    goalKeywords: ['followers', 'vip', '365-day', 'refill', 'premium'],
  },
  {
    id: 3986,
    platform: 'Instagram',
    name: 'Story Views',
    tag: 'Instant Start',
    apiPer1kPaise: 588,
    sellPer1kPaise: 1200,
    minRetailFloorPer1kPaise: 1200,
    minQty: 100,
    maxQty: 50000,
    refillProtected: false,
    goalKeywords: ['story', 'views', 'instant'],
  },
  {
    id: 4268,
    platform: 'Instagram',
    name: 'Post & Reel Shares',
    tag: 'Discovery Boost',
    apiPer1kPaise: 114,
    sellPer1kPaise: 1200,
    minRetailFloorPer1kPaise: 1200,
    minQty: 100,
    maxQty: 50000,
    refillProtected: false,
    goalKeywords: ['shares', 'reel', 'discovery', 'viral'],
  },
  {
    id: 6239,
    platform: 'Instagram',
    name: 'Positive Comments',
    tag: 'Natural Mix',
    apiPer1kPaise: 5754,
    sellPer1kPaise: 9900,
    minRetailFloorPer1kPaise: 1200,
    minQty: 10,
    maxQty: 5000,
    refillProtected: false,
    goalKeywords: ['comments', 'engagement', 'positive'],
  },

  // YouTube (10)
  {
    id: 7870,
    platform: 'YouTube',
    name: 'Native Video Views',
    tag: 'Fast · Safe',
    apiPer1kPaise: 7325,
    sellPer1kPaise: 12900,
    minRetailFloorPer1kPaise: 1200,
    minQty: 100,
    maxQty: 100000,
    refillProtected: true,
    goalKeywords: ['views', 'video', 'youtube', 'safe', 'watch'],
  },
  {
    id: 5769,
    platform: 'YouTube',
    name: 'Indian Native Views',
    tag: 'India Targeted',
    apiPer1kPaise: 11094,
    sellPer1kPaise: 19500,
    minRetailFloorPer1kPaise: 1200,
    minQty: 100,
    maxQty: 100000,
    refillProtected: true,
    goalKeywords: ['views', 'indian', 'geo', 'youtube'],
  },
  {
    id: 6805,
    platform: 'YouTube',
    name: 'Lifetime Non-Drop Views (Min 5K)',
    tag: 'Lifetime Guarantee',
    apiPer1kPaise: 5650,
    sellPer1kPaise: 9900,
    minRetailFloorPer1kPaise: 1200,
    minQty: 5000,
    maxQty: 250000,
    refillProtected: true,
    goalKeywords: ['views', 'lifetime', 'non-drop', 'bulk', 'youtube'],
  },
  {
    id: 8010,
    platform: 'YouTube',
    name: 'Native Ads Views (Min 5K)',
    tag: 'Non-Drop · Ads',
    apiPer1kPaise: 9085,
    sellPer1kPaise: 15900,
    minRetailFloorPer1kPaise: 1200,
    minQty: 5000,
    maxQty: 250000,
    refillProtected: true,
    goalKeywords: ['views', 'ads', 'non-drop', 'native', 'youtube'],
  },
  {
    id: 8950,
    platform: 'YouTube',
    name: 'Video Likes (30-Day Refill)',
    tag: 'No Drop · Instant',
    apiPer1kPaise: 2181,
    sellPer1kPaise: 3900,
    minRetailFloorPer1kPaise: 1200,
    minQty: 50,
    maxQty: 50000,
    refillProtected: true,
    goalKeywords: ['likes', 'youtube', 'fast', 'refill'],
  },
  {
    id: 7715,
    platform: 'YouTube',
    name: 'Lifetime Video Likes',
    tag: 'Non-Drop · Fast',
    apiPer1kPaise: 2195,
    sellPer1kPaise: 4200,
    minRetailFloorPer1kPaise: 1200,
    minQty: 50,
    maxQty: 50000,
    refillProtected: true,
    goalKeywords: ['likes', 'lifetime', 'non-drop', 'youtube'],
  },
  {
    id: 8904,
    platform: 'YouTube',
    name: 'Live Stream Views (15 Min)',
    tag: 'Instant Live',
    apiPer1kPaise: 2000,
    sellPer1kPaise: 3500,
    minRetailFloorPer1kPaise: 1200,
    minQty: 50,
    maxQty: 25000,
    refillProtected: false,
    goalKeywords: ['live', 'stream', 'views', 'concurrent', 'youtube'],
  },
  {
    id: 8905,
    platform: 'YouTube',
    name: 'Live Stream Views (30 Min)',
    tag: 'Instant Live',
    apiPer1kPaise: 3940,
    sellPer1kPaise: 6900,
    minRetailFloorPer1kPaise: 1200,
    minQty: 50,
    maxQty: 25000,
    refillProtected: false,
    goalKeywords: ['live', 'stream', 'views', '30min', 'youtube'],
  },
  {
    id: 9131,
    platform: 'YouTube',
    name: 'HQ Video Comments',
    tag: 'Natural · HQ',
    apiPer1kPaise: 7370,
    sellPer1kPaise: 12900,
    minRetailFloorPer1kPaise: 1200,
    minQty: 10,
    maxQty: 5000,
    refillProtected: false,
    goalKeywords: ['comments', 'hq', 'natural', 'youtube'],
  },
  {
    id: 8924,
    platform: 'YouTube',
    name: 'Non-Drop Subscribers',
    tag: '30-Day Refill',
    apiPer1kPaise: 171370,
    sellPer1kPaise: 299900,
    minRetailFloorPer1kPaise: 1200,
    minQty: 50,
    maxQty: 10000,
    refillProtected: true,
    goalKeywords: ['subscribers', 'subs', 'channel', 'non-drop', 'youtube'],
  },

  // Telegram (9)
  {
    id: 7526,
    platform: 'Telegram',
    name: 'Channel Members',
    tag: 'Non-Drop · Fast',
    apiPer1kPaise: 2248,
    sellPer1kPaise: 3900,
    minRetailFloorPer1kPaise: 1200,
    minQty: 50,
    maxQty: 50000,
    refillProtected: true,
    goalKeywords: ['members', 'channel', 'subscribers', 'telegram'],
  },
  {
    id: 8589,
    platform: 'Telegram',
    name: '30-Day Refill Channel Members',
    tag: '30-Day Refill',
    apiPer1kPaise: 1825,
    sellPer1kPaise: 3200,
    minRetailFloorPer1kPaise: 1200,
    minQty: 50,
    maxQty: 50000,
    refillProtected: true,
    goalKeywords: ['members', 'channel', '30-day', 'refill', 'telegram'],
  },
  {
    id: 8590,
    platform: 'Telegram',
    name: '90-Day Refill Channel Members',
    tag: '90-Day Refill',
    apiPer1kPaise: 2000,
    sellPer1kPaise: 3500,
    minRetailFloorPer1kPaise: 1200,
    minQty: 50,
    maxQty: 50000,
    refillProtected: true,
    goalKeywords: ['members', 'channel', '90-day', 'refill', 'telegram'],
  },
  {
    id: 6170,
    platform: 'Telegram',
    name: 'High-Speed Non-Drop Members',
    tag: '100K/Day · 30d',
    apiPer1kPaise: 5655,
    sellPer1kPaise: 9900,
    minRetailFloorPer1kPaise: 1200,
    minQty: 50,
    maxQty: 100000,
    refillProtected: true,
    goalKeywords: ['members', 'high-speed', 'non-drop', 'channel', 'telegram'],
  },
  {
    id: 9065,
    platform: 'Telegram',
    name: 'Premium Account Members',
    tag: 'Telegram Premium',
    apiPer1kPaise: 11940,
    sellPer1kPaise: 20900,
    minRetailFloorPer1kPaise: 1200,
    minQty: 50,
    maxQty: 25000,
    refillProtected: true,
    goalKeywords: ['members', 'premium', 'boost', 'channel', 'telegram'],
  },
  {
    id: 5642,
    platform: 'Telegram',
    name: 'Post Views (Single Post)',
    tag: 'Ultra Fast',
    apiPer1kPaise: 17,
    sellPer1kPaise: 900,
    minRetailFloorPer1kPaise: 900,
    minQty: 100,
    maxQty: 200000,
    refillProtected: false,
    goalKeywords: ['views', 'post', 'fast', 'telegram'],
  },
  {
    id: 8005,
    platform: 'Telegram',
    name: 'Auto Views (Last 5 Posts)',
    tag: '0-5 Min Start',
    apiPer1kPaise: 180,
    sellPer1kPaise: 1200,
    minRetailFloorPer1kPaise: 1200,
    minQty: 100,
    maxQty: 100000,
    refillProtected: false,
    goalKeywords: ['views', 'auto', 'posts', 'telegram'],
  },
  {
    id: 9110,
    platform: 'Telegram',
    name: 'Story Views (Worldwide)',
    tag: '1-Min Complete',
    apiPer1kPaise: 240,
    sellPer1kPaise: 1200,
    minRetailFloorPer1kPaise: 1200,
    minQty: 100,
    maxQty: 50000,
    refillProtected: false,
    goalKeywords: ['story', 'views', 'telegram'],
  },
  {
    id: 2517,
    platform: 'Telegram',
    name: 'Positive Post Reactions',
    tag: 'Instant · Mix',
    apiPer1kPaise: 112,
    sellPer1kPaise: 1200,
    minRetailFloorPer1kPaise: 1200,
    minQty: 50,
    maxQty: 50000,
    refillProtected: false,
    goalKeywords: ['reactions', 'emoji', 'post', 'telegram'],
  },

  // WhatsApp (6)
  {
    id: 2679,
    platform: 'WhatsApp',
    name: 'Budget Global Channel Members',
    tag: 'HQ · Fast',
    apiPer1kPaise: 9655,
    sellPer1kPaise: 16900,
    minRetailFloorPer1kPaise: 1200,
    minQty: 50,
    maxQty: 25000,
    refillProtected: false,
    goalKeywords: ['members', 'budget', 'global', 'channel', 'whatsapp'],
  },
  {
    id: 8447,
    platform: 'WhatsApp',
    name: 'Channel Members (Global)',
    tag: 'Real · Safe',
    apiPer1kPaise: 18170,
    sellPer1kPaise: 31500,
    minRetailFloorPer1kPaise: 1200,
    minQty: 50,
    maxQty: 25000,
    refillProtected: true,
    goalKeywords: ['members', 'followers', 'channel', 'whatsapp'],
  },
  {
    id: 1703,
    platform: 'WhatsApp',
    name: 'USA Channel Members',
    tag: 'USA Targeted',
    apiPer1kPaise: 10570,
    sellPer1kPaise: 18500,
    minRetailFloorPer1kPaise: 1200,
    minQty: 50,
    maxQty: 25000,
    refillProtected: true,
    goalKeywords: ['members', 'usa', 'targeted', 'channel', 'whatsapp'],
  },
  {
    id: 1702,
    platform: 'WhatsApp',
    name: 'Indian Channel Members',
    tag: 'India Targeted',
    apiPer1kPaise: 41085,
    sellPer1kPaise: 71900,
    minRetailFloorPer1kPaise: 1200,
    minQty: 50,
    maxQty: 25000,
    refillProtected: true,
    goalKeywords: ['members', 'indian', 'india', 'channel', 'whatsapp'],
  },
  {
    id: 8463,
    platform: 'WhatsApp',
    name: 'Channel Post Reactions',
    tag: 'Emoji Mix · Fast',
    apiPer1kPaise: 11723,
    sellPer1kPaise: 19900,
    minRetailFloorPer1kPaise: 1200,
    minQty: 50,
    maxQty: 25000,
    refillProtected: false,
    goalKeywords: ['reactions', 'post', 'emoji', 'whatsapp'],
  },
  {
    id: 8458,
    platform: 'WhatsApp',
    name: 'Channel Poll Votes (Option A)',
    tag: 'HQ · Non-Drop',
    apiPer1kPaise: 48510,
    sellPer1kPaise: 84900,
    minRetailFloorPer1kPaise: 1200,
    minQty: 20,
    maxQty: 10000,
    refillProtected: true,
    goalKeywords: ['poll', 'votes', 'channel', 'whatsapp'],
  },

  // Facebook (6)
  {
    id: 5773,
    platform: 'Facebook',
    name: 'Post Likes',
    tag: 'Instant Start',
    apiPer1kPaise: 1293,
    sellPer1kPaise: 2400,
    minRetailFloorPer1kPaise: 1200,
    minQty: 50,
    maxQty: 50000,
    refillProtected: false,
    goalKeywords: ['likes', 'post', 'facebook'],
  },
  {
    id: 4936,
    platform: 'Facebook',
    name: 'Page & Profile Followers',
    tag: 'Fast · Stable',
    apiPer1kPaise: 1509,
    sellPer1kPaise: 2800,
    minRetailFloorPer1kPaise: 1200,
    minQty: 50,
    maxQty: 50000,
    refillProtected: true,
    goalKeywords: ['followers', 'page', 'profile', 'facebook'],
  },
  {
    id: 8008,
    platform: 'Facebook',
    name: 'Lifetime Non-Drop Followers',
    tag: 'Lifetime Refill',
    apiPer1kPaise: 3940,
    sellPer1kPaise: 6900,
    minRetailFloorPer1kPaise: 1200,
    minQty: 50,
    maxQty: 50000,
    refillProtected: true,
    goalKeywords: ['followers', 'lifetime', 'non-drop', 'facebook'],
  },
  {
    id: 9133,
    platform: 'Facebook',
    name: 'Video & Reel Views',
    tag: '30-Day Refill',
    apiPer1kPaise: 205,
    sellPer1kPaise: 1200,
    minRetailFloorPer1kPaise: 1200,
    minQty: 100,
    maxQty: 100000,
    refillProtected: true,
    goalKeywords: ['views', 'video', 'reel', 'facebook'],
  },
  {
    id: 8598,
    platform: 'Facebook',
    name: 'Lifetime Non-Drop Reel Views',
    tag: 'Lifetime Refill',
    apiPer1kPaise: 420,
    sellPer1kPaise: 1400,
    minRetailFloorPer1kPaise: 1200,
    minQty: 100,
    maxQty: 100000,
    refillProtected: true,
    goalKeywords: ['views', 'reel', 'lifetime', 'non-drop', 'facebook'],
  },
  {
    id: 8711,
    platform: 'Facebook',
    name: 'Monetizable Video Views',
    tag: '3-Sec · Safe',
    apiPer1kPaise: 1085,
    sellPer1kPaise: 1900,
    minRetailFloorPer1kPaise: 1200,
    minQty: 100,
    maxQty: 100000,
    refillProtected: true,
    goalKeywords: ['views', 'monetizable', 'video', 'facebook'],
  },

  // X (5)
  {
    id: 6506,
    platform: 'X',
    name: 'Post Views & Reach Boost',
    tag: 'Instant · Fast',
    apiPer1kPaise: 62,
    sellPer1kPaise: 1200,
    minRetailFloorPer1kPaise: 1200,
    minQty: 100,
    maxQty: 100000,
    refillProtected: false,
    goalKeywords: ['views', 'impressions', 'reach', 'x', 'twitter'],
  },
  {
    id: 9001,
    platform: 'X',
    name: 'Video Views (30-Day Refill)',
    tag: 'Super Instant',
    apiPer1kPaise: 180,
    sellPer1kPaise: 1200,
    minRetailFloorPer1kPaise: 1200,
    minQty: 100,
    maxQty: 100000,
    refillProtected: true,
    goalKeywords: ['views', 'video', 'refill', 'x', 'twitter'],
  },
  {
    id: 6547,
    platform: 'X',
    name: 'Post Likes (High Speed)',
    tag: 'Instant Start',
    apiPer1kPaise: 22226,
    sellPer1kPaise: 37900,
    minRetailFloorPer1kPaise: 1200,
    minQty: 50,
    maxQty: 25000,
    refillProtected: false,
    goalKeywords: ['likes', 'post', 'x', 'twitter'],
  },
  {
    id: 6549,
    platform: 'X',
    name: 'Post Retweets (High Speed)',
    tag: 'Instant Start',
    apiPer1kPaise: 22800,
    sellPer1kPaise: 39900,
    minRetailFloorPer1kPaise: 1200,
    minQty: 50,
    maxQty: 25000,
    refillProtected: false,
    goalKeywords: ['retweets', 'reposts', 'shares', 'x', 'twitter'],
  },
  {
    id: 8207,
    platform: 'X',
    name: 'Profile Followers (Stable)',
    tag: 'High Quality',
    apiPer1kPaise: 75931,
    sellPer1kPaise: 129000,
    minRetailFloorPer1kPaise: 1200,
    minQty: 50,
    maxQty: 25000,
    refillProtected: true,
    goalKeywords: ['followers', 'profile', 'stable', 'x', 'twitter'],
  },
];

export const CURATED_SERVICES: CuratedService[] = RAW_CURATED_SERVICES.map((svc) => {
  const smart = calculateSmart3TierRetail(svc.apiPer1kPaise);
  const floorWhole = Math.max(
    300,
    Math.ceil(computeMinProfitFloorPaise(svc.apiPer1kPaise) / 100) * 100,
  );
  return {
    ...svc,
    sellPer1kPaise: smart.retailPer1kPaise,
    minRetailFloorPer1kPaise: floorWhole,
  };
});

export function getServiceById(id: number): CuratedService | undefined {
  return CURATED_SERVICES.find((s) => s.id === id);
}

export function detectPlatformFromUrl(input: string): Platform | null {
  const value = input.trim().toLowerCase();
  if (!value) return null;
  if (/(^|\/\/|\.)(instagram\.com|instagr\.am)\b/.test(value)) return 'Instagram';
  if (/(^|\/\/|\.)(youtube\.com|youtu\.be|m\.youtube\.com)\b/.test(value)) return 'YouTube';
  if (/(^|\/\/|\.)(t\.me|telegram\.me|telegram\.org)\b/.test(value)) return 'Telegram';
  if (/(^|\/\/|\.)(whatsapp\.com|wa\.me|chat\.whatsapp\.com)\b/.test(value)) return 'WhatsApp';
  if (/(^|\/\/|\.)(facebook\.com|fb\.watch|fb\.com|m\.facebook\.com)\b/.test(value)) return 'Facebook';
  if (/(^|\/\/|\.)(x\.com|twitter\.com|mobile\.twitter\.com)\b/.test(value)) return 'X';
  if (/(^|\/\/|\.)(snapchat\.com|t\.snapchat\.com)\b/.test(value)) return 'Snapchat';
  if (/(^|\/\/|\.)(spotify\.com|open\.spotify\.com)\b/.test(value)) return 'Spotify';
  if (/(^|\/\/|\.)(threads\.net|threads\.com)\b/.test(value)) return 'Threads';
  if (/(^|\/\/|\.)(linkedin\.com|lnkd\.in)\b/.test(value)) return 'LinkedIn';
  if (/(^|\/\/|\.)(tiktok\.com|vm\.tiktok\.com)\b/.test(value)) return 'TikTok';
  if (/(^|\/\/|\.)(discord\.gg|discord\.com)\b/.test(value)) return 'Discord';
  if (/(^|\/\/|\.)(twitch\.tv)\b/.test(value)) return 'Twitch';
  if (/(^|\/\/|\.)(pinterest\.com|pin\.it)\b/.test(value)) return 'Pinterest';
  return null;
}

const PLATFORM_DOMAIN_RULES: Record<string, { pattern: RegExp; hint: string }> = {
  Instagram: { pattern: /(^|\.)(instagram\.com|instagr\.am)$/, hint: 'instagram.com' },
  Facebook: { pattern: /(^|\.)(facebook\.com|fb\.com|fb\.watch)$/, hint: 'facebook.com' },
  YouTube: { pattern: /(^|\.)(youtube\.com|youtu\.be)$/, hint: 'youtube.com' },
  Telegram: { pattern: /(^|\.)(t\.me|telegram\.me|telegram\.org)$/, hint: 't.me' },
  WhatsApp: { pattern: /(^|\.)(whatsapp\.com|wa\.me)$/, hint: 'whatsapp.com' },
  X: { pattern: /(^|\.)(x\.com|twitter\.com)$/, hint: 'x.com' },
  Spotify: { pattern: /(^|\.)(spotify\.com|open\.spotify\.com)$/, hint: 'open.spotify.com' },
  Snapchat: { pattern: /(^|\.)(snapchat\.com)$/, hint: 'snapchat.com' },
  Threads: { pattern: /(^|\.)(threads\.net|threads\.com)$/, hint: 'threads.net' },
  LinkedIn: { pattern: /(^|\.)(linkedin\.com|lnkd\.in)$/, hint: 'linkedin.com' },
  TikTok: { pattern: /(^|\.)(tiktok\.com)$/, hint: 'tiktok.com' },
  Discord: { pattern: /(^|\.)(discord\.gg|discord\.com)$/, hint: 'discord.gg' },
  Twitch: { pattern: /(^|\.)(twitch\.tv)$/, hint: 'twitch.tv' },
  Pinterest: { pattern: /(^|\.)(pinterest\.com|pin\.it)$/, hint: 'pinterest.com' },
};

export type ServiceLinkType =
  | 'ig_reel_only'
  | 'ig_post_only'
  | 'ig_reel_or_post'
  | 'ig_story'
  | 'ig_profile'
  | 'yt_shorts'
  | 'yt_video'
  | 'yt_channel'
  | 'fb_reel'
  | 'fb_post'
  | 'fb_page'
  | 'tg_channel'
  | 'tg_post'
  | 'x_tweet'
  | 'x_profile'
  | 'wa_channel'
  | 'generic_platform';

export interface LinkTypeMeta {
  linkType: ServiceLinkType;
  badgeLabel: string;
  shortLabel: string;
  acceptedFormatHint: string;
  exampleUrl: string;
  badgeTone: 'coral' | 'emerald' | 'indigo' | 'amber' | 'slate';
}

export const LINK_TYPE_META: Record<ServiceLinkType, LinkTypeMeta> = {
  ig_reel_only: {
    linkType: 'ig_reel_only',
    badgeLabel: 'Reel Only (/reel/)',
    shortLabel: 'Instagram Reel',
    acceptedFormatHint:
      'Accepts Instagram REEL links only: instagram.com/reel/... — Photo posts (/p/) will not work here.',
    exampleUrl: 'https://www.instagram.com/reel/...',
    badgeTone: 'coral',
  },
  ig_post_only: {
    linkType: 'ig_post_only',
    badgeLabel: 'Post / Photo (/p/)',
    shortLabel: 'Instagram Post / Photo',
    acceptedFormatHint:
      'Accepts Instagram PHOTO / POST links only: instagram.com/p/... — Reel links (/reel/) need a Reel service.',
    exampleUrl: 'https://www.instagram.com/p/...',
    badgeTone: 'indigo',
  },
  ig_reel_or_post: {
    linkType: 'ig_reel_or_post',
    badgeLabel: 'Reel or Post (/reel/ · /p/)',
    shortLabel: 'Instagram Reel or Post',
    acceptedFormatHint:
      'Accepts Instagram Reel or Photo Post links: instagram.com/reel/... or instagram.com/p/... — Profile links will not work.',
    exampleUrl: 'https://www.instagram.com/reel/...',
    badgeTone: 'emerald',
  },
  ig_story: {
    linkType: 'ig_story',
    badgeLabel: 'Story / Profile',
    shortLabel: 'Instagram Story',
    acceptedFormatHint:
      'Accepts Instagram Story or Profile links: instagram.com/stories/username/... or @username — Post/Reel links will not work.',
    exampleUrl: 'https://www.instagram.com/stories/username/...',
    badgeTone: 'amber',
  },
  ig_profile: {
    linkType: 'ig_profile',
    badgeLabel: 'Profile Link',
    shortLabel: 'Instagram Profile',
    acceptedFormatHint:
      'Accepts Instagram Profile links or @username only: instagram.com/username — Post or Reel links will not work.',
    exampleUrl: 'https://www.instagram.com/username/',
    badgeTone: 'emerald',
  },
  yt_shorts: {
    linkType: 'yt_shorts',
    badgeLabel: 'Shorts Only (/shorts/)',
    shortLabel: 'YouTube Shorts',
    acceptedFormatHint:
      'Accepts YouTube SHORTS links only: youtube.com/shorts/... — Standard videos (watch?v=) need a Video service.',
    exampleUrl: 'https://www.youtube.com/shorts/...',
    badgeTone: 'coral',
  },
  yt_video: {
    linkType: 'yt_video',
    badgeLabel: 'Video Link (watch?v=)',
    shortLabel: 'YouTube Video',
    acceptedFormatHint:
      'Accepts YouTube Video links: youtube.com/watch?v=... or youtu.be/... — Shorts (/shorts/) and Channel links need their own service.',
    exampleUrl: 'https://www.youtube.com/watch?v=...',
    badgeTone: 'indigo',
  },
  yt_channel: {
    linkType: 'yt_channel',
    badgeLabel: 'Channel Link',
    shortLabel: 'YouTube Channel',
    acceptedFormatHint:
      'Accepts YouTube Channel links only: youtube.com/@handle or youtube.com/channel/... — Video links will not work.',
    exampleUrl: 'https://www.youtube.com/@channel',
    badgeTone: 'emerald',
  },
  fb_reel: {
    linkType: 'fb_reel',
    badgeLabel: 'FB Reel (/reel/)',
    shortLabel: 'Facebook Reel',
    acceptedFormatHint:
      'Accepts Facebook REEL links only: facebook.com/reel/... or fb.watch/... — Page links will not work here.',
    exampleUrl: 'https://www.facebook.com/reel/...',
    badgeTone: 'coral',
  },
  fb_post: {
    linkType: 'fb_post',
    badgeLabel: 'FB Post / Video',
    shortLabel: 'Facebook Post / Video',
    acceptedFormatHint:
      'Accepts Facebook Post, Video, or Reel links: facebook.com/.../posts/... or /videos/... — Bare page links will not work.',
    exampleUrl: 'https://www.facebook.com/watch/?v=...',
    badgeTone: 'indigo',
  },
  fb_page: {
    linkType: 'fb_page',
    badgeLabel: 'Page / Profile Link',
    shortLabel: 'Facebook Page / Profile',
    acceptedFormatHint:
      'Accepts Facebook Page or Profile links only: facebook.com/yourpage — Single Reel or Post links will not work.',
    exampleUrl: 'https://www.facebook.com/yourpage',
    badgeTone: 'emerald',
  },
  tg_channel: {
    linkType: 'tg_channel',
    badgeLabel: 'Channel Link (t.me/name)',
    shortLabel: 'Telegram Channel',
    acceptedFormatHint:
      'Accepts Telegram Channel links or @handle: t.me/yourchannel — Single post links (/123) will not work for channel members.',
    exampleUrl: 'https://t.me/yourchannel',
    badgeTone: 'emerald',
  },
  tg_post: {
    linkType: 'tg_post',
    badgeLabel: 'Post Link (t.me/name/123)',
    shortLabel: 'Telegram Post',
    acceptedFormatHint:
      'Accepts direct Telegram POST links with message ID: t.me/yourchannel/123 — Bare channel links will not work here.',
    exampleUrl: 'https://t.me/yourchannel/123',
    badgeTone: 'indigo',
  },
  x_tweet: {
    linkType: 'x_tweet',
    badgeLabel: 'Post Link (/status/)',
    shortLabel: 'X (Twitter) Post',
    acceptedFormatHint:
      'Accepts X (Twitter) POST links only: x.com/username/status/123456 — Profile links will not work here.',
    exampleUrl: 'https://x.com/username/status/123456',
    badgeTone: 'indigo',
  },
  x_profile: {
    linkType: 'x_profile',
    badgeLabel: 'Profile Link',
    shortLabel: 'X (Twitter) Profile',
    acceptedFormatHint:
      'Accepts X (Twitter) Profile links or @username only: x.com/username — Single post links will not work.',
    exampleUrl: 'https://x.com/username',
    badgeTone: 'emerald',
  },
  wa_channel: {
    linkType: 'wa_channel',
    badgeLabel: 'WhatsApp Channel',
    shortLabel: 'WhatsApp Channel',
    acceptedFormatHint:
      'Accepts public WhatsApp Channel links: whatsapp.com/channel/...',
    exampleUrl: 'https://whatsapp.com/channel/...',
    badgeTone: 'emerald',
  },
  generic_platform: {
    linkType: 'generic_platform',
    badgeLabel: 'Public Link',
    shortLabel: 'Public Link',
    acceptedFormatHint: 'Paste the exact public link for this platform (must be set to Public).',
    exampleUrl: 'https://...',
    badgeTone: 'slate',
  },
};

export function getLinkTypeMeta(linkType?: ServiceLinkType | null): LinkTypeMeta {
  if (linkType && LINK_TYPE_META[linkType]) {
    return LINK_TYPE_META[linkType];
  }
  return LINK_TYPE_META.generic_platform;
}

export function deriveServiceLinkType(
  platform: Platform,
  subCategory?: string | null,
  serviceName?: string | null,
  tag?: string | null,
): ServiceLinkType {
  const sub = String(subCategory ?? '').trim().toLowerCase();
  const name = String(serviceName ?? '').trim().toLowerCase();
  const tagText = String(tag ?? '').trim().toLowerCase();
  const ctx = `${sub} ${name} ${tagText}`.trim();

  if (platform === 'Instagram') {
    if (sub === 'story views' || /\b(story|stories)\b/.test(ctx)) {
      return 'ig_story';
    }
    const isReachImpressionsExplore =
      /\b(reach|impressions?|explore|profile\s*visits?|insights?)\b/.test(ctx);
    const isStrictlyProfileFollower =
      sub === 'followers' ||
      sub === 'broadcast channel' ||
      (/\b(followers?|broadcast|account)\b/.test(ctx) &&
        !isReachImpressionsExplore &&
        !/\b(post|reel|reels|video|likes?|views?|comments?|saves?|shares?)\b/.test(ctx)) ||
      (/\bprofile\b/.test(ctx) &&
        !/\bprofile\s*visits?\b/.test(ctx) &&
        !isReachImpressionsExplore &&
        !/\b(post|reel|reels|video|likes?|views?|comments?|saves?|shares?)\b/.test(ctx));

    if (isStrictlyProfileFollower) {
      return 'ig_profile';
    }

    // Reach / Impressions / Profile Visits / Explore work on BOTH /reel/ and /p/ posts — NEVER ig_reel_only
    if (isReachImpressionsExplore) {
      return 'ig_reel_or_post';
    }

    const mentionsReel = /\b(reel|reels|igtv|video\s*views?)\b/.test(ctx);
    const mentionsPost = /\b(post|posts|photo|photos|carousel|picture|image)\b/.test(ctx);
    if (mentionsReel && !mentionsPost) {
      return 'ig_reel_only';
    }
    if (mentionsPost && !mentionsReel) {
      return 'ig_post_only';
    }
    return 'ig_reel_or_post';
  }

  if (platform === 'YouTube') {
    if (
      sub === 'subscribers' ||
      (/\b(subscribers?|subs|channel)\b/.test(ctx) &&
        !/\b(views?|likes?|shorts?|video|watch\s*time|live|comments?)\b/.test(ctx))
    ) {
      return 'yt_channel';
    }
    if (sub === 'shorts' || /\bshorts?\b/.test(ctx)) {
      return 'yt_shorts';
    }
    return 'yt_video';
  }

  if (platform === 'Facebook') {
    if (
      sub === 'followers' ||
      (/\b(followers?|page\s*likes?|page\s*followers?|profile)\b/.test(ctx) &&
        !/\b(post|reel|reels|video|views?|comments?|shares?)\b/.test(ctx))
    ) {
      return 'fb_page';
    }
    const mentionsReel = /\b(reel|reels)\b/.test(ctx);
    const mentionsVideoOrPost = /\b(video|post|posts|photo|watch|monetiz)\b/.test(ctx);
    if (mentionsReel && !mentionsVideoOrPost) {
      return 'fb_reel';
    }
    return 'fb_post';
  }

  if (platform === 'Telegram') {
    if (
      sub === 'members' ||
      sub === 'subscribers' ||
      /\b(members?|subscribers?|auto\s*views?|last\s*\d+|story|stories)\b/.test(ctx)
    ) {
      return 'tg_channel';
    }
    return 'tg_post';
  }

  if (platform === 'X') {
    if (
      sub === 'followers' ||
      (/\bfollowers?\b/.test(ctx) && !/\b(likes?|views?|retweets?|reposts?|post|tweet|video)\b/.test(ctx))
    ) {
      return 'x_profile';
    }
    return 'x_tweet';
  }

  if (platform === 'WhatsApp') {
    return 'wa_channel';
  }

  return 'generic_platform';
}

export const inferServiceLinkType = deriveServiceLinkType;

export function detectUrlLinkType(
  rawLink: string,
  fallbackPlatform?: Platform | null,
): { platform: Platform | null; linkType: ServiceLinkType | null } {
  const raw = String(rawLink ?? '').trim();
  if (!raw) return { platform: null, linkType: null };

  if (/^@[a-zA-Z0-9._-]{2,40}$/.test(raw)) {
    if (fallbackPlatform === 'Instagram') return { platform: 'Instagram', linkType: 'ig_profile' };
    if (fallbackPlatform === 'Telegram') return { platform: 'Telegram', linkType: 'tg_channel' };
    if (fallbackPlatform === 'X') return { platform: 'X', linkType: 'x_profile' };
    return { platform: fallbackPlatform ?? null, linkType: null };
  }

  const normalized = normalizeTargetLink(raw);
  if (!normalized || !/^https?:\/\//i.test(normalized)) {
    return { platform: detectPlatformFromUrl(raw), linkType: null };
  }

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return { platform: detectPlatformFromUrl(raw), linkType: null };
  }

  const platform = detectPlatformFromUrl(normalized);
  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname || '/';

  if (platform === 'Instagram') {
    if (/^\/(reel|reels|tv)\/[^/]+/i.test(path)) return { platform, linkType: 'ig_reel_only' };
    if (/^\/p\/[^/]+/i.test(path)) return { platform, linkType: 'ig_post_only' };
    if (/^\/stories\/[^/]+/i.test(path)) return { platform, linkType: 'ig_story' };
    if (/^\/share\/[^/]+/i.test(path)) return { platform, linkType: 'ig_reel_or_post' };
    if (!/^\/?(explore|accounts|direct|reels|p|reel|tv)?\/?$/i.test(path)) {
      return { platform, linkType: 'ig_profile' };
    }
    return { platform, linkType: null };
  }

  if (platform === 'YouTube') {
    if (/^\/shorts\/[^/]+/i.test(path)) return { platform, linkType: 'yt_shorts' };
    const isShortHost = host === 'youtu.be' && path.replace(/^\/+/, '').length >= 4;
    const isWatch = /^\/watch\/?$/i.test(path) && Boolean(parsed.searchParams.get('v'));
    const isOtherVideo = /^\/(live|embed|v)\/[^/]+/i.test(path);
    if (isShortHost || isWatch || isOtherVideo) return { platform, linkType: 'yt_video' };
    if (/^\/(@[^/]+|channel\/[^/]+|c\/[^/]+|user\/[^/]+)/i.test(path)) {
      return { platform, linkType: 'yt_channel' };
    }
    return { platform, linkType: null };
  }

  if (platform === 'Facebook') {
    if (/^\/reel\/[^/]+/i.test(path) || /(^|\.)fb\.watch$/i.test(host)) {
      return { platform, linkType: 'fb_reel' };
    }
    if (
      /\/(posts|videos|watch|permalink\.php|photo|story\.php|share)\b/i.test(path) ||
      Boolean(parsed.searchParams.get('v')) ||
      Boolean(parsed.searchParams.get('story_fbid'))
    ) {
      return { platform, linkType: 'fb_post' };
    }
    if (!/^\/?$/i.test(path)) {
      return { platform, linkType: 'fb_page' };
    }
    return { platform, linkType: null };
  }

  if (platform === 'Telegram') {
    if (/^\/(?:c\/\d+|[a-zA-Z0-9_]+)\/\d+\/?$/i.test(path)) {
      return { platform, linkType: 'tg_post' };
    }
    if (!/^\/?$/i.test(path)) {
      return { platform, linkType: 'tg_channel' };
    }
    return { platform, linkType: null };
  }

  if (platform === 'X') {
    if (/\/status\/\d+/i.test(path)) return { platform, linkType: 'x_tweet' };
    if (!/^\/?(home|explore|notifications|messages|search)?\/?$/i.test(path)) {
      return { platform, linkType: 'x_profile' };
    }
    return { platform, linkType: null };
  }

  if (platform === 'WhatsApp') {
    return { platform, linkType: 'wa_channel' };
  }

  return { platform, linkType: platform ? 'generic_platform' : null };
}

export function isLinkTypeCompatible(
  serviceLinkType: ServiceLinkType,
  urlLinkType: ServiceLinkType,
): boolean {
  if (serviceLinkType === urlLinkType) return true;
  if (serviceLinkType === 'ig_reel_or_post') {
    return urlLinkType === 'ig_reel_only' || urlLinkType === 'ig_post_only' || urlLinkType === 'ig_reel_or_post';
  }
  if (serviceLinkType === 'ig_story') {
    return urlLinkType === 'ig_story' || urlLinkType === 'ig_profile';
  }
  if (serviceLinkType === 'fb_post') {
    return urlLinkType === 'fb_post' || urlLinkType === 'fb_reel';
  }
  if (serviceLinkType === 'generic_platform') {
    return true;
  }
  return false;
}

export function findBestMatchingServiceForLink<
  T extends {
    id: number;
    platform: Platform;
    subCategory?: ServiceSubCategory;
    linkType?: ServiceLinkType;
    name: string;
    tag?: string;
    hidden?: boolean;
    refillProtected?: boolean;
    isCustom?: boolean;
    effectiveSellPer1kPaise?: number;
    sellPer1kPaise?: number;
  },
>(rawLink: string, services: T[], excludeServiceId?: number | null): T | null {
  const detected = detectUrlLinkType(rawLink);
  if (!detected.platform) return null;

  const active = services.filter(
    (svc) => !svc.hidden && svc.platform === detected.platform && svc.id !== excludeServiceId,
  );
  if (active.length === 0) return null;

  const scored = active
    .map((svc) => {
      const svcLinkType =
        svc.linkType ?? deriveServiceLinkType(svc.platform, svc.subCategory, svc.name, svc.tag);
      let score = 0;
      if (detected.linkType) {
        if (svcLinkType === detected.linkType) {
          score += 100;
        } else if (isLinkTypeCompatible(svcLinkType, detected.linkType)) {
          score += 65;
        } else {
          return { svc, score: -1 };
        }
      } else {
        score += 20;
      }
      if (!svc.isCustom) score += 15;
      if (svc.refillProtected) score += 10;
      const rate = svc.effectiveSellPer1kPaise ?? svc.sellPer1kPaise ?? 999999;
      score += Math.max(0, 10 - Math.floor(rate / 5000));
      return { svc, score };
    })
    .filter((entry) => entry.score > 0);

  if (scored.length === 0) return null;
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const rateA = a.svc.effectiveSellPer1kPaise ?? a.svc.sellPer1kPaise ?? 999999;
    const rateB = b.svc.effectiveSellPer1kPaise ?? b.svc.sellPer1kPaise ?? 999999;
    return rateA - rateB;
  });
  return scored[0].svc;
}

export function supportsUsernameOrderLink(
  platform: Platform,
  subCategory?: string | null,
  serviceName?: string | null,
  linkType?: ServiceLinkType | null,
): boolean {
  const resolved = linkType ?? deriveServiceLinkType(platform, subCategory, serviceName);
  return (
    resolved === 'ig_profile' ||
    resolved === 'ig_story' ||
    resolved === 'tg_channel' ||
    resolved === 'x_profile'
  );
}

export type OrderLinkValidationReason =
  | 'INVALID_URL'
  | 'WRONG_PLATFORM'
  | 'WRONG_LINK_TYPE';

export type OrderLinkValidationResult =
  | {
      ok: true;
      normalizedLink: string;
      convertedFromUsername?: boolean;
      expectedLinkType?: ServiceLinkType;
      detectedLinkType?: ServiceLinkType | null;
    }
  | {
      ok: false;
      detectedPlatform: Platform | null;
      reasonCode?: OrderLinkValidationReason;
      expectedLinkType?: ServiceLinkType;
      detectedLinkType?: ServiceLinkType | null;
      error: string;
    };

function validateLinkTypeForService(params: {
  parsed: URL;
  platform: Platform;
  subCategory?: string | null;
  serviceName?: string | null;
  linkType?: ServiceLinkType | null;
}):
  | { ok: true; expectedLinkType: ServiceLinkType; detectedLinkType: ServiceLinkType | null }
  | {
      ok: false;
      expectedLinkType: ServiceLinkType;
      detectedLinkType: ServiceLinkType | null;
      error: string;
    } {
  const { parsed, platform } = params;
  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname || '/';
  const expectedLinkType =
    params.linkType ?? deriveServiceLinkType(platform, params.subCategory, params.serviceName);
  const detected = detectUrlLinkType(parsed.toString(), platform);
  const detectedLinkType = detected.linkType;

  if (platform === 'Instagram') {
    const isReelPath = /^\/(reel|reels|tv)\/[^/]+/i.test(path);
    const isPostPath = /^\/p\/[^/]+/i.test(path);
    const isSharePath = /^\/share\/[^/]+/i.test(path);
    const isStoriesPath = /^\/stories\/[^/]+/i.test(path);
    const isChannelPath = /^\/(channel|j)\/[^/]+/i.test(path);
    const isRootOrExplore = /^\/?(explore|accounts|direct|reels|p|reel|tv)?\/?$/i.test(path);

    if (expectedLinkType === 'ig_story') {
      if (isReelPath || isPostPath || isSharePath || isRootOrExplore) {
        return {
          ok: false,
          expectedLinkType,
          detectedLinkType,
          error:
            'Story Views need an Instagram Story or Profile link (e.g. instagram.com/stories/username/... or @username), not a Post or Reel link.',
        };
      }
      return { ok: true, expectedLinkType, detectedLinkType };
    }

    if (expectedLinkType === 'ig_profile') {
      if (isReelPath || isPostPath || isSharePath || isStoriesPath || isChannelPath || isRootOrExplore) {
        return {
          ok: false,
          expectedLinkType,
          detectedLinkType,
          error:
            'Followers services need an Instagram Profile link (e.g. instagram.com/username or @username), not a single Post or Reel link.',
        };
      }
      return { ok: true, expectedLinkType, detectedLinkType };
    }

    if (expectedLinkType === 'ig_reel_only') {
      if (isPostPath) {
        return {
          ok: false,
          expectedLinkType,
          detectedLinkType: 'ig_post_only',
          error:
            'This is a Reel-Only service (/reel/). You pasted a Photo Post link (/p/) — tap "Switch to Matching Service" or paste a /reel/ link.',
        };
      }
      if (!isReelPath && !isSharePath) {
        return {
          ok: false,
          expectedLinkType,
          detectedLinkType,
          error:
            'This service accepts Instagram REEL links only (instagram.com/reel/...), not a Profile or Photo Post link.',
        };
      }
      return { ok: true, expectedLinkType, detectedLinkType };
    }

    if (expectedLinkType === 'ig_post_only') {
      if (isReelPath) {
        return {
          ok: false,
          expectedLinkType,
          detectedLinkType: 'ig_reel_only',
          error:
            'This is a Photo Post service (/p/). You pasted a Reel link (/reel/) — tap "Switch to Matching Service" or paste a /p/ photo link.',
        };
      }
      if (!isPostPath && !isSharePath) {
        return {
          ok: false,
          expectedLinkType,
          detectedLinkType,
          error:
            'This service accepts Instagram Photo Post links only (instagram.com/p/...), not a Profile or Reel link.',
        };
      }
      return { ok: true, expectedLinkType, detectedLinkType };
    }

    if (expectedLinkType === 'ig_reel_or_post') {
      if (!isReelPath && !isPostPath && !isSharePath) {
        return {
          ok: false,
          expectedLinkType,
          detectedLinkType,
          error:
            'This service needs a direct Instagram Post or Reel link (e.g. instagram.com/reel/... or /p/...), not a profile link.',
        };
      }
      return { ok: true, expectedLinkType, detectedLinkType };
    }

    return { ok: true, expectedLinkType, detectedLinkType };
  }

  if (platform === 'YouTube') {
    const isShortsPath = /^\/shorts\/[^/]+/i.test(path);
    const isShortHostVideo = host === 'youtu.be' && path.replace(/^\/+/, '').length >= 4;
    const isWatchVideo = /^\/watch\/?$/i.test(path) && Boolean(parsed.searchParams.get('v'));
    const isOtherVideoPath = /^\/(live|embed|v)\/[^/]+/i.test(path);
    const isStandardVideoUrl = isShortHostVideo || isWatchVideo || isOtherVideoPath;
    const isChannelUrl = /^\/(@[^/]+|channel\/[^/]+|c\/[^/]+|user\/[^/]+)/i.test(path);

    if (expectedLinkType === 'yt_channel') {
      if (isStandardVideoUrl || isShortsPath || !isChannelUrl) {
        return {
          ok: false,
          expectedLinkType,
          detectedLinkType,
          error:
            'YouTube Subscribers need a YouTube Channel link (e.g. youtube.com/@channel or /channel/...), not a video or Shorts link.',
        };
      }
      return { ok: true, expectedLinkType, detectedLinkType };
    }

    if (expectedLinkType === 'yt_shorts') {
      if (isStandardVideoUrl) {
        return {
          ok: false,
          expectedLinkType,
          detectedLinkType: 'yt_video',
          error:
            'This is a YouTube Shorts-Only service (/shorts/). You pasted a standard Video link — tap "Switch to Matching Service".',
        };
      }
      if (!isShortsPath) {
        return {
          ok: false,
          expectedLinkType,
          detectedLinkType,
          error:
            'This service accepts YouTube Shorts links only (youtube.com/shorts/...), not a channel or standard video link.',
        };
      }
      return { ok: true, expectedLinkType, detectedLinkType };
    }

    if (expectedLinkType === 'yt_video') {
      if (isShortsPath) {
        return {
          ok: false,
          expectedLinkType,
          detectedLinkType: 'yt_shorts',
          error:
            'This is a Standard Video service (watch?v=). You pasted a YouTube Shorts link (/shorts/) — tap "Switch to Matching Service" or paste a watch?v= link.',
        };
      }
      if (!isStandardVideoUrl) {
        return {
          ok: false,
          expectedLinkType,
          detectedLinkType,
          error:
            'This service needs a direct YouTube Video link (e.g. youtube.com/watch?v=... or youtu.be/...), not a channel link.',
        };
      }
      return { ok: true, expectedLinkType, detectedLinkType };
    }

    return { ok: true, expectedLinkType, detectedLinkType };
  }

  if (platform === 'Facebook') {
    const isFbReel = /^\/reel\/[^/]+/i.test(path) || /(^|\.)fb\.watch$/i.test(host);
    const isFbPostOrVideo =
      isFbReel ||
      /\/(posts|videos|watch|permalink\.php|photo|story\.php|share)\b/i.test(path) ||
      Boolean(parsed.searchParams.get('v')) ||
      Boolean(parsed.searchParams.get('story_fbid'));
    const isRootOnly = /^\/?$/i.test(path);

    if (expectedLinkType === 'fb_page') {
      if (isFbPostOrVideo || isRootOnly) {
        return {
          ok: false,
          expectedLinkType,
          detectedLinkType,
          error:
            'Facebook Page Followers need a Page or Profile link (e.g. facebook.com/yourpage), not a single Reel or Post link.',
        };
      }
      return { ok: true, expectedLinkType, detectedLinkType };
    }

    if (expectedLinkType === 'fb_reel') {
      if (!isFbReel) {
        return {
          ok: false,
          expectedLinkType,
          detectedLinkType,
          error:
            'This Facebook Reel service needs a direct Reel link (facebook.com/reel/... or fb.watch/...), not a Page or standard Post link.',
        };
      }
      return { ok: true, expectedLinkType, detectedLinkType };
    }

    if (expectedLinkType === 'fb_post') {
      if (!isFbPostOrVideo) {
        return {
          ok: false,
          expectedLinkType,
          detectedLinkType,
          error:
            'This Facebook service needs a direct Post, Video, or Reel link (not a bare Page/Profile link).',
        };
      }
      return { ok: true, expectedLinkType, detectedLinkType };
    }

    return { ok: true, expectedLinkType, detectedLinkType };
  }

  if (platform === 'X') {
    const isPostStatus = /\/status\/\d+/i.test(path);
    const isRootOnly = /^\/?(home|explore|notifications|messages|search)?\/?$/i.test(path);

    if (expectedLinkType === 'x_profile') {
      if (isPostStatus || isRootOnly) {
        return {
          ok: false,
          expectedLinkType,
          detectedLinkType,
          error:
            'X Followers need a Profile link (e.g. x.com/username or @username), not a single post link.',
        };
      }
      return { ok: true, expectedLinkType, detectedLinkType };
    }

    if (expectedLinkType === 'x_tweet' && !isPostStatus) {
      return {
        ok: false,
        expectedLinkType,
        detectedLinkType,
        error:
          'This X service needs a direct Post link (e.g. x.com/username/status/123456...), not a profile link.',
      };
    }
    return { ok: true, expectedLinkType, detectedLinkType };
  }

  if (platform === 'Telegram') {
    const isPostMessagePath = /^\/(?:c\/\d+|[a-zA-Z0-9_]+)\/\d+\/?$/i.test(path);
    const isRootOnly = /^\/?$/i.test(path);

    if (expectedLinkType === 'tg_channel') {
      if (isPostMessagePath || isRootOnly) {
        return {
          ok: false,
          expectedLinkType,
          detectedLinkType,
          error:
            'This Telegram Channel service needs a Channel or Group link (e.g. t.me/yourchannel or @yourchannel), not a single post link.',
        };
      }
      return { ok: true, expectedLinkType, detectedLinkType };
    }

    if (expectedLinkType === 'tg_post' && !isPostMessagePath) {
      return {
        ok: false,
        expectedLinkType,
        detectedLinkType,
        error:
          'This Telegram service needs a direct Post link with message ID (e.g. t.me/yourchannel/42), not just the channel link.',
      };
    }
    return { ok: true, expectedLinkType, detectedLinkType };
  }

  return { ok: true, expectedLinkType, detectedLinkType };
}

export function validateOrderLinkForPlatform(params: {
  rawLink: string;
  platform: Platform;
  subCategory?: string | null;
  serviceName?: string | null;
  linkType?: ServiceLinkType | null;
}): OrderLinkValidationResult {
  const raw = String(params.rawLink ?? '').trim();
  const targetPlatform = params.platform;
  const expectedLinkType =
    params.linkType ?? deriveServiceLinkType(targetPlatform, params.subCategory, params.serviceName);
  const rule = PLATFORM_DOMAIN_RULES[targetPlatform];
  const domainHint = rule?.hint ?? `${targetPlatform.toLowerCase()}.com`;

  if (!raw) {
    return {
      ok: false,
      detectedPlatform: null,
      reasonCode: 'INVALID_URL',
      expectedLinkType,
      detectedLinkType: null,
      error: `Please paste a public ${domainHint} link before placing your order.`,
    };
  }

  if (/^(javascript|data|vbscript|file):/i.test(raw)) {
    return {
      ok: false,
      detectedPlatform: null,
      reasonCode: 'INVALID_URL',
      expectedLinkType,
      detectedLinkType: null,
      error: `Invalid link format — please paste a public ${domainHint} URL.`,
    };
  }

  // Allow @username shorthand ONLY for supported profile/follower/member services
  if (/^@[a-zA-Z0-9._-]{2,40}$/.test(raw)) {
    if (
      supportsUsernameOrderLink(
        targetPlatform,
        params.subCategory,
        params.serviceName,
        expectedLinkType,
      )
    ) {
      const handle = raw.slice(1);
      if (targetPlatform === 'Instagram') {
        return {
          ok: true,
          normalizedLink: `https://www.instagram.com/${handle}/`,
          convertedFromUsername: true,
          expectedLinkType,
          detectedLinkType: expectedLinkType === 'ig_story' ? 'ig_story' : 'ig_profile',
        };
      }
      if (targetPlatform === 'Telegram') {
        return {
          ok: true,
          normalizedLink: `https://t.me/${handle}`,
          convertedFromUsername: true,
          expectedLinkType,
          detectedLinkType: 'tg_channel',
        };
      }
      if (targetPlatform === 'X') {
        return {
          ok: true,
          normalizedLink: `https://x.com/${handle}`,
          convertedFromUsername: true,
          expectedLinkType,
          detectedLinkType: 'x_profile',
        };
      }
    }
    const detectedUserType =
      targetPlatform === 'Instagram'
        ? 'ig_profile'
        : targetPlatform === 'Telegram'
          ? 'tg_channel'
          : targetPlatform === 'X'
            ? 'x_profile'
            : null;
    return {
      ok: false,
      detectedPlatform: targetPlatform,
      reasonCode: 'WRONG_LINK_TYPE',
      expectedLinkType,
      detectedLinkType: detectedUserType,
      error: `This ${targetPlatform} service requires a full public ${domainHint} post or video link (not just an @username).`,
    };
  }

  const normalized = normalizeTargetLink(raw);
  if (!normalized || normalized.length < 8 || normalized.length > 512 || !/^https?:\/\//i.test(normalized)) {
    return {
      ok: false,
      detectedPlatform: detectPlatformFromUrl(raw),
      reasonCode: 'INVALID_URL',
      expectedLinkType,
      detectedLinkType: null,
      error: `Please paste a valid public ${domainHint} link starting with https://.`,
    };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(normalized);
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      return {
        ok: false,
        detectedPlatform: null,
        reasonCode: 'INVALID_URL',
        expectedLinkType,
        detectedLinkType: null,
        error: `Please paste a valid public ${domainHint} link starting with https://.`,
      };
    }
  } catch {
    return {
      ok: false,
      detectedPlatform: detectPlatformFromUrl(normalized),
      reasonCode: 'INVALID_URL',
      expectedLinkType,
      detectedLinkType: null,
      error: `Please paste a valid public ${domainHint} link starting with https://.`,
    };
  }

  const parsedHost = parsedUrl.hostname.toLowerCase();
  if (!parsedHost || !parsedHost.includes('.')) {
    return {
      ok: false,
      detectedPlatform: null,
      reasonCode: 'INVALID_URL',
      expectedLinkType,
      detectedLinkType: null,
      error: `Please paste a valid public ${domainHint} link starting with https://.`,
    };
  }

  const detectedInfo = detectUrlLinkType(normalized);
  const detectedPlatform = detectedInfo.platform;
  if (rule && !rule.pattern.test(parsedHost)) {
    if (detectedPlatform && detectedPlatform !== targetPlatform) {
      return {
        ok: false,
        detectedPlatform,
        reasonCode: 'WRONG_PLATFORM',
        expectedLinkType,
        detectedLinkType: detectedInfo.linkType,
        error: `This is a ${targetPlatform} service — please paste a ${domainHint} link, or switch to the ${detectedPlatform} tab.`,
      };
    }
    return {
      ok: false,
      detectedPlatform,
      reasonCode: 'WRONG_PLATFORM',
      expectedLinkType,
      detectedLinkType: detectedInfo.linkType,
      error: `This is a ${targetPlatform} service — please paste a valid ${domainHint} link.`,
    };
  }

  const typeCheck = validateLinkTypeForService({
    parsed: parsedUrl,
    platform: targetPlatform,
    subCategory: params.subCategory,
    serviceName: params.serviceName,
    linkType: expectedLinkType,
  });
  if (!typeCheck.ok) {
    return {
      ok: false,
      detectedPlatform: targetPlatform,
      reasonCode: 'WRONG_LINK_TYPE',
      expectedLinkType: typeCheck.expectedLinkType,
      detectedLinkType: typeCheck.detectedLinkType,
      error: typeCheck.error,
    };
  }

  return {
    ok: true,
    normalizedLink: normalized,
    expectedLinkType: typeCheck.expectedLinkType,
    detectedLinkType: typeCheck.detectedLinkType,
  };
}

export function isActiveOrderStatus(status: string): boolean {
  const s = String(status ?? '').trim().toLowerCase();
  return s === 'pending' || s === 'in progress' || s === 'processing';
}

export function hasDuplicateActiveOrder(
  existingOrders: Array<{
    orderCode?: string;
    serviceId: number;
    link: string;
    status: string;
  }>,
  serviceId: number,
  normalizedLink: string,
): { duplicate: boolean; existingOrderCode?: string } {
  const targetLink = normalizeTargetLink(normalizedLink).toLowerCase();
  if (!targetLink) return { duplicate: false };
  for (const ord of existingOrders) {
    if (ord.serviceId !== serviceId) continue;
    if (!isActiveOrderStatus(ord.status)) continue;
    const ordLink = normalizeTargetLink(ord.link).toLowerCase();
    if (ordLink === targetLink) {
      return { duplicate: true, existingOrderCode: ord.orderCode };
    }
  }
  return { duplicate: false };
}

export interface ReachabilityClassification {
  ok: boolean;
  graceful: boolean;
  detail: string;
}

export function classifyReachabilityResponse(params: {
  httpStatus: number | null;
  bodySnippet?: string;
  timedOut?: boolean;
  networkError?: boolean;
}): ReachabilityClassification {
  if (params.timedOut || params.networkError || params.httpStatus === null) {
    return {
      ok: true,
      graceful: true,
      detail: 'Link format verified — ensure account is Public',
    };
  }

  if (params.httpStatus === 404 || params.httpStatus === 410) {
    return {
      ok: false,
      graceful: false,
      detail: 'This link returned Not Found (404). Double-check the URL and make sure the post or profile exists.',
    };
  }

  const body = String(params.bodySnippet ?? '').toLowerCase();
  if (body) {
    if (
      body.includes('this account is private') ||
      body.includes('"is_private":true')
    ) {
      return {
        ok: false,
        graceful: false,
        detail: 'This account appears to be Private. Switch your account to Public before placing an order.',
      };
    }
    if (
      body.includes("sorry, this page isn't available") ||
      body.includes("page isn't available") ||
      body.includes("content isn't available") ||
      body.includes('this video is unavailable') ||
      body.includes('video unavailable') ||
      body.includes('this page doesn’t exist') ||
      body.includes("this page doesn't exist")
    ) {
      return {
        ok: false,
        graceful: false,
        detail: 'This post or profile appears unavailable or deleted. Check that the link is public and active.',
      };
    }
  }

  if (params.httpStatus >= 200 && params.httpStatus < 400) {
    return {
      ok: true,
      graceful: false,
      detail: 'Public link is reachable and ready',
    };
  }

  // 401/403/429/5xx bot-walls: pass gracefully so real valid orders are never falsely blocked
  return {
    ok: true,
    graceful: true,
    detail: 'Link format verified — ensure account is Public',
  };
}

export const DEFAULT_PUBLIC_APP_ORIGIN = 'https://god-smm.ai.studio';
export const DEFAULT_PUBLIC_APP_HOST = 'god-smm.ai.studio';

export function buildReferralUrl(referralCode: string, origin?: string | null): string {
  const normalizedOrigin = typeof origin === 'string' ? origin.trim().replace(/\/+$/, '') : '';
  const cleanOrigin =
    normalizedOrigin && /^https?:\/\/[^/\s]+$/i.test(normalizedOrigin)
      ? normalizedOrigin
      : DEFAULT_PUBLIC_APP_ORIGIN;
  const cleanCode = encodeURIComponent(String(referralCode ?? '').trim());
  return `${cleanOrigin}/?ref=${cleanCode}`;
}

export function isInAppSocialBrowser(userAgent: string): boolean {
  const ua = String(userAgent ?? '');
  if (!ua) return false;
  return /\b(Instagram|FBAN|FBAV|FB_IAB)\b/i.test(ua);
}

export interface AutoRefundComputation {
  shouldRefund: boolean;
  refundPaise: number;
  totalRefundedPaise: number;
  nextStatus: 'Refunded' | 'Partial' | null;
  isPartial: boolean;
  ledgerTitle: string;
}

export function computeIdempotentAutoRefund(params: {
  status: string;
  chargedPaise: number;
  quantity: number;
  remains: number | null;
  alreadyRefundedPaise: number;
  orderCode: string;
}): AutoRefundComputation {
  const safeCharged = Math.max(0, Math.floor(Number(params.chargedPaise) || 0));
  const safeAlready = Math.max(0, Math.floor(Number(params.alreadyRefundedPaise) || 0));
  const safeQty = Math.max(1, Math.floor(Number(params.quantity) || 1));
  const statusLower = String(params.status ?? '').trim().toLowerCase();

  if (/cancel|refund|fail|error/.test(statusLower)) {
    const delta = Math.max(0, safeCharged - safeAlready);
    if (delta <= 0) {
      return {
        shouldRefund: false,
        refundPaise: 0,
        totalRefundedPaise: safeAlready,
        nextStatus: 'Refunded',
        isPartial: false,
        ledgerTitle: '',
      };
    }
    return {
      shouldRefund: true,
      refundPaise: delta,
      totalRefundedPaise: safeAlready + delta,
      nextStatus: 'Refunded',
      isPartial: false,
      ledgerTitle: `Auto-Refund · Order #${params.orderCode}`,
    };
  }

  if (/partial/.test(statusLower)) {
    const safeRemains =
      typeof params.remains === 'number' && Number.isFinite(params.remains)
        ? Math.min(safeQty, Math.max(0, Math.floor(params.remains)))
        : 0;
    if (safeRemains <= 0 || safeAlready > 0 || safeCharged <= 0) {
      return {
        shouldRefund: false,
        refundPaise: 0,
        totalRefundedPaise: safeAlready,
        nextStatus: 'Partial',
        isPartial: true,
        ledgerTitle: '',
      };
    }
    const proRata = Math.min(safeCharged, Math.floor((safeCharged * safeRemains) / safeQty));
    if (proRata <= 0) {
      return {
        shouldRefund: false,
        refundPaise: 0,
        totalRefundedPaise: safeAlready,
        nextStatus: 'Partial',
        isPartial: true,
        ledgerTitle: '',
      };
    }
    return {
      shouldRefund: true,
      refundPaise: proRata,
      totalRefundedPaise: safeAlready + proRata,
      nextStatus: 'Partial',
      isPartial: true,
      ledgerTitle: `Auto-Refund (Partial) · Order #${params.orderCode}`,
    };
  }

  return {
    shouldRefund: false,
    refundPaise: 0,
    totalRefundedPaise: safeAlready,
    nextStatus: null,
    isPartial: false,
    ledgerTitle: '',
  };
}


export function normalizeTargetLink(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return '';

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    if (!/\s/.test(candidate) && /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return trimmed;
    }
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return candidate;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return '';
  }

  const host = parsed.hostname.toLowerCase();
  const isInstagram = /(^|\.)(instagram\.com|instagr\.am)$/.test(host);
  const isFacebook = /(^|\.)(facebook\.com|fb\.watch|fb\.com)$/.test(host);
  const isX = /(^|\.)(x\.com|twitter\.com)$/.test(host);
  const isTelegram = /(^|\.)(t\.me|telegram\.me|telegram\.org)$/.test(host);
  const isWhatsApp = /(^|\.)(whatsapp\.com|wa\.me)$/.test(host);
  const isYouTube = /(^|\.)(youtube\.com|youtu\.be)$/.test(host);
  const isSocialTrackingStrip = /(^|\.)(snapchat\.com|spotify\.com|threads\.net|threads\.com|linkedin\.com)$/.test(host);

  if (isInstagram || isFacebook || isX || isTelegram || isWhatsApp || isSocialTrackingStrip) {
    parsed.search = '';
    parsed.hash = '';
    if (isInstagram) {
      if (host === 'instagram.com') {
        parsed.hostname = 'www.instagram.com';
      }
      if (/^\/(reel|reels|p|tv)\/[^/]+$/i.test(parsed.pathname)) {
        parsed.pathname = `${parsed.pathname}/`;
      }
    }
    return parsed.toString();
  }

  if (isYouTube) {
    parsed.hash = '';
    const keysToDelete: string[] = [];
    for (const key of parsed.searchParams.keys()) {
      const lower = key.toLowerCase();
      if (lower === 'si' || lower === 'feature' || lower.startsWith('utm_')) {
        keysToDelete.push(key);
      }
    }
    for (const key of keysToDelete) {
      parsed.searchParams.delete(key);
    }
    return parsed.toString();
  }

  return parsed.toString();
}

export function isInstagramShareRedirectLink(raw: string): boolean {
  const value = raw.trim().toLowerCase();
  if (!value) return false;
  return /(^|\/\/|\.)(instagram\.com|instagr\.am)\/share(\/|\?|$)/i.test(value);
}

export interface VipStatusInfo {
  tier: VipTier;
  discountPct: number;
  nextTier: VipTier | null;
  nextThresholdPaise: number | null;
  remainingPaise: number;
  progressPct: number;
}

export const VIP_TIERS: Array<{
  tier: VipTier;
  thresholdPaise: number;
  discountPct: number;
  label: string;
}> = [
  { tier: 'Starter', thresholdPaise: 0, discountPct: 0, label: '₹0+' },
  { tier: 'Bronze', thresholdPaise: 50000, discountPct: 3, label: '₹500+' },
  { tier: 'Silver', thresholdPaise: 200000, discountPct: 6, label: '₹2,000+' },
  { tier: 'Gold VIP', thresholdPaise: 500000, discountPct: 10, label: '₹5,000+' },
];

export function calculateVipTier(
  totalSpentPaise: number,
  goldMaxCapPct = 10,
): VipStatusInfo {
  const safeSpent = Math.max(0, Math.floor(totalSpentPaise));
  const cappedGold = Math.min(MAX_VIP_DISCOUNT_HARD_CAP, Math.max(0, Math.floor(goldMaxCapPct)));

  if (safeSpent >= 500000) {
    return {
      tier: 'Gold VIP',
      discountPct: cappedGold,
      nextTier: null,
      nextThresholdPaise: null,
      remainingPaise: 0,
      progressPct: 100,
    };
  }
  if (safeSpent >= 200000) {
    const remaining = 500000 - safeSpent;
    const progress = Math.min(100, Math.round(((safeSpent - 200000) / (500000 - 200000)) * 100));
    return {
      tier: 'Silver',
      discountPct: Math.min(6, cappedGold),
      nextTier: 'Gold VIP',
      nextThresholdPaise: 500000,
      remainingPaise: remaining,
      progressPct: progress,
    };
  }
  if (safeSpent >= 50000) {
    const remaining = 200000 - safeSpent;
    const progress = Math.min(100, Math.round(((safeSpent - 50000) / (200000 - 50000)) * 100));
    return {
      tier: 'Bronze',
      discountPct: Math.min(3, cappedGold),
      nextTier: 'Silver',
      nextThresholdPaise: 200000,
      remainingPaise: remaining,
      progressPct: progress,
    };
  }
  const remaining = 50000 - safeSpent;
  const progress = Math.min(100, Math.round((safeSpent / 50000) * 100));
  return {
    tier: 'Starter',
    discountPct: 0,
    nextTier: 'Bronze',
    nextThresholdPaise: 50000,
    remainingPaise: remaining,
    progressPct: progress,
  };
}

export function computeEffectiveSellPer1kPaise(
  service: CuratedService,
  globalMarkupPct = 75,
  customSellPer1kPaise?: number | null,
  liveWholesalePer1kPaise?: number | null,
): number {
  if (typeof customSellPer1kPaise === 'number' && customSellPer1kPaise > 0) {
    return Math.round(customSellPer1kPaise);
  }
  const wholesale =
    liveWholesalePer1kPaise && liveWholesalePer1kPaise > 0
      ? liveWholesalePer1kPaise
      : service.apiPer1kPaise;
  if (globalMarkupPct === 75) {
    return calculateSmart3TierRetail(wholesale).retailPer1kPaise;
  }
  const markedUp = wholesale * (1 + globalMarkupPct / 100);
  // Round cleanly UP to whole rupees (multiples of 100 paise) — no awkward decimals
  const wholeRupeePaise = Math.ceil(markedUp / 100) * 100;
  const safeFloor = Math.max(
    300,
    Math.ceil(computeMinProfitFloorPaise(wholesale) / 100) * 100,
  );
  return Math.max(safeFloor, wholeRupeePaise);
}

export function calculateVolumeDiscountPct(quantity: number): number {
  const safeQty = Math.max(0, Math.floor(quantity));
  if (safeQty >= 10000) return 10;
  if (safeQty >= 5000) return 5;
  return 0;
}

export interface OrderPricingResult {
  sellPer1kPaise: number;
  per100Paise: number;
  basePricePaise: number;
  vipDiscountPct: number;
  volumeDiscountPct: number;
  membershipDiscountPct: number;
  spendLadderPct: number;
  hotStreakPct: number;
  discountSource: 'membership' | 'ladder_streak' | 'none';
  combinedDiscountPct: number;
  vipDiscountPaise: number;
  volumeDiscountPaise: number;
  discountPaise: number;
  afterDiscountPaise: number;
  vaultEligible: boolean;
  vaultRedeemedPaise: number;
  vaultEarnedPaise: number;
  chargedPaise: number;
  wholesaleCostPaise: number;
  minProfitChargedPaise: number;
  profitFloorClamped: boolean;
  netProfitPaise: number;
  profitMarginPct: number;
  isBelowProfitFloor: boolean;
}

export function calculateOrderPricing(params: {
  service: CuratedService;
  quantity: number;
  vipDiscountPct?: number;
  membershipDiscountPct?: number;
  spendLadderPct?: number;
  hotStreakPct?: number;
  vaultBalancePaise?: number;
  globalMarkupPct?: number;
  customSellPer1kPaise?: number | null;
  liveWholesalePer1kPaise?: number | null;
  effectiveSellPer1kPaise?: number | null;
}): OrderPricingResult {
  const {
    service,
    quantity,
    vipDiscountPct = 0,
    membershipDiscountPct = 0,
    spendLadderPct,
    hotStreakPct = 0,
    vaultBalancePaise = 0,
    globalMarkupPct = 75,
    customSellPer1kPaise = null,
    liveWholesalePer1kPaise = null,
    effectiveSellPer1kPaise = null,
  } = params;

  const safeQty = Math.max(1, Math.floor(quantity));
  const safeMembershipPct = Math.min(MAX_VIP_DISCOUNT_HARD_CAP, Math.max(0, membershipDiscountPct));
  const safeLadderPct = Math.min(
    MAX_VIP_DISCOUNT_HARD_CAP,
    Math.max(0, spendLadderPct !== undefined ? spendLadderPct : vipDiscountPct),
  );
  const safeStreakPct = Math.min(MAX_VIP_DISCOUNT_HARD_CAP, Math.max(0, hotStreakPct));
  const organicPct = safeLadderPct + safeStreakPct;

  // Hard Server Profit Guard: Membership and Spend Ladder + Hot Streak NEVER stack blindly.
  // Always pick the single best rate capped strictly at <= 15%.
  const combinedDiscountPct = Math.min(
    MAX_VIP_DISCOUNT_HARD_CAP,
    Math.max(safeMembershipPct, organicPct),
  );
  const discountSource: 'membership' | 'ladder_streak' | 'none' =
    combinedDiscountPct <= 0
      ? 'none'
      : safeMembershipPct >= organicPct && safeMembershipPct > 0
        ? 'membership'
        : 'ladder_streak';

  const wholesalePer1k =
    liveWholesalePer1kPaise && liveWholesalePer1kPaise > 0
      ? liveWholesalePer1kPaise
      : service.apiPer1kPaise;

  const sellPer1kPaise =
    typeof effectiveSellPer1kPaise === 'number' && effectiveSellPer1kPaise > 0
      ? Math.round(effectiveSellPer1kPaise)
      : computeEffectiveSellPer1kPaise(
          service,
          globalMarkupPct,
          customSellPer1kPaise,
          liveWholesalePer1kPaise,
        );
  const per100Paise = Math.round(sellPer1kPaise / 10);
  const basePricePaise = Math.max(1, computePer1kPaiseTotal(sellPer1kPaise, safeQty));
  const wholesaleCostPaise = computePer1kPaiseTotal(wholesalePer1k, safeQty);
  const minProfitChargedPaise = computeMinProfitFloorPaise(wholesaleCostPaise);

  const desiredDiscountPaise = Number(
    (BigInt(basePricePaise) * BigInt(Math.round(combinedDiscountPct)) + 50n) / 100n,
  );
  const rawAfterDiscountPaise = Math.max(1, basePricePaise - desiredDiscountPaise);

  let afterDiscountPaise = rawAfterDiscountPaise;
  let profitFloorClamped = false;
  let isBelowProfitFloor = false;

  if (basePricePaise < minProfitChargedPaise) {
    // Even without discounts, retail is below the +40% minimum profit floor -> block order
    isBelowProfitFloor = true;
  } else if (rawAfterDiscountPaise < minProfitChargedPaise) {
    // Clamp discount so payable price never dips below +40% net profit floor
    afterDiscountPaise = minProfitChargedPaise;
    profitFloorClamped = true;
  }

  // Cashback Vault Auto-Redemption (strictly ₹30+ orders, max 25% of order, never violates +40% floor)
  const usableVaultPaise = Math.max(0, Math.floor(vaultBalancePaise));
  const vaultEligible =
    !isBelowProfitFloor && usableVaultPaise > 0 && afterDiscountPaise >= VAULT_MIN_UNLOCK_ORDER_PAISE;
  let vaultRedeemedPaise = 0;
  if (vaultEligible) {
    const maxByRule = Math.min(
      usableVaultPaise,
      Math.floor(afterDiscountPaise * VAULT_MAX_ORDER_SHARE),
    );
    const maxByProfitFloor = Math.max(0, afterDiscountPaise - minProfitChargedPaise);
    vaultRedeemedPaise = Math.min(maxByRule, maxByProfitFloor);
  }

  const chargedPaise = Math.max(1, afterDiscountPaise - vaultRedeemedPaise);
  const discountPaise = Math.max(0, basePricePaise - afterDiscountPaise);
  const effectiveCombinedPct =
    basePricePaise > 0
      ? Math.min(MAX_VIP_DISCOUNT_HARD_CAP, Math.round((discountPaise / basePricePaise) * 100))
      : 0;

  const vaultEarnedPaise = isBelowProfitFloor
    ? 0
    : calculateVaultAccrualPaise({ chargedPaise, wholesaleCostPaise });

  const netProfitPaise = chargedPaise - wholesaleCostPaise;
  const profitMarginPct =
    wholesaleCostPaise > 0
      ? Number(((netProfitPaise / wholesaleCostPaise) * 100).toFixed(1))
      : 100;

  return {
    sellPer1kPaise,
    per100Paise,
    basePricePaise,
    vipDiscountPct: discountSource === 'membership' ? safeMembershipPct : safeLadderPct,
    volumeDiscountPct: 0,
    membershipDiscountPct: safeMembershipPct,
    spendLadderPct: safeLadderPct,
    hotStreakPct: safeStreakPct,
    discountSource,
    combinedDiscountPct: profitFloorClamped ? effectiveCombinedPct : combinedDiscountPct,
    vipDiscountPaise: discountPaise,
    volumeDiscountPaise: 0,
    discountPaise,
    afterDiscountPaise,
    vaultEligible,
    vaultRedeemedPaise,
    vaultEarnedPaise,
    chargedPaise,
    wholesaleCostPaise,
    minProfitChargedPaise,
    profitFloorClamped,
    netProfitPaise,
    profitMarginPct,
    isBelowProfitFloor,
  };
}

/**
 * Compute the highest valid integer quantity in [service.minQty, service.maxQty]
 * that the user's current wallet balance can afford right now, accurately accounting for
 * active discounts, the +40% net profit floor, the ₹30 Cashback Vault unlock cliff,
 * and optional Mass Order link count.
 * Returns null if the wallet cannot afford even service.minQty.
 */
export function calculateMaxAffordableQuantity(params: {
  service: CuratedService;
  walletBalancePaise: number;
  membershipDiscountPct?: number;
  spendLadderPct?: number;
  hotStreakPct?: number;
  vaultBalancePaise?: number;
  globalMarkupPct?: number;
  customSellPer1kPaise?: number | null;
  liveWholesalePer1kPaise?: number | null;
  effectiveSellPer1kPaise?: number | null;
  linkCount?: number;
}): number | null {
  const {
    service,
    walletBalancePaise,
    membershipDiscountPct = 0,
    spendLadderPct = 0,
    hotStreakPct = 0,
    vaultBalancePaise = 0,
    globalMarkupPct = 75,
    customSellPer1kPaise = null,
    liveWholesalePer1kPaise = null,
    effectiveSellPer1kPaise = null,
    linkCount = 1,
  } = params;

  const safeWallet = Math.max(0, Math.floor(Number.isFinite(walletBalancePaise) ? walletBalancePaise : 0));
  const safeMin = Math.max(1, Math.floor(Number.isFinite(service.minQty) ? service.minQty : 1));
  const safeMax = Math.max(safeMin, Math.floor(Number.isFinite(service.maxQty) ? service.maxQty : safeMin));
  const safeLinks = Math.max(1, Math.floor(Number.isFinite(linkCount) ? linkCount : 1));
  const safeVault = Math.max(0, Math.floor(Number.isFinite(vaultBalancePaise) ? vaultBalancePaise : 0));

  if (safeWallet <= 0) return null;

  const evaluateQty = (qty: number): { payablePaise: number; preVaultPaise: number; blocked: boolean } => {
    if (safeLinks === 1) {
      const p = calculateOrderPricing({
        service,
        quantity: qty,
        membershipDiscountPct,
        spendLadderPct,
        hotStreakPct,
        vaultBalancePaise: safeVault,
        globalMarkupPct,
        customSellPer1kPaise,
        liveWholesalePer1kPaise,
        effectiveSellPer1kPaise,
      });
      return {
        payablePaise: p.chargedPaise,
        preVaultPaise: p.afterDiscountPaise,
        blocked: p.isBelowProfitFloor,
      };
    }

    const perLink = calculateOrderPricing({
      service,
      quantity: qty,
      membershipDiscountPct,
      spendLadderPct,
      hotStreakPct,
      vaultBalancePaise: 0,
      globalMarkupPct,
      customSellPer1kPaise,
      liveWholesalePer1kPaise,
      effectiveSellPer1kPaise,
    });
    const preVaultTotal = perLink.afterDiscountPaise * safeLinks;
    const totalWholesale = perLink.wholesaleCostPaise * safeLinks;
    const minProfitFloorTotal = computeMinProfitFloorPaise(totalWholesale);
    let totalVaultRedeemed = 0;
    if (safeVault > 0 && preVaultTotal >= VAULT_MIN_UNLOCK_ORDER_PAISE) {
      const capByRatio = Math.floor(preVaultTotal * VAULT_MAX_ORDER_SHARE);
      const capByProfit = Math.max(0, preVaultTotal - minProfitFloorTotal);
      totalVaultRedeemed = Math.max(0, Math.min(safeVault, capByRatio, capByProfit));
    }
    const payable = Math.max(100, preVaultTotal - totalVaultRedeemed);
    return {
      payablePaise: payable,
      preVaultPaise: preVaultTotal,
      blocked: perLink.isBelowProfitFloor,
    };
  };

  const binarySearchMax = (loStart: number, hiStart: number): number | null => {
    if (loStart > hiStart) return null;
    const first = evaluateQty(loStart);
    if (first.blocked || first.payablePaise > safeWallet) return null;
    let lo = loStart;
    let hi = hiStart;
    let best = loStart;
    while (lo <= hi) {
      const mid = lo + Math.floor((hi - lo) / 2);
      const res = evaluateQty(mid);
      if (!res.blocked && res.payablePaise <= safeWallet) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return best;
  };

  // Fast path: if full maxQty is affordable, return it directly
  const atMax = evaluateQty(safeMax);
  if (!atMax.blocked && atMax.payablePaise <= safeWallet) {
    return safeMax;
  }

  // If Cashback Vault is active, payable(q) has a downward step when preVault crosses ₹30 (3000 paise).
  // Search Segment A (at/above ₹30 vault unlock) first since any valid q there beats all q below it.
  if (safeVault > 0) {
    const atMin = evaluateQty(safeMin);
    if (atMin.preVaultPaise >= VAULT_MIN_UNLOCK_ORDER_PAISE) {
      return binarySearchMax(safeMin, safeMax);
    }
    if (atMax.preVaultPaise >= VAULT_MIN_UNLOCK_ORDER_PAISE) {
      let lo = safeMin;
      let hi = safeMax;
      let qVaultStart = safeMax;
      while (lo <= hi) {
        const mid = lo + Math.floor((hi - lo) / 2);
        const res = evaluateQty(mid);
        if (res.preVaultPaise >= VAULT_MIN_UNLOCK_ORDER_PAISE) {
          qVaultStart = mid;
          hi = mid - 1;
        } else {
          lo = mid + 1;
        }
      }
      const bestWithVault = binarySearchMax(qVaultStart, safeMax);
      if (bestWithVault !== null) {
        return bestWithVault;
      }
      return binarySearchMax(safeMin, Math.max(safeMin, qVaultStart - 1));
    }
  }

  return binarySearchMax(safeMin, safeMax);
}

export function computeGuaranteedMinProfitPct(
  globalMarkupPct: number,
  maxGoldVipPct = 10,
): number {
  const cappedVip = Math.min(MAX_VIP_DISCOUNT_HARD_CAP, Math.max(0, maxGoldVipPct));
  const netMultiplier = (1 + globalMarkupPct / 100) * (1 - cappedVip / 100);
  return Number(((netMultiplier - 1) * 100).toFixed(1));
}

export function buildUpiDeepLink(
  upiId: string,
  amountInr: number,
  minInr = MIN_UPI_DEPOSIT_PAISE / 100,
): string {
  const safeAmount = Math.min(
    MAX_UPI_DEPOSIT_INR,
    Math.max(minInr, Math.round(amountInr * 100) / 100),
  );
  return `upi://pay?pa=${encodeURIComponent(upiId.trim())}&pn=GOD%20PANEL&am=${safeAmount}&cu=INR`;
}

export function validateDepositAmountInr(
  amountInr: number,
  minDepositPaise = MIN_UPI_DEPOSIT_PAISE,
): { ok: true; amountInr: number; amountPaise: number } | { ok: false; error: string } {
  const minInr = Math.max(10, Math.round(minDepositPaise / 100));
  if (!Number.isFinite(amountInr) || amountInr < minInr) {
    return {
      ok: false,
      error: `Minimum deposit is ₹${minInr} · 0% UPI fee.`,
    };
  }
  const amountPaise = Math.round(amountInr * 100);
  if (amountPaise < minDepositPaise) {
    return {
      ok: false,
      error: `Minimum deposit is ₹${minInr} · 0% UPI fee.`,
    };
  }
  if (amountPaise > MAX_UPI_DEPOSIT_PAISE) {
    return {
      ok: false,
      error: `Maximum single UPI deposit is ₹${MAX_UPI_DEPOSIT_INR.toLocaleString('en-IN')}.`,
    };
  }
  return {
    ok: true,
    amountInr: amountPaise / 100,
    amountPaise,
  };
}

export function validateUtr(utr: string): boolean {
  return /^[0-9]{12}$/.test(utr.trim());
}

export function formatInr(paise: number, showDecimals = true): string {
  const rupees = paise / 100;
  if (!showDecimals && Number.isInteger(rupees)) {
    return `₹${rupees.toLocaleString('en-IN')}`;
  }
  return `₹${rupees.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatPer1kRate(paise: number): string {
  const rupees = paise / 100;
  if (Number.isInteger(rupees)) {
    return `₹${rupees.toLocaleString('en-IN')}`;
  }
  return `₹${rupees.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function generateReferralCode(displayName: string, uid: string): string {
  const cleanName = displayName
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
  const suffix = uid
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4);
  return `${cleanName || 'GP'}${suffix || '2026'}`;
}

export interface CreatorBundleLeg {
  serviceId: number;
  fallbackServiceIds?: number[];
  preferDynamicCategory?: 'yt_shorts_views';
  quantity: number;
  label: string;
}

export type CreatorBundleId =
  | 'starter-reel-pack'
  | 'creator-growth-pack'
  | 'mega-viral-pack'
  | 'yt-viral-shorts-pack';

export interface CreatorBundle {
  id: CreatorBundleId;
  emoji: string;
  name: string;
  platform: Platform;
  linkType: ServiceLinkType;
  bundleDiscountPct: number;
  badge?: string;
  featured?: boolean;
  tagline: string;
  placeholderUrl: string;
  legs: CreatorBundleLeg[];
}

export const CREATOR_BUNDLES: CreatorBundle[] = [
  {
    id: 'starter-reel-pack',
    emoji: '⚡',
    name: 'Starter Reel Pack',
    platform: 'Instagram',
    linkType: 'ig_reel_only',
    bundleDiscountPct: 8,
    tagline: '5,000 Instagram Reel Views + 250 Likes',
    placeholderUrl: 'https://www.instagram.com/reel/...',
    legs: [
      {
        serviceId: 4588,
        fallbackServiceIds: [8627],
        quantity: 5000,
        label: '5,000 IG Reel Views',
      },
      {
        serviceId: 6965,
        fallbackServiceIds: [9130],
        quantity: 250,
        label: '250 IG Likes',
      },
    ],
  },
  {
    id: 'creator-growth-pack',
    emoji: '🚀',
    name: 'Creator Growth Pack',
    platform: 'Instagram',
    linkType: 'ig_reel_only',
    bundleDiscountPct: 8,
    tagline: '25,000 Instagram Reel Views + 2,500 Likes',
    placeholderUrl: 'https://www.instagram.com/reel/...',
    legs: [
      {
        serviceId: 4588,
        fallbackServiceIds: [8627],
        quantity: 25000,
        label: '25,000 IG Reel Views',
      },
      {
        serviceId: 6965,
        fallbackServiceIds: [9130],
        quantity: 2500,
        label: '2,500 IG Likes',
      },
    ],
  },
  {
    id: 'mega-viral-pack',
    emoji: '🔥',
    name: 'Mega Viral Pack',
    platform: 'Instagram',
    linkType: 'ig_reel_only',
    bundleDiscountPct: 8,
    badge: 'Most Popular',
    featured: true,
    tagline: '100,000 Instagram Reel Views + 20,000 Likes',
    placeholderUrl: 'https://www.instagram.com/reel/...',
    legs: [
      {
        serviceId: 4588,
        fallbackServiceIds: [8627],
        quantity: 100000,
        label: '100,000 IG Reel Views',
      },
      {
        serviceId: 6965,
        fallbackServiceIds: [9130],
        quantity: 20000,
        label: '20,000 IG Likes',
      },
    ],
  },
  {
    id: 'yt-viral-shorts-pack',
    emoji: '🎬',
    name: 'YouTube Viral Shorts Pack',
    platform: 'YouTube',
    linkType: 'yt_shorts',
    bundleDiscountPct: 8,
    tagline: '25,000 YouTube Shorts Views + 1,000 Likes',
    placeholderUrl: 'https://www.youtube.com/shorts/...',
    legs: [
      {
        serviceId: 7416,
        fallbackServiceIds: [7870, 6805],
        preferDynamicCategory: 'yt_shorts_views',
        quantity: 25000,
        label: '25,000 YT Shorts Views',
      },
      {
        serviceId: 8950,
        fallbackServiceIds: [7715],
        quantity: 1000,
        label: '1,000 YT Likes',
      },
    ],
  },
];

export function getCreatorBundleById(id: string): CreatorBundle | undefined {
  return CREATOR_BUNDLES.find((b) => b.id === id);
}

export interface PackCatalogCandidate extends CuratedService {
  effectiveSellPer1kPaise?: number;
  hidden?: boolean;
}

export interface AllocatedBundleLeg {
  service: CuratedService;
  quantity: number;
  label: string;
  normalPaise: number;
  chargedPaise: number;
  wholesaleCostPaise: number;
  sellPer1kPaise: number;
  inRange: boolean;
}

export interface PackPricingResult {
  bundle: CreatorBundle;
  legs: AllocatedBundleLeg[];
  normalTotalPaise: number;
  bundlePricePaise: number;
  vaultRedeemedPaise: number;
  vaultEarnedPaise: number;
  totalChargedPaise: number;
  savingsPaise: number;
  savingsPct: number;
  appliedDiscountPct: number;
  totalWholesalePaise: number;
  minProfitFloorPaise: number;
  netProfitPaise: number;
  profitMarginPct: number;
  profitFloorClamped: boolean;
  isBelowProfitFloor: boolean;
  outOfRangeError: string | null;
}

export function resolveBundleLegService(
  leg: CreatorBundleLeg,
  catalogServices: PackCatalogCandidate[],
): PackCatalogCandidate | undefined {
  const activePool = catalogServices.filter((s) => !s.hidden);
  const byId = new Map(activePool.map((s) => [s.id, s]));

  // 1. Primary verified service ID if active and fits live minQty-maxQty
  const primary = byId.get(leg.serviceId);
  if (primary && leg.quantity >= primary.minQty && leg.quantity <= primary.maxQty) {
    return primary;
  }

  // 2. Dynamic match for active verified YouTube Shorts Views (if primary imported ID differs)
  if (leg.preferDynamicCategory === 'yt_shorts_views') {
    const shortsCandidates = activePool
      .filter((s) => {
        if (s.platform !== 'YouTube') return false;
        const sub = (s.subCategory ?? deriveServiceSubCategory(s.name, s.tag, null, s.platform)).toLowerCase();
        const lt = s.linkType ?? deriveServiceLinkType(s.platform, s.subCategory, s.name, s.tag);
        const isShortsViews =
          (lt === 'yt_shorts' || sub === 'shorts' || /\bshorts?\b/i.test(s.name)) &&
          /\bviews?\b/i.test(s.name) &&
          !/\b(comments?|likes?|subscribers?|watch\s*time|live)\b/i.test(s.name);
        return isShortsViews && leg.quantity >= s.minQty && leg.quantity <= s.maxQty;
      })
      .sort((a, b) => {
        const rateA = a.effectiveSellPer1kPaise ?? a.sellPer1kPaise;
        const rateB = b.effectiveSellPer1kPaise ?? b.sellPer1kPaise;
        return rateA - rateB;
      });
    if (shortsCandidates[0]) return shortsCandidates[0];
  }

  // 3. Verified fallback service IDs (always real active services)
  if (leg.fallbackServiceIds) {
    for (const fallbackId of leg.fallbackServiceIds) {
      const fb = byId.get(fallbackId);
      if (fb && leg.quantity >= fb.minQty && leg.quantity <= fb.maxQty) {
        return fb;
      }
    }
  }

  // 4. Return primary or first fallback even if out of range so caller can emit an accurate limit message
  if (primary) return primary;
  if (leg.fallbackServiceIds) {
    for (const fallbackId of leg.fallbackServiceIds) {
      const fb = byId.get(fallbackId);
      if (fb) return fb;
    }
  }
  return getServiceById(leg.serviceId) ??
    (leg.fallbackServiceIds ? leg.fallbackServiceIds.map((id) => getServiceById(id)).find(Boolean) : undefined);
}

/**
 * Dynamic, profit-safe pricing engine for Viral & Creator Packs.
 * Computes live normal price vs ~8% discounted bundle price from real active legs,
 * validates every leg against live minQty-maxQty, caps total discounts strictly <= 15%,
 * and enforces the hard +35% net profit floor (chargedPaise >= ceil(wholesale * 1.35)).
 */
export function calculatePackPricing(params: {
  bundle: CreatorBundle;
  catalogServices?: PackCatalogCandidate[];
  liveWholesaleRates?: Map<number, number> | null;
  extraUserDiscountPct?: number;
  vaultBalancePaise?: number;
  globalMarkupPct?: number;
}): PackPricingResult {
  const {
    bundle,
    catalogServices = CURATED_SERVICES,
    liveWholesaleRates = null,
    extraUserDiscountPct = 0,
    vaultBalancePaise = 0,
    globalMarkupPct = 75,
  } = params;

  let outOfRangeError: string | null = null;
  const rawLegs = bundle.legs.map((leg) => {
    const service = resolveBundleLegService(leg, catalogServices);
    if (!service) {
      throw new Error(`No verified active service available for pack leg "${leg.label}".`);
    }
    const inRange = leg.quantity >= service.minQty && leg.quantity <= service.maxQty;
    if (!inRange && !outOfRangeError) {
      outOfRangeError = `${leg.label} (${leg.quantity.toLocaleString('en-IN')}) is outside the live supplier range (${service.minQty.toLocaleString('en-IN')}–${service.maxQty.toLocaleString('en-IN')}).`;
    }
    const wholesalePer1k = liveWholesaleRates?.get(service.id) ?? service.apiPer1kPaise;
    const sellPer1kPaise =
      typeof service.effectiveSellPer1kPaise === 'number' && service.effectiveSellPer1kPaise > 0
        ? Math.round(service.effectiveSellPer1kPaise)
        : computeEffectiveSellPer1kPaise(service, globalMarkupPct, null, liveWholesaleRates?.get(service.id) ?? null);
    const normalPaise = Math.max(100, computePer1kPaiseTotal(sellPer1kPaise, leg.quantity));
    const wholesaleCostPaise = computePer1kPaiseTotal(wholesalePer1k, leg.quantity);
    return {
      service,
      quantity: leg.quantity,
      label: leg.label,
      normalPaise,
      wholesaleCostPaise,
      sellPer1kPaise,
      inRange,
    };
  });

  const normalTotalPaise = rawLegs.reduce((acc, l) => acc + l.normalPaise, 0);
  const totalWholesalePaise = rawLegs.reduce((acc, l) => acc + l.wholesaleCostPaise, 0);
  const minProfitFloorPaise = computeMinProfitFloorPaise(totalWholesalePaise);

  // Combined discounts strictly capped at <= 15% (never blindly stack bundle + membership beyond 15%)
  const desiredDiscountPct = Math.min(
    MAX_VIP_DISCOUNT_HARD_CAP,
    Math.max(bundle.bundleDiscountPct, Math.max(0, extraUserDiscountPct)),
  );
  const desiredDiscountPaise = Number(
    (BigInt(normalTotalPaise) * BigInt(Math.round(desiredDiscountPct)) + 50n) / 100n,
  );
  const rawBundlePaise = Math.max(100, normalTotalPaise - desiredDiscountPaise);
  // Round cleanly to whole rupees for crisp pack pricing (never exceeding normalTotalPaise)
  const cleanBundlePaise =
    rawBundlePaise >= 500
      ? Math.min(normalTotalPaise, Math.round(rawBundlePaise / 100) * 100)
      : rawBundlePaise;

  let bundlePricePaise = cleanBundlePaise;
  let profitFloorClamped = false;
  let isBelowProfitFloor = false;

  if (normalTotalPaise < minProfitFloorPaise) {
    isBelowProfitFloor = true;
    bundlePricePaise = Math.max(cleanBundlePaise, minProfitFloorPaise);
  } else if (cleanBundlePaise < minProfitFloorPaise) {
    bundlePricePaise = minProfitFloorPaise;
    profitFloorClamped = true;
  }

  // Cashback Vault Auto-Redemption on ₹30+ packs (max 25%, strictly respects +35% net profit floor)
  const usableVaultPaise = Math.max(0, Math.floor(vaultBalancePaise));
  let vaultRedeemedPaise = 0;
  if (!isBelowProfitFloor && usableVaultPaise > 0 && bundlePricePaise >= VAULT_MIN_UNLOCK_ORDER_PAISE) {
    const capByRatio = Math.floor(bundlePricePaise * VAULT_MAX_ORDER_SHARE);
    const capByProfitFloor = Math.max(0, bundlePricePaise - minProfitFloorPaise);
    vaultRedeemedPaise = Math.max(0, Math.min(usableVaultPaise, capByRatio, capByProfitFloor));
  }

  const totalChargedPaise = Math.max(100, bundlePricePaise - vaultRedeemedPaise);
  const vaultEarnedPaise = isBelowProfitFloor
    ? 0
    : calculateVaultAccrualPaise({
        chargedPaise: totalChargedPaise,
        wholesaleCostPaise: totalWholesalePaise,
      });

  // Allocate exact chargedPaise proportionally across legs so sum === totalChargedPaise
  const totalWeight = Math.max(1, normalTotalPaise);
  let remaining = totalChargedPaise;
  const legs: AllocatedBundleLeg[] = rawLegs.map((l, idx) => {
    const isLast = idx === rawLegs.length - 1;
    const share = isLast
      ? Math.max(1, remaining)
      : Math.max(1, Math.round((totalChargedPaise * l.normalPaise) / totalWeight));
    remaining -= share;
    return {
      service: l.service,
      quantity: l.quantity,
      label: l.label,
      normalPaise: l.normalPaise,
      chargedPaise: share,
      wholesaleCostPaise: l.wholesaleCostPaise,
      sellPer1kPaise: l.sellPer1kPaise,
      inRange: l.inRange,
    };
  });

  const savingsPaise = Math.max(0, normalTotalPaise - bundlePricePaise);
  const savingsPct =
    normalTotalPaise > 0 ? Math.min(MAX_VIP_DISCOUNT_HARD_CAP, Math.round((savingsPaise / normalTotalPaise) * 100)) : 0;
  const netProfitPaise = totalChargedPaise - totalWholesalePaise;
  const profitMarginPct =
    totalWholesalePaise > 0
      ? Number(((netProfitPaise / totalWholesalePaise) * 100).toFixed(1))
      : 100;

  return {
    bundle,
    legs,
    normalTotalPaise,
    bundlePricePaise,
    vaultRedeemedPaise,
    vaultEarnedPaise,
    totalChargedPaise,
    savingsPaise,
    savingsPct,
    appliedDiscountPct: profitFloorClamped ? savingsPct : desiredDiscountPct,
    totalWholesalePaise,
    minProfitFloorPaise,
    netProfitPaise,
    profitMarginPct,
    profitFloorClamped,
    isBelowProfitFloor,
    outOfRangeError,
  };
}

export function allocateBundleLegs(
  bundle: CreatorBundle,
  liveWholesaleRates?: Map<number, number> | null,
  catalogServices?: PackCatalogCandidate[],
): PackPricingResult {
  return calculatePackPricing({
    bundle,
    catalogServices: catalogServices ?? CURATED_SERVICES,
    liveWholesaleRates,
  });
}

export const WEEKLY_STREAK_TARGET_ORDERS = 3;
export const WEEKLY_STREAK_TARGET_SPEND_PAISE = 1500; // ₹15.00
export const WEEKLY_STREAK_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
export const REFILL_COOLDOWN_MS = 24 * 60 * 60 * 1000;

export function computeWeeklyStreakStatus(params: {
  orders: Array<{ status: string; chargedPaise: number; createdAt: Date | string }>;
  lastClaimAt: Date | string | null;
  now?: number;
}): {
  paidOrdersCount: number;
  targetOrders: number;
  spentPaise: number;
  targetSpendPaise: number;
  eligible: boolean;
  claimedThisWeek: boolean;
  nextClaimAvailableAt: string | null;
} {
  const nowMs = params.now ?? Date.now();
  const windowStartMs = nowMs - WEEKLY_STREAK_WINDOW_MS;
  const lastClaimMs = params.lastClaimAt ? new Date(params.lastClaimAt).getTime() : null;
  const claimedThisWeek = Boolean(lastClaimMs !== null && lastClaimMs >= windowStartMs);

  const qualifyingSinceMs =
    lastClaimMs !== null && lastClaimMs > windowStartMs ? lastClaimMs : windowStartMs;

  let paidOrdersCount = 0;
  let spentPaise = 0;
  for (const ord of params.orders) {
    if (ord.status === 'Refunded' || ord.chargedPaise <= 0) continue;
    const createdMs = new Date(ord.createdAt).getTime();
    if (Number.isFinite(createdMs) && createdMs >= qualifyingSinceMs && createdMs <= nowMs) {
      paidOrdersCount += 1;
      spentPaise += ord.chargedPaise;
    }
  }

  const eligible =
    !claimedThisWeek &&
    paidOrdersCount >= WEEKLY_STREAK_TARGET_ORDERS &&
    spentPaise >= WEEKLY_STREAK_TARGET_SPEND_PAISE;

  return {
    paidOrdersCount,
    targetOrders: WEEKLY_STREAK_TARGET_ORDERS,
    spentPaise,
    targetSpendPaise: WEEKLY_STREAK_TARGET_SPEND_PAISE,
    eligible,
    claimedThisWeek,
    nextClaimAvailableAt:
      claimedThisWeek && lastClaimMs !== null
        ? new Date(lastClaimMs + WEEKLY_STREAK_WINDOW_MS).toISOString()
        : null,
  };
}

export function getRefillCooldownRemainingMs(
  refillRequestedAt?: Date | string | null,
  now?: number,
): number {
  if (!refillRequestedAt) return 0;
  const ts = new Date(refillRequestedAt).getTime();
  if (!Number.isFinite(ts)) return 0;
  const remaining = ts + REFILL_COOLDOWN_MS - (now ?? Date.now());
  return Math.max(0, remaining);
}

export function computeRealDeliveredCount(params: {
  status: string;
  quantity: number;
  remains: number | null;
}): number {
  const safeQty = Math.max(0, Math.floor(params.quantity));
  if (params.status === 'Completed') return safeQty;
  if (params.status === 'Refunded') return 0;
  if (
    typeof params.remains === 'number' &&
    Number.isFinite(params.remains) &&
    params.remains > 0 &&
    params.remains < safeQty
  ) {
    return safeQty - Math.floor(params.remains);
  }
  return 0;
}

export function formatEtaLabel(
  minutesRemaining: number,
  mode: 'live' | 'avg' = 'live',
): string {
  const mins = Math.max(0, Math.round(minutesRemaining));
  if (mins <= 2) {
    return mode === 'live' ? 'Finishing soon · live speed' : 'Starting soon · live service speed';
  }
  const suffix = mode === 'live' ? 'left · live speed' : '· live service speed';
  const prefix = mode === 'live' ? 'Est.' : 'Avg.';
  if (mins < 60) return `${prefix} ~${mins}m ${suffix}`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (remMins === 0) return `${prefix} ~${hrs}h ${suffix}`;
  return `${prefix} ~${hrs}h ${remMins}m ${suffix}`;
}

export function computeOrderEta(params: {
  status: string;
  quantity: number;
  deliveredCount: number;
  createdAt: Date | string;
  averageTimeMinutes?: number | null;
  now?: number;
}): {
  estimatedMinutesRemaining: number | null;
  estimatedCompletionLabel: string;
} {
  if (params.status === 'Completed') {
    return { estimatedMinutesRemaining: 0, estimatedCompletionLabel: 'Delivered' };
  }
  if (params.status === 'Refunded') {
    return { estimatedMinutesRemaining: null, estimatedCompletionLabel: 'Refunded' };
  }
  if (params.status === 'Canceled') {
    return { estimatedMinutesRemaining: null, estimatedCompletionLabel: 'Canceled' };
  }
  if (params.status === 'Partial') {
    return { estimatedMinutesRemaining: 0, estimatedCompletionLabel: 'Partially delivered' };
  }

  const nowMs = params.now ?? Date.now();
  const createdMs = new Date(params.createdAt).getTime();
  const elapsedMinutes = Number.isFinite(createdMs)
    ? Math.max(0.5, (nowMs - createdMs) / 60000)
    : 1;

  const avgMin =
    typeof params.averageTimeMinutes === 'number' &&
    Number.isFinite(params.averageTimeMinutes) &&
    params.averageTimeMinutes > 0
      ? params.averageTimeMinutes
      : null;

  const safeQty = Math.max(1, Math.floor(params.quantity));
  const delivered = Math.max(0, Math.min(safeQty, Math.floor(params.deliveredCount)));

  // Real observed delivery speed (zero fake guesses)
  if (delivered > 0 && delivered < safeQty) {
    const remaining = safeQty - delivered;
    const observedRatePerMin = delivered / elapsedMinutes;
    const rawEst = Math.ceil(remaining / observedRatePerMin);
    const clamped = Math.max(1, Math.min(7 * 24 * 60, rawEst));
    return {
      estimatedMinutesRemaining: clamped,
      estimatedCompletionLabel: formatEtaLabel(clamped, 'live'),
    };
  }

  // Pre-delivery: strictly use live supplier average_time minus elapsed minutes
  if (avgMin !== null) {
    const remaining = Math.ceil(avgMin - elapsedMinutes);
    if (remaining <= 2) {
      return {
        estimatedMinutesRemaining: 2,
        estimatedCompletionLabel: formatEtaLabel(2, 'avg'),
      };
    }
    const clamped = Math.max(1, Math.min(7 * 24 * 60, remaining));
    return {
      estimatedMinutesRemaining: clamped,
      estimatedCompletionLabel: formatEtaLabel(clamped, 'avg'),
    };
  }

  // Honest fallback when supplier does not report average_time (zero guessed timer)
  return {
    estimatedMinutesRemaining: null,
    estimatedCompletionLabel: 'Waiting for first count',
  };
}

export interface CompletedGrowthProof {
  hasBeforeAfter: boolean;
  beforeCount: number | null;
  afterCount: number | null;
  addedCount: number;
  label: string;
}

export function computeCompletedGrowthProof(params: {
  status: string;
  quantity: number;
  deliveredCount?: number | null;
  startCount?: number | null;
}): CompletedGrowthProof | null {
  if (params.status !== 'Completed') return null;
  const addedCount = Math.max(
    1,
    Math.floor(
      typeof params.deliveredCount === 'number' && params.deliveredCount > 0
        ? params.deliveredCount
        : params.quantity,
    ),
  );
  if (
    typeof params.startCount === 'number' &&
    Number.isFinite(params.startCount) &&
    params.startCount > 0
  ) {
    const beforeCount = Math.floor(params.startCount);
    const afterCount = beforeCount + addedCount;
    return {
      hasBeforeAfter: true,
      beforeCount,
      afterCount,
      addedCount,
      label: `Before: ${beforeCount.toLocaleString('en-IN')} → After: ${afterCount.toLocaleString('en-IN')} (+${addedCount.toLocaleString('en-IN')} delivered)`,
    };
  }
  return {
    hasBeforeAfter: false,
    beforeCount: null,
    afterCount: null,
    addedCount,
    label: `+${addedCount.toLocaleString('en-IN')} delivered`,
  };
}

export function formatRelativeSyncAgo(
  iso?: string | Date | null,
  nowMs = Date.now(),
): string {
  if (!iso) return 'Synced live';
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return 'Synced live';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 5) return 'Last synced just now';
  if (diffSec < 60) return `Last synced ${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Last synced ${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `Last synced ${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `Last synced ${diffDays}d ago`;
}

export function sanitizeIdempotencyKey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length < 8 || trimmed.length > 80) return null;
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(trimmed)) return null;
  return trimmed;
}

export const PLATFORM_PICKER_BUCKETS: Partial<Record<Platform, readonly string[]>> = {
  Instagram: [
    'Reel Views',
    'Post & Reach',
    'Story Views',
    'Likes',
    'Followers',
    'Comments & Saves',
  ],
  YouTube: ['Shorts', 'Video Views', 'Subscribers', 'Likes'],
  Facebook: ['Reel Views', 'Post & Video', 'Followers & Page'],
  Telegram: ['Channel Members', 'Post Views', 'Reactions'],
};

export function getPlatformPickerBucket(service: {
  platform: Platform;
  subCategory?: string | null;
  linkType?: ServiceLinkType | null;
  name: string;
  tag?: string | null;
}): string {
  const sub =
    service.subCategory ||
    deriveServiceSubCategory(service.name, service.tag, service.subCategory, service.platform);
  const linkType =
    service.linkType ?? deriveServiceLinkType(service.platform, sub, service.name, service.tag);
  const ctx = `${sub} ${service.name} ${service.tag ?? ''}`.toLowerCase();

  if (service.platform === 'Instagram') {
    if (linkType === 'ig_story' || sub === 'Story Views') {
      return 'Story Views';
    }
    if (linkType === 'ig_profile' || sub === 'Followers' || sub === 'Broadcast Channel') {
      return 'Followers';
    }
    if (
      sub === 'Saves' ||
      sub === 'Comments & Shares' ||
      /\b(comments?|saves?|shares?|bookmarks?)\b/.test(ctx)
    ) {
      return 'Comments & Saves';
    }
    if (
      sub === 'Likes' ||
      (/\blikes?\b/.test(ctx) && !/\b(views?|reach|impressions?|explore|followers?)\b/.test(ctx))
    ) {
      return 'Likes';
    }
    if (
      /\b(reach|impressions?|explore|profile\s*visits?|insights?)\b/.test(ctx) ||
      linkType === 'ig_post_only'
    ) {
      return 'Post & Reach';
    }
    if (
      linkType === 'ig_reel_only' ||
      /\b(reel|reels|igtv|video\s*views?|live\s*views?)\b/.test(ctx)
    ) {
      return 'Reel Views';
    }
    return 'Post & Reach';
  }

  if (service.platform === 'YouTube') {
    if (linkType === 'yt_shorts' || sub === 'Shorts' || /\bshorts?\b/.test(ctx)) {
      return 'Shorts';
    }
    if (linkType === 'yt_channel' || sub === 'Subscribers') {
      return 'Subscribers';
    }
    if (
      sub === 'Likes' ||
      (/\blikes?\b/.test(ctx) && !/\b(views?|watch\s*time|subscribers?|shorts?)\b/.test(ctx))
    ) {
      return 'Likes';
    }
    return 'Video Views';
  }

  if (service.platform === 'Facebook') {
    if (linkType === 'fb_page' || sub === 'Followers') {
      return 'Followers & Page';
    }
    if (
      linkType === 'fb_reel' ||
      (/\b(reel|reels)\b/.test(ctx) && !/\b(video|post|posts|photo|watch|monetiz)\b/.test(ctx))
    ) {
      return 'Reel Views';
    }
    return 'Post & Video';
  }

  if (service.platform === 'Telegram') {
    if (sub === 'Reactions' || /\b(reactions?|emoji|poll|votes?)\b/.test(ctx)) {
      return 'Reactions';
    }
    if (linkType === 'tg_channel' || sub === 'Members' || sub === 'Subscribers') {
      return 'Channel Members';
    }
    return 'Post Views';
  }

  return sub;
}

export interface PlatformPickerChip {
  id: string;
  label: string;
  count: number;
}

export function getPlatformPickerChips<
  T extends {
    platform: Platform;
    subCategory?: string | null;
    linkType?: ServiceLinkType | null;
    name: string;
    tag?: string | null;
    hidden?: boolean;
  },
>(platform: Platform, platformServices: T[]): PlatformPickerChip[] {
  const active = platformServices.filter((s) => !s.hidden && s.platform === platform);
  const counts = new Map<string, number>();
  for (const svc of active) {
    const bucket = getPlatformPickerBucket(svc);
    counts.set(bucket, (counts.get(bucket) ?? 0) + 1);
  }

  const preferredOrder = PLATFORM_PICKER_BUCKETS[platform];
  const orderedLabels: string[] = [];
  if (preferredOrder) {
    for (const label of preferredOrder) {
      if ((counts.get(label) ?? 0) > 0) {
        orderedLabels.push(label);
      }
    }
    for (const label of counts.keys()) {
      if (!orderedLabels.includes(label)) {
        orderedLabels.push(label);
      }
    }
  } else {
    for (const sub of SERVICE_SUBCATEGORIES) {
      if ((counts.get(sub) ?? 0) > 0) {
        orderedLabels.push(sub);
      }
    }
    for (const label of counts.keys()) {
      if (!orderedLabels.includes(label)) {
        orderedLabels.push(label);
      }
    }
  }

  const chips: PlatformPickerChip[] = orderedLabels.map((label) => ({
    id: label,
    label,
    count: counts.get(label) ?? 0,
  }));
  if (active.length === 0) return [];
  return [{ id: 'All', label: 'All', count: active.length }, ...chips];
}

export function pickFirstOrderTopServices<
  T extends {
    id: number;
    platform: Platform;
    subCategory?: string | null;
    linkType?: ServiceLinkType | null;
    tag?: string | null;
    hidden?: boolean;
    isCustom?: boolean;
    refillProtected?: boolean;
    minQty: number;
    effectiveSellPer1kPaise?: number;
    sellPer1kPaise: number;
    name: string;
  },
>(services: T[], platform: Platform, limit = 3, selectedBucket = 'All'): T[] {
  const candidates = services.filter((svc) => {
    if (svc.hidden || svc.platform !== platform || svc.minQty > 1000) return false;
    if (selectedBucket && selectedBucket !== 'All') {
      return getPlatformPickerBucket(svc) === selectedBucket;
    }
    return true;
  });
  if (candidates.length === 0) return [];
  const scored = candidates.map((svc) => {
    let score = 0;
    if (!svc.isCustom) score += 30;
    if (svc.refillProtected) score += 20;
    if (svc.minQty <= 100) score += 15;
    const rate = svc.effectiveSellPer1kPaise ?? svc.sellPer1kPaise;
    if (rate <= 2500) score += 18;
    else if (rate <= 15000) score += 10;
    if (/\b(reel|views|likes|followers|members|subscribers|reach|shorts)\b/i.test(svc.name)) score += 6;
    return { svc, score, rate };
  });
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.rate - b.rate;
  });
  return scored.slice(0, Math.max(1, limit)).map((entry) => entry.svc);
}

export function computeUltraOrderSavingsPaise(params: {
  service: CuratedService;
  quantity: number;
  currentPayablePaise: number;
  membershipTier: MembershipTier;
  spendLadderPct?: number;
  hotStreakPct?: number;
  vaultBalancePaise?: number;
  globalMarkupPct?: number;
  customSellPer1kPaise?: number | null;
  effectiveSellPer1kPaise?: number | null;
}): number {
  if (params.membershipTier === 'ultra') return 0;
  const ultraPricing = calculateOrderPricing({
    service: params.service,
    quantity: params.quantity,
    membershipDiscountPct: MEMBERSHIP_PLANS.ultra.discountPct,
    spendLadderPct: params.spendLadderPct ?? 0,
    hotStreakPct: params.hotStreakPct ?? 0,
    vaultBalancePaise: params.vaultBalancePaise ?? 0,
    globalMarkupPct: params.globalMarkupPct ?? 75,
    customSellPer1kPaise: params.customSellPer1kPaise ?? null,
    effectiveSellPer1kPaise: params.effectiveSellPer1kPaise ?? null,
  });
  if (ultraPricing.isBelowProfitFloor) return 0;
  const savings = Math.max(0, params.currentPayablePaise - ultraPricing.chargedPaise);
  return savings >= 200 ? savings : 0;
}

export const MAX_SCREENSHOT_DATA_URL_BYTES = 200 * 1024; // 200 KB max

export function validateScreenshotDataUrl(
  raw: unknown,
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === null || raw === undefined || raw === '') {
    return { ok: true, value: null };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Invalid payment screenshot format.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, value: null };
  }
  if (trimmed.length > MAX_SCREENSHOT_DATA_URL_BYTES) {
    return {
      ok: false,
      error: 'Payment screenshot thumbnail is too large (max 200 KB). Please try another image.',
    };
  }
  if (!/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return {
      ok: false,
      error: 'Payment screenshot must be a valid JPEG, PNG, or WebP image.',
    };
  }
  return { ok: true, value: trimmed };
}

export function buildWhatsAppDepositUrl(params: {
  whatsappSupport: string;
  amountInr: number;
  utr: string;
  userName: string;
  userEmail: string;
  aiVerified: boolean;
  hasScreenshot?: boolean;
}): string {
  const digits = params.whatsappSupport.replace(/\D/g, '') || '917696912501';
  const amountLabel = Number.isInteger(params.amountInr)
    ? `₹${params.amountInr.toLocaleString('en-IN')}`
    : `₹${params.amountInr.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const aiStatus = params.aiVerified ? 'Verified ✓' : 'Manual';
  const reminder = params.hasScreenshot
    ? '(Screenshot attached in app — tap Send to notify admin)'
    : '(Submitted in app — tap Send to notify admin)';

  const message = [
    'GOD PANEL · New UPI Deposit',
    `Amount: ${amountLabel}`,
    `12-Digit UTR: ${params.utr.trim()}`,
    `User: ${params.userName.trim()} (${params.userEmail.trim()})`,
    `AI Screenshot Check: ${aiStatus}`,
    reminder,
  ].join('\n');

  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export function deriveServiceSubCategory(
  name: string,
  tag?: string | null,
  explicitSubCategory?: string | null,
  platform?: Platform | null,
): ServiceSubCategory {
  if (
    explicitSubCategory &&
    (SERVICE_SUBCATEGORIES as readonly string[]).includes(explicitSubCategory)
  ) {
    return explicitSubCategory as ServiceSubCategory;
  }
  const text = `${name} ${tag ?? ''}`.toLowerCase();
  const plat = (platform ?? '').toLowerCase();

  // Platform-specific sub-categories first
  if (plat === 'snapchat' || /\bsnapchat\b/.test(text)) {
    if (/\bspotlight\b/.test(text)) return 'Spotlight Views';
    if (/\bstory|stories\b/.test(text)) return 'Story Views';
    if (/\b(followers?|subscribers?|friends?)\b/.test(text)) return 'Followers';
    return 'Spotlight Views';
  }
  if (plat === 'spotify' || /\bspotify\b/.test(text)) {
    if (/\bmonthly\s*listeners?\b/.test(text)) return 'Monthly Listeners';
    if (/\b(saves?|saved|playlist\s*followers?)\b/.test(text)) return 'Saves';
    if (/\b(plays?|streams?|track\s*plays?)\b/.test(text)) return 'Plays';
    if (/\bfollowers?\b/.test(text)) return 'Followers';
    return 'Plays';
  }
  if (plat === 'threads' || /\bthreads\b/.test(text)) {
    if (/\blikes?\b/.test(text)) return 'Likes';
    if (/\bfollowers?\b/.test(text)) return 'Followers';
    return 'Followers';
  }
  if (plat === 'linkedin' || /\blinkedin\b/.test(text)) {
    if (/\b(likes?|reactions?)\b/.test(text)) return 'Post Likes';
    if (/\b(followers?|connections?)\b/.test(text)) return 'Followers';
    return 'Followers';
  }

  // Instagram & YouTube specialized sub-categories
  if (/\bbroadcast\s*channel\b/.test(text)) return 'Broadcast Channel';
  if (/\bstory\s*views?|stories\s*views?\b/.test(text)) return 'Story Views';
  if (/\bshorts?\b/.test(text)) return 'Shorts';
  if (/\blive\s*(stream\s*)?viewers?\b/.test(text) || (plat === 'youtube' && /\blive\b/.test(text) && /\bview/.test(text))) {
    return 'Live Viewers';
  }
  if (/\blive\s*(video\s*)?views?\b/.test(text) || (plat === 'instagram' && /\blive\b/.test(text))) {
    return 'Live Views';
  }
  if (/\b(post\s*)?saves?\b/.test(text) && !/\b(comments?|shares?)\b/.test(text)) {
    return 'Saves';
  }
  if (/\bspotlight\b/.test(text)) return 'Spotlight Views';
  if (/\bmonthly\s*listeners?\b/.test(text)) return 'Monthly Listeners';
  if (/\b(track\s*)?plays?\b/.test(text) && !/\bviews?\b/.test(text)) return 'Plays';

  // Core universal sub-categories
  if (/\b(watch\s*time|watch\s*hours?|monetiz\w*\s*hours?)\b/.test(text)) {
    return 'Watch Time';
  }
  if (/\b(subscribers?|subs\b)\b/.test(text)) {
    return 'Subscribers';
  }
  if (/\b(members?|channel\s*join|group\s*join)\b/.test(text)) {
    return 'Members';
  }
  if (/\b(reactions?|emoji|poll\s*votes?|votes?)\b/.test(text)) {
    return 'Reactions';
  }
  if (/\b(comments?|shares?|retweets?|reposts?|bookmarks?)\b/.test(text)) {
    return 'Comments & Shares';
  }
  if (/\b(followers?|fans?)\b/.test(text)) {
    return 'Followers';
  }
  if (/\b(likes?|hearts?)\b/.test(text)) {
    return 'Likes';
  }
  return 'Views';
}

export function getAvailablePlatforms(
  services: Array<{ platform: Platform; hidden?: boolean }>,
): Platform[] {
  const activeServices = services.filter((s) => !s.hidden);
  const ordered: Platform[] = [];
  const preferredOrder: Platform[] = [...PLATFORMS, ...EXPANDED_PLATFORMS];
  for (const plat of preferredOrder) {
    if (activeServices.some((s) => s.platform === plat)) {
      ordered.push(plat);
    }
  }
  for (const svc of activeServices) {
    if (svc.platform && !ordered.includes(svc.platform)) {
      ordered.push(svc.platform);
    }
  }
  return ordered;
}

const STRICT_PLATFORM_MATCHERS: Array<{ platform: Platform; test: (combined: string, category: string, name: string) => boolean }> = [
  { platform: 'Facebook', test: (combined) => /\b(facebook|fb)\b/i.test(combined) },
  { platform: 'Instagram', test: (combined) => /\b(instagram|insta|ig)\b/i.test(combined) },
  { platform: 'YouTube', test: (combined) => /\b(youtube|yt)\b/i.test(combined) },
  { platform: 'Telegram', test: (combined) => /\b(telegram|tg)\b/i.test(combined) },
  { platform: 'WhatsApp', test: (combined) => /\b(whatsapp|wa)\b/i.test(combined) },
  {
    platform: 'X',
    test: (combined, category, name) =>
      /\b(twitter|x\.com)\b/i.test(combined) ||
      /^\s*x(?:\s|\/|-|:|\|)/i.test(category) ||
      /^\s*x(?:\s|\/|-|:|\|)/i.test(name),
  },
  { platform: 'TikTok', test: (combined) => /\b(tiktok|tik\s*tok)\b/i.test(combined) },
  { platform: 'Snapchat', test: (combined) => /\b(snapchat|snap)\b/i.test(combined) },
  { platform: 'Spotify', test: (combined) => /\b(spotify)\b/i.test(combined) },
  { platform: 'Threads', test: (combined) => /\b(threads)\b/i.test(combined) },
  { platform: 'LinkedIn', test: (combined) => /\b(linkedin)\b/i.test(combined) },
  { platform: 'Discord', test: (combined) => /\b(discord)\b/i.test(combined) },
  { platform: 'Twitch', test: (combined) => /\b(twitch)\b/i.test(combined) },
  { platform: 'Pinterest', test: (combined) => /\b(pinterest)\b/i.test(combined) },
];

export function matchExplicitPlatforms(category: string, name: string): Platform[] {
  const cat = String(category ?? '').trim();
  const nm = String(name ?? '').trim();
  const combined = `${cat} ${nm}`.trim();
  if (!combined) return [];
  const matched: Platform[] = [];
  for (const matcher of STRICT_PLATFORM_MATCHERS) {
    if (matcher.test(combined, cat, nm)) {
      matched.push(matcher.platform);
    }
  }
  return matched;
}

export function classifySupplierServicePlatform(
  category: string,
  name: string,
): {
  platform: Platform | null;
  matchedPlatforms: Platform[];
  conflict: boolean;
} {
  const matchedPlatforms = matchExplicitPlatforms(category, name);
  if (matchedPlatforms.length === 1) {
    return {
      platform: matchedPlatforms[0],
      matchedPlatforms,
      conflict: false,
    };
  }
  return {
    platform: null,
    matchedPlatforms,
    conflict: matchedPlatforms.length >= 2,
  };
}

export function detectPlatformFromCategoryOrName(category: string, name: string): Platform {
  const classified = classifySupplierServicePlatform(category, name);
  return classified.platform ?? 'Other';
}

export function formatServiceDisplayTitle(platform: Platform, name: string): string {
  const cleanName = String(name ?? '').trim();
  if (!cleanName) return String(platform ?? '').trim();
  const explicitInName = matchExplicitPlatforms('', cleanName);
  if (explicitInName.length > 0) {
    return cleanName;
  }
  const platTrim = String(platform ?? '').trim();
  if (!platTrim) return cleanName;
  if (cleanName.toLowerCase().startsWith(`${platTrim.toLowerCase()} `)) {
    return cleanName;
  }
  return `${platTrim} ${cleanName}`;
}

export function isMisclassifiedImportedService(row: {
  platform: string;
  name: string;
}): boolean {
  const storedPlatform = String(row.platform ?? '').trim();
  const storedName = String(row.name ?? '').trim();
  if (!storedPlatform || storedPlatform === 'Other' || !storedName) {
    return true;
  }
  const matchedInName = matchExplicitPlatforms('', storedName);
  if (matchedInName.length >= 2) {
    return true;
  }
  if (
    matchedInName.length === 1 &&
    matchedInName[0].toLowerCase() !== storedPlatform.toLowerCase()
  ) {
    return true;
  }
  return false;
}


export type ImporterQuickPresetId =
  | 'all'
  | 'snapchat'
  | 'spotify'
  | 'threads'
  | 'linkedin'
  | 'ig_extras'
  | 'yt_extras';

export const IMPORTER_QUICK_PRESETS: Array<{
  id: ImporterQuickPresetId;
  label: string;
}> = [
  { id: 'all', label: 'All Live' },
  { id: 'snapchat', label: 'Snapchat' },
  { id: 'spotify', label: 'Spotify' },
  { id: 'threads', label: 'Threads' },
  { id: 'linkedin', label: 'LinkedIn' },
  { id: 'ig_extras', label: 'IG Stories/Saves/Live' },
  { id: 'yt_extras', label: 'YT Shorts/Live' },
];

export function matchesImporterPreset(
  item: { name: string; category: string; suggestedPlatform: Platform; suggestedSubCategory?: ServiceSubCategory },
  presetId: ImporterQuickPresetId,
): boolean {
  if (presetId === 'all') return true;
  const text = `${item.category} ${item.name}`.toLowerCase();
  if (presetId === 'snapchat') return item.suggestedPlatform === 'Snapchat' || /\bsnapchat\b/.test(text);
  if (presetId === 'spotify') return item.suggestedPlatform === 'Spotify' || /\bspotify\b/.test(text);
  if (presetId === 'threads') return item.suggestedPlatform === 'Threads' || /\bthreads\b/.test(text);
  if (presetId === 'linkedin') return item.suggestedPlatform === 'LinkedIn' || /\blinkedin\b/.test(text);
  if (presetId === 'ig_extras') {
    const isIg = item.suggestedPlatform === 'Instagram' || /\b(instagram|ig\b)\b/.test(text);
    return isIg && /\b(story|stories|saves?|saved|live|broadcast\s*channel)\b/.test(text);
  }
  if (presetId === 'yt_extras') {
    const isYt = item.suggestedPlatform === 'YouTube' || /\b(youtube|yt\b)\b/.test(text);
    return isYt && /\b(shorts?|live\s*(stream|viewer|view|concurrent)?)\b/.test(text);
  }
  return true;
}

export function getIstDateKey(now = new Date()): string {
  const istMs = now.getTime() + 330 * 60 * 1000;
  const ist = new Date(istMs);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const d = String(ist.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function pickDailyFlashDeal<
  T extends CuratedService & { effectiveSellPer1kPaise?: number; hidden?: boolean },
>(
  services: T[],
  dateKey = getIstDateKey(),
): { service: T; dateKey: string; marginPct: number } | null {
  const eligible = services.filter((s) => {
    if (s.hidden) return false;
    const sell =
      typeof s.effectiveSellPer1kPaise === 'number' && s.effectiveSellPer1kPaise > 0
        ? s.effectiveSellPer1kPaise
        : s.sellPer1kPaise;
    const wholesale = Math.max(1, s.apiPer1kPaise);
    return sell >= Math.ceil(wholesale * 1.55);
  });

  if (eligible.length === 0) return null;

  let hash = 2166136261;
  for (let i = 0; i < dateKey.length; i++) {
    hash ^= dateKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const index = Math.abs(hash) % eligible.length;
  const service = eligible[index];
  const sell =
    typeof service.effectiveSellPer1kPaise === 'number' && service.effectiveSellPer1kPaise > 0
      ? service.effectiveSellPer1kPaise
      : service.sellPer1kPaise;
  const marginPct = Number((((sell - service.apiPer1kPaise) / Math.max(1, service.apiPer1kPaise)) * 100).toFixed(1));
  return { service, dateKey, marginPct };
}

/**
 * High-Trust Reasonable 3-Tier Smart Markup Engine (rounded cleanly to whole rupees):
 * - Micro (wholesale <= ₹5 / 1k): 2.0x–2.2x markup -> ₹3–₹10 / 1k retail (e.g. ₹0.05–₹2 -> ₹3–₹5 / 1k)
 * - Mid (wholesale ₹5.01–₹50 / 1k): 1.55x–1.65x markup -> whole rupees (e.g. ₹30 -> ₹49 / 1k)
 * - Premium (wholesale > ₹50 / 1k): 1.45x–1.50x markup -> whole rupees (e.g. ₹100 -> ₹149 / 1k)
 * Always guarantees >= +35% net profit floor.
 */
export function calculateSmart3TierRetail(wholesalePer1kPaise: number): {
  retailPer1kPaise: number;
  tier: SmartMarkupTier;
  multiplier: number;
  label: string;
} {
  const safeWholesale = Math.max(1, Math.round(wholesalePer1kPaise));
  const minFloorForProfit = Math.ceil(computeMinProfitFloorPaise(safeWholesale) / 100) * 100;

  // Tier 1: Micro Services (wholesale <= ₹5 per 1K): 2.0x–2.2x markup -> super-affordable ₹3–₹10 / 1K
  if (safeWholesale <= 500) {
    const mult = safeWholesale <= 250 ? 2.2 : safeWholesale <= 400 ? 2.1 : 2.0;
    const rawWhole = Math.ceil((safeWholesale * mult) / 100) * 100;
    const retailPer1kPaise = Math.max(minFloorForProfit, Math.min(1000, Math.max(300, rawWhole)));
    return {
      retailPer1kPaise,
      tier: 'Micro',
      multiplier: Number((retailPer1kPaise / safeWholesale).toFixed(2)),
      label: 'Micro (2.0x–2.2x)',
    };
  }

  // Tier 2: Mid Services (wholesale ₹5.01–₹50 per 1K): 1.55x–1.65x markup rounded cleanly to whole rupees
  if (safeWholesale <= 5000) {
    const mult = safeWholesale <= 1500 ? 1.65 : safeWholesale <= 3500 ? 1.62 : 1.59;
    const rawWhole = Math.ceil((safeWholesale * mult) / 100) * 100;
    const retailPer1kPaise = Math.max(minFloorForProfit, rawWhole);
    return {
      retailPer1kPaise,
      tier: 'Mid',
      multiplier: mult,
      label: `Mid (${mult.toFixed(2)}x)`,
    };
  }

  // Tier 3: Premium Services (wholesale > ₹50 per 1K): 1.45x–1.50x markup rounded cleanly to whole rupees
  const mult = safeWholesale <= 15000 ? 1.49 : 1.46;
  const rawWhole = Math.ceil((safeWholesale * mult) / 100) * 100;
  const retailPer1kPaise = Math.max(minFloorForProfit, rawWhole);
  return {
    retailPer1kPaise,
    tier: 'Premium',
    multiplier: mult,
    label: `Premium (${mult.toFixed(2)}x)`,
  };
}

export function calculateImportedRetailPaise(
  wholesalePer1kPaise: number,
  _markupPct?: number,
  _minFloorPaise?: number,
): number {
  return calculateSmart3TierRetail(wholesalePer1kPaise).retailPer1kPaise;
}

export const MAX_PROMO_BONUS_PAISE = 50000; // ₹500 max bonus per code
export const MAX_PROMO_BONUS_RATIO = 0.2; // max 20% of minDepositPaise

export function validatePromoCodeConfig(params: {
  code: string;
  bonusInr: number;
  minDepositInr: number;
  maxUses: number;
}):
  | {
      ok: true;
      code: string;
      bonusPaise: number;
      minDepositPaise: number;
      maxUses: number;
    }
  | { ok: false; error: string } {
  const code = params.code
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');
  if (code.length < 3 || code.length > 24) {
    return { ok: false, error: 'Promo code must be 3–24 letters or numbers (e.g. LAUNCH10).' };
  }
  if (!Number.isFinite(params.minDepositInr) || params.minDepositInr < 29) {
    return { ok: false, error: 'Minimum qualifying deposit must be at least ₹29.' };
  }
  if (!Number.isFinite(params.bonusInr) || params.bonusInr < 1) {
    return { ok: false, error: 'Bonus amount must be at least ₹1.' };
  }
  const minDepositPaise = Math.round(params.minDepositInr * 100);
  const bonusPaise = Math.round(params.bonusInr * 100);
  if (bonusPaise > MAX_PROMO_BONUS_PAISE) {
    return { ok: false, error: 'Promo bonus cannot exceed ₹500 per code.' };
  }
  const maxAllowedForDeposit = Math.floor(minDepositPaise * MAX_PROMO_BONUS_RATIO);
  if (bonusPaise > maxAllowedForDeposit) {
    const maxInr = Math.floor(maxAllowedForDeposit / 100);
    return {
      ok: false,
      error: `Profit Safety Guard: bonus cannot exceed 20% of ₹${Math.round(params.minDepositInr)} min deposit (max ₹${maxInr}).`,
    };
  }
  const maxUses = Math.floor(params.maxUses);
  if (!Number.isFinite(maxUses) || maxUses < 1 || maxUses > 10000) {
    return { ok: false, error: 'Max uses must be between 1 and 10,000.' };
  }
  return {
    ok: true,
    code,
    bonusPaise,
    minDepositPaise,
    maxUses,
  };
}

export const MASS_ORDER_MIN_LINKS = 2;
export const MASS_ORDER_MAX_LINKS = 10;

export function parseMassOrderLinks(raw: string): {
  links: string[];
  invalidLines: string[];
} {
  const rawLines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const links: string[] = [];
  const invalidLines: string[] = [];
  for (const line of rawLines) {
    if (/^(javascript|data|vbscript|file):/i.test(line)) {
      invalidLines.push(line);
      continue;
    }
    const cleaned = normalizeTargetLink(line);
    let validHost = false;
    try {
      const parsedUrl = new URL(cleaned);
      validHost =
        (parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:') &&
        parsedUrl.hostname.includes('.');
    } catch {
      validHost = false;
    }
    if (cleaned && validHost && cleaned.length >= 8 && cleaned.length <= 512) {
      links.push(cleaned);
    } else {
      invalidLines.push(line);
    }
  }
  return { links, invalidLines };
}

export interface RawSupplierCatalogCandidate {
  serviceId: number;
  name: string;
  category: string;
  wholesalePer1kPaise: number;
  minQty: number;
  maxQty: number;
  refill: boolean;
}

export interface SelectedAutoImportService {
  serviceId: number;
  platform: Platform;
  subCategory: ServiceSubCategory;
  name: string;
  tag: string;
  apiPer1kPaise: number;
  sellPer1kPaise: number;
  minRetailFloorPer1kPaise: number;
  minQty: number;
  maxQty: number;
  refillProtected: boolean;
  markupTier: SmartMarkupTier;
}

const PLATFORM_PREFIX_PATTERNS: Record<string, RegExp> = {
  Instagram: /^(?:instagram|insta|ig)\s*[-:|·/]*\s*/i,
  YouTube: /^(?:youtube|yt)\s*[-:|·/]*\s*/i,
  Telegram: /^(?:telegram|tg)\s*[-:|·/]*\s*/i,
  WhatsApp: /^(?:whatsapp|wa)\s*[-:|·/]*\s*/i,
  Facebook: /^(?:facebook|fb)\s*[-:|·/]*\s*/i,
  X: /^(?:twitter\s*\/?\s*x|x\s*\/?\s*twitter|twitter|x)\s*[-:|·/]+\s*/i,
  Snapchat: /^(?:snapchat|snap)\s*[-:|·/]*\s*/i,
  Spotify: /^spotify\s*[-:|·/]*\s*/i,
  Threads: /^threads\s*[-:|·/]*\s*/i,
  LinkedIn: /^linkedin\s*[-:|·/]*\s*/i,
  TikTok: /^(?:tiktok|tik\s*tok)\s*[-:|·/]*\s*/i,
  Discord: /^discord\s*[-:|·/]*\s*/i,
  Twitch: /^twitch\s*[-:|·/]*\s*/i,
  Pinterest: /^pinterest\s*[-:|·/]*\s*/i,
};

export function sanitizeSupplierServiceName(rawName: string, platform?: Platform): string {
  let cleaned = String(rawName ?? '')
    // Strip URLs and domain names so upstream suppliers never leak
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\bwww\.[a-z0-9.-]+\b/gi, ' ')
    .replace(
      /\b[a-z0-9-]{2,}\.(?:com|net|org|io|in|xyz|top|pro|cc|co|site|shop|panel|store|online|club|vip|live|biz|info)\b/gi,
      ' ',
    )
    // Strip emojis, pictographs, dingbats, variation selectors, and box-drawing clutter
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\uFE0E\uFE0F\u200D]/gu, ' ')
    // Strip messy internal supplier tags and prefixes (including PVT / SERVER tags)
    .replace(/\[\s*(?:pvt|private|server\s*\d*|s\d+|id[:\s]*\d+|provider|direct|api|new|hot|cheap(?:est)?|exclusive|working|updated|best|promo|sale|vip\s*server)\s*\]/gi, ' ')
    .replace(/\(\s*(?:pvt|private|server\s*\d*|s\d+|id[:\s]*\d+|provider|direct|api)\s*\)/gi, ' ')
    .replace(/(?:^|\s)(?:pvt|private\s*server|server\s*#?\d+|s\d{1,3}|id\s*[:#]?\s*\d{2,}|#\d{2,})(?=\s|[-:|·/]|$)/gi, ' ')
    // Normalize vertical pipes and repeated decorative symbols into clean middle dots
    .replace(/\s*\|\s*/g, ' · ')
    .replace(/[★☆✦✧●•◆◇▶►➤➔➜➝➞➢➣~`^*_]+/g, ' ')
    .replace(/\(\s*\)/g, ' ')
    .replace(/\[\s*\]/g, ' ')
    .replace(/\s*·\s*(?:·\s*)+/g, ' · ')
    .replace(/\s*-\s*(?:-\s*)+/g, ' - ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\-:|·/,]+|[\s\-:|·/,]+$/g, '')
    .trim();

  if (platform && PLATFORM_PREFIX_PATTERNS[platform]) {
    const stripped = cleaned.replace(PLATFORM_PREFIX_PATTERNS[platform], '').trim();
    if (stripped.length >= 4) {
      cleaned = stripped.replace(/^[\s\-:|·/,]+/, '').trim();
    }
  }

  // Collapse any remaining trailing empty brackets or separators
  cleaned = cleaned
    .replace(/\s*[-:|·/,]+\s*$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (cleaned.length > 76) {
    const sliced = cleaned.slice(0, 76);
    const lastSpace = sliced.lastIndexOf(' ');
    cleaned = (lastSpace >= 42 ? sliced.slice(0, lastSpace) : sliced)
      .replace(/[\s\-:|·/,]+$/, '')
      .trim();
  }

  return cleaned || (platform ? `${platform} Growth Package` : 'Growth Package');
}

export function deriveCleanServiceTag(rawName: string, refill: boolean): string {
  const lower = String(rawName ?? '').toLowerCase();
  const traits: string[] = [];

  if (/\blifetime\b/.test(lower)) {
    traits.push('Lifetime Refill');
  } else if (/\b365\s*d|\b1\s*year\b/.test(lower)) {
    traits.push('365D Refill');
  } else if (/\b90\s*d/.test(lower)) {
    traits.push('90D Refill');
  } else if (/\b30\s*d/.test(lower) || refill || /\brefill\b/.test(lower)) {
    traits.push('30D Refill');
  } else if (/\b(non[\s-]*drop|no[\s-]*drop)\b/.test(lower)) {
    traits.push('Non-Drop');
  }

  if (/\b(indian?|india)\b/.test(lower)) {
    traits.push('Indian');
  } else if (/\b(instant|super\s*fast|ultra[\s-]*fast|0-\d+\s*min)\b/.test(lower)) {
    traits.push('Instant');
  } else if (/\b(hq|high\s*quality|real|active|organic)\b/.test(lower)) {
    traits.push('HQ · Real');
  } else if (/\b(global|worldwide|ww)\b/.test(lower)) {
    traits.push('Global');
  }

  if (traits.length === 0) {
    return 'Instant Start';
  }
  if (traits.length === 1) {
    traits.push(traits[0] === 'Instant' ? 'Fast Delivery' : 'Fast Start');
  }
  return traits.slice(0, 2).join(' · ').slice(0, 36);
}

const AUTO_IMPORT_PLATFORM_QUOTAS: Array<{ platform: Platform; weight: number }> = [
  { platform: 'Instagram', weight: 45 },
  { platform: 'YouTube', weight: 35 },
  { platform: 'Telegram', weight: 28 },
  { platform: 'Facebook', weight: 22 },
  { platform: 'X', weight: 18 },
  { platform: 'WhatsApp', weight: 14 },
  { platform: 'Snapchat', weight: 10 },
  { platform: 'Spotify', weight: 10 },
  { platform: 'Threads', weight: 9 },
  { platform: 'LinkedIn', weight: 9 },
];

interface ScoredAutoCandidate {
  candidate: SelectedAutoImportService;
  dedupeKey: string;
  score: number;
}

function scoreAutoImportCandidate(
  raw: RawSupplierCatalogCandidate,
  cleanName: string,
  platform: Platform,
): number {
  const text = `${raw.category} ${raw.name}`.toLowerCase();
  let score = 50;

  if (raw.refill || /\b(30\s*d|refill|lifetime)\b/.test(text)) score += 24;
  if (/\b(non[\s-]*drop|no[\s-]*drop|stable)\b/.test(text)) score += 16;
  if (/\b(indian?|india)\b/.test(text)) score += 18;
  if (/\b(instant|super\s*fast|ultra[\s-]*fast|fast)\b/.test(text)) score += 12;
  if (/\b(real|hq|high\s*quality|active|organic)\b/.test(text)) score += 10;

  if (raw.minQty <= 100) score += 12;
  else if (raw.minQty <= 500) score += 8;
  else if (raw.minQty <= 1000) score += 3;
  else if (raw.minQty > 5000) score -= 18;

  if (raw.wholesalePer1kPaise >= 20 && raw.wholesalePer1kPaise <= 40000) {
    score += 10;
  } else if (raw.wholesalePer1kPaise > 150000) {
    score -= 10;
  }

  if (cleanName.length >= 10 && cleanName.length <= 60) score += 6;
  if (platform === 'Other') score -= 20;

  if (/\b(test\s*only|disabled|down|broken|do\s*not\s*use|old\s*server|slowest)\b/.test(text)) {
    score -= 40;
  }

  return score;
}

export function selectTopBalancedServices(params: {
  rawServices: RawSupplierCatalogCandidate[];
  existingServiceIds: Iterable<number>;
  targetCount?: number;
}): {
  selected: SelectedAutoImportService[];
  platformBreakdown: Record<string, number>;
  skippedInvalid: number;
  skippedExisting: number;
} {
  const targetCount = Math.max(1, Math.min(250, Math.floor(params.targetCount ?? 200)));
  const existingSet = new Set<number>(params.existingServiceIds);
  const seenIds = new Set<number>();
  let skippedInvalid = 0;
  let skippedExisting = 0;

  const byPlatform = new Map<Platform, ScoredAutoCandidate[]>();

  for (const row of params.rawServices) {
    const serviceId = Math.floor(Number(row?.serviceId));
    const wholesale = Math.round(Number(row?.wholesalePer1kPaise));
    const minQty = Math.floor(Number(row?.minQty));
    const maxQty = Math.floor(Number(row?.maxQty));
    const rawName = typeof row?.name === 'string' ? row.name.trim() : '';

    if (
      !Number.isInteger(serviceId) ||
      serviceId <= 0 ||
      !Number.isFinite(wholesale) ||
      wholesale <= 0 ||
      !Number.isInteger(minQty) ||
      minQty <= 0 ||
      !Number.isInteger(maxQty) ||
      maxQty < minQty ||
      !rawName
    ) {
      skippedInvalid += 1;
      continue;
    }

    if (existingSet.has(serviceId) || seenIds.has(serviceId)) {
      skippedExisting += 1;
      continue;
    }
    seenIds.add(serviceId);

    const classified = classifySupplierServicePlatform(String(row.category ?? ''), rawName);
    if (!classified.platform || classified.conflict || classified.platform === 'Other') {
      skippedInvalid += 1;
      continue;
    }
    const platform = classified.platform;
    const cleanName = sanitizeSupplierServiceName(rawName, platform);
    if (isMisclassifiedImportedService({ platform, name: cleanName })) {
      skippedInvalid += 1;
      continue;
    }
    const subCategory = deriveServiceSubCategory(
      cleanName,
      String(row.category ?? ''),
      null,
      platform,
    );
    const refillProtected = Boolean(row.refill || /\b(refill|non[\s-]*drop|lifetime)\b/i.test(rawName));
    const tag = deriveCleanServiceTag(rawName, refillProtected);
    const smart = calculateSmart3TierRetail(wholesale);
    const minProfitFloor = computeMinProfitFloorPaise(wholesale);
    const sellPer1kPaise = Math.max(minProfitFloor, smart.retailPer1kPaise);
    const minRetailFloorPer1kPaise = Math.max(
      300,
      Math.ceil(minProfitFloor / 100) * 100,
    );

    const candidate: SelectedAutoImportService = {
      serviceId,
      platform,
      subCategory,
      name: cleanName,
      tag,
      apiPer1kPaise: wholesale,
      sellPer1kPaise,
      minRetailFloorPer1kPaise,
      minQty,
      maxQty,
      refillProtected,
      markupTier: smart.tier,
    };

    const dedupeKey = `${platform}::${subCategory}::${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()}`;
    const score = scoreAutoImportCandidate(row, cleanName, platform);

    const list = byPlatform.get(platform) ?? [];
    list.push({ candidate, dedupeKey, score });
    byPlatform.set(platform, list);
  }

  // Sort each platform's candidates into sub-category buckets (highest score first, then lower wholesale)
  const platformSubBuckets = new Map<Platform, ScoredAutoCandidate[][]>();
  const platformOverflow = new Map<Platform, ScoredAutoCandidate[]>();

  for (const [platform, items] of byPlatform.entries()) {
    items.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.candidate.apiPer1kPaise !== b.candidate.apiPer1kPaise) {
        return a.candidate.apiPer1kPaise - b.candidate.apiPer1kPaise;
      }
      return a.candidate.serviceId - b.candidate.serviceId;
    });

    const seenNames = new Set<string>();
    const uniquePerSub = new Map<ServiceSubCategory, ScoredAutoCandidate[]>();
    const overflow: ScoredAutoCandidate[] = [];

    for (const item of items) {
      if (seenNames.has(item.dedupeKey)) {
        overflow.push(item);
        continue;
      }
      seenNames.add(item.dedupeKey);
      const subList = uniquePerSub.get(item.candidate.subCategory) ?? [];
      subList.push(item);
      uniquePerSub.set(item.candidate.subCategory, subList);
    }

    // Order sub-category buckets consistently using SERVICE_SUBCATEGORIES
    const orderedBuckets: ScoredAutoCandidate[][] = [];
    for (const sub of SERVICE_SUBCATEGORIES) {
      const bucket = uniquePerSub.get(sub);
      if (bucket && bucket.length > 0) {
        orderedBuckets.push(bucket);
      }
    }
    platformSubBuckets.set(platform, orderedBuckets);
    platformOverflow.set(platform, overflow);
  }

  const pickRoundRobinFromPlatform = (platform: Platform, limit: number): SelectedAutoImportService[] => {
    const buckets = platformSubBuckets.get(platform);
    if (!buckets || buckets.length === 0 || limit <= 0) return [];
    const picked: SelectedAutoImportService[] = [];
    let progressed = true;
    while (picked.length < limit && progressed) {
      progressed = false;
      for (const bucket of buckets) {
        if (picked.length >= limit) break;
        const next = bucket.shift();
        if (next) {
          picked.push(next.candidate);
          progressed = true;
        }
      }
    }
    return picked;
  };

  const selected: SelectedAutoImportService[] = [];
  const selectedIds = new Set<number>();

  const pushUnique = (svc: SelectedAutoImportService): boolean => {
    if (selected.length >= targetCount || selectedIds.has(svc.serviceId)) return false;
    selectedIds.add(svc.serviceId);
    selected.push(svc);
    return true;
  };

  // Pass 1: Balanced priority quotas across the 10 key platforms
  const totalWeight = AUTO_IMPORT_PLATFORM_QUOTAS.reduce((acc, q) => acc + q.weight, 0);
  for (const { platform, weight } of AUTO_IMPORT_PLATFORM_QUOTAS) {
    if (selected.length >= targetCount) break;
    const quota = Math.max(1, Math.round((weight / totalWeight) * targetCount));
    const batch = pickRoundRobinFromPlatform(platform, Math.min(quota, targetCount - selected.length));
    for (const svc of batch) {
      pushUnique(svc);
    }
  }

  // Pass 2: Round-robin backfill across priority platforms first, then any remaining platforms
  const priorityPlatforms = AUTO_IMPORT_PLATFORM_QUOTAS.map((q) => q.platform);
  const otherPlatforms = Array.from(platformSubBuckets.keys()).filter(
    (p) => !priorityPlatforms.includes(p),
  );
  const backfillOrder: Platform[] = [...priorityPlatforms, ...otherPlatforms];

  let backfillProgressed = true;
  while (selected.length < targetCount && backfillProgressed) {
    backfillProgressed = false;
    for (const platform of backfillOrder) {
      if (selected.length >= targetCount) break;
      const nextOne = pickRoundRobinFromPlatform(platform, 1);
      if (nextOne.length > 0 && pushUnique(nextOne[0])) {
        backfillProgressed = true;
      }
    }
  }

  // Pass 3: If still below targetCount, fill from near-duplicate overflow items (still unique serviceId)
  if (selected.length < targetCount) {
    let overflowProgressed = true;
    while (selected.length < targetCount && overflowProgressed) {
      overflowProgressed = false;
      for (const platform of backfillOrder) {
        if (selected.length >= targetCount) break;
        const pool = platformOverflow.get(platform);
        const next = pool?.shift();
        if (next && pushUnique(next.candidate)) {
          overflowProgressed = true;
        }
      }
    }
  }

  const platformBreakdown: Record<string, number> = {};
  for (const svc of selected) {
    platformBreakdown[svc.platform] = (platformBreakdown[svc.platform] ?? 0) + 1;
  }

  return {
    selected,
    platformBreakdown,
    skippedInvalid,
    skippedExisting,
  };
}



