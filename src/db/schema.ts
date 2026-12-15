import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  uid: text('uid').primaryKey(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull(),
  walletBalancePaise: integer('wallet_balance_paise').notNull().default(0),
  totalSpentPaise: integer('total_spent_paise').notNull().default(0),
  vipTier: text('vip_tier').notNull().default('Starter'),
  referralCode: text('referral_code').notNull().unique(),
  referredBy: text('referred_by'),
  referralRewarded: boolean('referral_rewarded').notNull().default(false),
  welcomeBonusClaimed: boolean('welcome_bonus_claimed').notNull().default(false),
  membershipTier: text('membership_tier').notNull().default('none'),
  membershipExpiresAt: timestamp('membership_expires_at'),
  vaultBalancePaise: integer('vault_balance_paise').notNull().default(0),
  vaultExpiresAt: timestamp('vault_expires_at'),
  isAdmin: boolean('is_admin').notNull().default(false),
  isSuspended: boolean('is_suspended').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const upiDeposits = pgTable(
  'upi_deposits',
  {
    utr: text('utr').primaryKey(),
    userUid: text('user_uid')
      .references(() => users.uid)
      .notNull(),
    userEmail: text('user_email').notNull(),
    userName: text('user_name').notNull(),
    amountPaise: integer('amount_paise').notNull(),
    aiVerified: boolean('ai_verified').notNull().default(false),
    aiSummary: text('ai_summary'),
    screenshotDataUrl: text('screenshot_data_url'),
    promoCode: text('promo_code'),
    idempotencyKey: text('idempotency_key'),
    status: text('status').notNull().default('pending'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    reviewedAt: timestamp('reviewed_at'),
  },
  (table) => [
    uniqueIndex('upi_deposits_user_uid_idempotency_key_idx').on(
      table.userUid,
      table.idempotencyKey,
    ),
  ],
);

export const orders = pgTable(
  'orders',
  {
    id: serial('id').primaryKey(),
    orderCode: text('order_code').notNull().unique(),
    userUid: text('user_uid')
      .references(() => users.uid)
      .notNull(),
    serviceId: integer('service_id').notNull(),
    serviceName: text('service_name').notNull(),
    platform: text('platform').notNull(),
    link: text('link').notNull(),
    quantity: integer('quantity').notNull(),
    dripFeed: boolean('drip_feed').notNull().default(false),
    runs: integer('runs').notNull().default(1),
    intervalMinutes: integer('interval_minutes').notNull().default(60),
    basePricePaise: integer('base_price_paise').notNull(),
    vipDiscountPct: integer('vip_discount_pct').notNull().default(0),
    chargedPaise: integer('charged_paise').notNull(),
    wholesaleCostPaise: integer('wholesale_cost_paise').notNull(),
    upstreamOrderId: text('upstream_order_id'),
    status: text('status').notNull().default('Pending'),
    deliveredCount: integer('delivered_count').notNull().default(0),
    startCount: integer('start_count'),
    refillProtected: boolean('refill_protected').notNull().default(false),
    refillRequested: boolean('refill_requested').notNull().default(false),
    refillRequestedAt: timestamp('refill_requested_at'),
    priorityTier: text('priority_tier').notNull().default('standard'),
    vaultRedeemedPaise: integer('vault_redeemed_paise').notNull().default(0),
    vaultEarnedPaise: integer('vault_earned_paise').notNull().default(0),
    refundedPaise: integer('refunded_paise').notNull().default(0),
    refundedAt: timestamp('refunded_at'),
    founderNote: text('founder_note'),
    lastRefillAt: timestamp('last_refill_at'),
    retryCount: integer('retry_count').notNull().default(0),
    idempotencyKey: text('idempotency_key'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('orders_user_uid_idempotency_key_idx').on(
      table.userUid,
      table.idempotencyKey,
    ),
  ],
);

export const walletLedger = pgTable('wallet_ledger', {
  id: serial('id').primaryKey(),
  userUid: text('user_uid')
    .references(() => users.uid)
    .notNull(),
  type: text('type').notNull(),
  amountPaise: integer('amount_paise').notNull(),
  title: text('title').notNull(),
  referenceId: text('reference_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const mysteryTokens = pgTable('mystery_tokens', {
  code: text('code').primaryKey(),
  mode: text('mode').notNull().default('random'),
  minPaise: integer('min_paise').notNull(),
  maxPaise: integer('max_paise').notNull(),
  maxClaims: integer('max_claims').notNull().default(50),
  claimedCount: integer('claimed_count').notNull().default(0),
  requireFirstDeposit: boolean('require_first_deposit').notNull().default(false),
  enabled: boolean('enabled').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const tokenClaims = pgTable('token_claims', {
  claimKey: text('claim_key').primaryKey(),
  code: text('code')
    .references(() => mysteryTokens.code)
    .notNull(),
  userUid: text('user_uid')
    .references(() => users.uid)
    .notNull(),
  awardedPaise: integer('awarded_paise').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const serviceOverrides = pgTable('service_overrides', {
  serviceId: integer('service_id').primaryKey(),
  customSellPer1kPaise: integer('custom_sell_per_1k_paise'),
  hidden: boolean('hidden').notNull().default(false),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const customCatalogServices = pgTable('custom_catalog_services', {
  id: serial('id').primaryKey(),
  serviceId: integer('service_id').notNull().unique(),
  platform: text('platform').notNull(),
  subCategory: text('sub_category').notNull(),
  name: text('name').notNull(),
  tag: text('tag').notNull().default('Instant · Live'),
  apiPer1kPaise: integer('api_per_1k_paise').notNull(),
  sellPer1kPaise: integer('sell_per_1k_paise').notNull(),
  minRetailFloorPer1kPaise: integer('min_retail_floor_per_1k_paise').notNull().default(1200),
  minQty: integer('min_qty').notNull().default(100),
  maxQty: integer('max_qty').notNull().default(100000),
  refillProtected: boolean('refill_protected').notNull().default(false),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const promoCodes = pgTable('promo_codes', {
  code: text('code').primaryKey(),
  bonusPaise: integer('bonus_paise').notNull(),
  minDepositPaise: integer('min_deposit_paise').notNull(),
  maxUses: integer('max_uses').notNull().default(50),
  usedCount: integer('used_count').notNull().default(0),
  active: boolean('active').notNull().default(true),
  expiresAt: timestamp('expires_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const promoRedemptions = pgTable(
  'promo_redemptions',
  {
    id: serial('id').primaryKey(),
    code: text('code')
      .references(() => promoCodes.code)
      .notNull(),
    userUid: text('user_uid')
      .references(() => users.uid)
      .notNull(),
    depositUtr: text('deposit_utr').notNull(),
    bonusPaise: integer('bonus_paise').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('promo_redemptions_code_user_uid_idx').on(table.code, table.userUid)],
);

export const appSettings = pgTable('app_settings', {
  id: text('id').primaryKey(),
  globalMarkupPct: integer('global_markup_pct').notNull().default(75),
  announcementText: text('announcement_text').notNull().default('0% UPI Fee on deposits from ₹29 · Instant start on 50 curated services'),
  announcementEnabled: boolean('announcement_enabled').notNull().default(true),
  minUpiDepositPaise: integer('min_upi_deposit_paise').notNull().default(2900),
  receivingUpiId: text('receiving_upi_id').notNull().default('dipanshjhally@ptaxis'),
  whatsappSupport: text('whatsapp_support').notNull().default('+91 76969 12501'),
  goldVipMaxCapPct: integer('gold_vip_max_cap_pct').notNull().default(10),
  referralPct: integer('referral_pct').notNull().default(5),
  maintenanceMode: boolean('maintenance_mode').notNull().default(false),
  welcomeBonusEnabled: boolean('welcome_bonus_enabled').notNull().default(true),
  welcomeBonusPaise: integer('welcome_bonus_paise').notNull().default(1000),
  welcomeBonusMinDepositPaise: integer('welcome_bonus_min_deposit_paise').notNull().default(10000),
  founderPinHash: text('founder_pin_hash'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const savedProfiles = pgTable('saved_profiles', {
  id: serial('id').primaryKey(),
  userUid: text('user_uid')
    .references(() => users.uid)
    .notNull(),
  label: text('label').notNull(),
  url: text('url').notNull(),
  platform: text('platform'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const weeklyStreakClaims = pgTable('weekly_streak_claims', {
  id: serial('id').primaryKey(),
  userUid: text('user_uid')
    .references(() => users.uid)
    .notNull(),
  awardedPaise: integer('awarded_paise').notNull(),
  qualifyingOrders: integer('qualifying_orders').notNull(),
  qualifyingSpendPaise: integer('qualifying_spend_paise').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
