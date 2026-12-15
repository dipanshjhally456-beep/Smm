import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CREATOR_BUNDLES,
  CURATED_SERVICES,
  DEFAULT_PUBLIC_APP_ORIGIN,
  MEMBERSHIP_PLANS,
  MIN_PROFIT_FLOOR_MULTIPLIER,
  PLATFORMS,
  REFILL_COOLDOWN_MS,
  SPEND_LADDER_TIERS,
  WELCOME_VAULT_PAISE,
  allocateBundleLegs,
  applyLiveServiceLimits,
  buildDynamicQuantityPresets,
  buildReferralUrl,
  buildUpiDeepLink,
  buildWhatsAppDepositUrl,
  calculateHotStreakStatus,
  calculateImportedRetailPaise,
  calculateMaxAffordableQuantity,
  calculateMembershipPurchaseQuote,
  calculateOrderPricing,
  calculatePackPricing,
  calculateSmart3TierRetail,
  calculateSpendLadder,
  calculateVaultAccrualPaise,
  calculateVipTier,
  classifyReachabilityResponse,
  classifySupplierServicePlatform,
  computeCompletedGrowthProof,
  computeEffectiveSellPer1kPaise,
  computeGuaranteedMinProfitPct,
  computeIdempotentAutoRefund,
  computeMinProfitFloorPaise,
  computeOrderEta,
  computePer1kPaiseTotal,
  computeRealDeliveredCount,
  computeRolling30dSpendPaise,
  computeUltraOrderSavingsPaise,
  computeWeeklyStreakStatus,
  deriveCleanServiceTag,
  deriveServiceLinkType,
  deriveServiceSubCategory,
  detectPlatformFromCategoryOrName,
  detectPlatformFromUrl,
  detectUrlLinkType,
  findBestMatchingServiceForLink,
  formatCompactQtyLabel,
  formatCountdownShort,
  formatEtaLabel,
  formatInr,
  formatRelativeSyncAgo,
  formatServiceDisplayTitle,
  getAvailablePlatforms,
  getEffectiveMembershipStatus,
  getEffectiveVaultStatus,
  getLinkTypeMeta,
  getPlatformPickerBucket,
  getPlatformPickerChips,
  getRefillCooldownRemainingMs,
  getServiceById,
  hasDuplicateActiveOrder,
  inferServiceLinkType,
  isActiveOrderStatus,
  isInAppSocialBrowser,
  isInstagramShareRedirectLink,
  isMisclassifiedImportedService,
  matchesImporterPreset,
  normalizeTargetLink,
  parseMassOrderLinks,
  pickDailyFlashDeal,
  pickFirstOrderTopServices,
  sanitizeIdempotencyKey,
  sanitizeSupplierServiceName,
  selectTopBalancedServices,
  validateDepositAmountInr,
  validateOrderLinkForPlatform,
  validatePromoCodeConfig,
  validateScreenshotDataUrl,
  validateUtr,
} from './catalog';

test('catalog contains all 50 curated services across 6 platforms with exact verified IDs & rates', () => {
  assert.equal(CURATED_SERVICES.length, 50);
  assert.equal(PLATFORMS.length, 6);

  const uniqueIds = new Set(CURATED_SERVICES.map((s) => s.id));
  assert.equal(uniqueIds.size, 50, 'All 50 service IDs must be unique');

  const counts = PLATFORMS.map(
    (p) => CURATED_SERVICES.filter((s) => s.platform === p).length,
  );
  assert.deepEqual(counts, [14, 10, 9, 6, 6, 5]);

  // Verify all 50 curated services use clean whole-rupee High-Trust Reasonable Pricing with >= +35% profit floor
  for (const service of CURATED_SERVICES) {
    assert.equal(service.sellPer1kPaise % 100, 0, `Service #${service.id} must be whole rupee`);
    assert.ok(service.sellPer1kPaise >= 300, `Service #${service.id} must be >= ₹3/1K`);
    assert.ok(
      service.sellPer1kPaise >= computeMinProfitFloorPaise(service.apiPer1kPaise),
      `Service #${service.id} must stay >= +35% profit floor`,
    );
  }
  // Key High-Trust Reasonable retail anchors
  assert.equal(getServiceById(4588)?.sellPer1kPaise, 300); // ₹0.05 wholesale -> ₹3/1K
  assert.equal(getServiceById(8627)?.sellPer1kPaise, 300); // ₹1.20 wholesale -> ₹3/1K
  assert.equal(getServiceById(6965)?.sellPer1kPaise, 1000); // ₹5.93 wholesale -> ₹10/1K
  assert.equal(getServiceById(8950)?.sellPer1kPaise, 3600); // ₹21.81 wholesale -> ₹36/1K
  assert.equal(getServiceById(6805)?.minQty, 5000);
  assert.equal(getServiceById(8010)?.minQty, 5000);

  // Every service must keep >= +35% net profit even at max 15% discount
  for (const service of CURATED_SERVICES) {
    const pricing = calculateOrderPricing({
      service,
      quantity: Math.max(1000, service.minQty),
      spendLadderPct: 15,
      globalMarkupPct: 75,
    });
    assert.equal(
      pricing.isBelowProfitFloor,
      false,
      `Service #${service.id} must never sell below +35% profit floor`,
    );
    assert.ok(pricing.chargedPaise >= computeMinProfitFloorPaise(pricing.wholesaleCostPaise));
    assert.ok(pricing.netProfitPaise > 0);
  }
});

test('smart link auto-detection switches cleanly for all 6 platforms', () => {
  assert.equal(detectPlatformFromUrl('https://www.instagram.com/reel/Cx123/'), 'Instagram');
  assert.equal(detectPlatformFromUrl('https://youtu.be/dQw4w9WgXcQ'), 'YouTube');
  assert.equal(detectPlatformFromUrl('https://www.youtube.com/watch?v=abc'), 'YouTube');
  assert.equal(detectPlatformFromUrl('https://t.me/godpanelchannel/45'), 'Telegram');
  assert.equal(detectPlatformFromUrl('https://whatsapp.com/channel/0029Va'), 'WhatsApp');
  assert.equal(detectPlatformFromUrl('https://www.facebook.com/reel/998877'), 'Facebook');
  assert.equal(detectPlatformFromUrl('https://x.com/dipansh/status/12345'), 'X');
  assert.equal(detectPlatformFromUrl('https://example.com/unknown'), null);
});

test('VIP Club tiers and 15% server hard cap compute accurately', () => {
  assert.equal(calculateVipTier(0).tier, 'Starter');
  assert.equal(calculateVipTier(0).discountPct, 0);
  assert.equal(calculateVipTier(50000).tier, 'Bronze');
  assert.equal(calculateVipTier(50000).discountPct, 3);
  assert.equal(calculateVipTier(200000).tier, 'Silver');
  assert.equal(calculateVipTier(200000).discountPct, 6);
  assert.equal(calculateVipTier(500000).tier, 'Gold VIP');
  assert.equal(calculateVipTier(500000).discountPct, 10);
  // Hard cap at 15% even if passed 30%
  assert.equal(calculateVipTier(500000, 30).discountPct, 15);
  // Guaranteed min profit at +75% markup and 10% Gold VIP = +57.5%
  assert.equal(computeGuaranteedMinProfitPct(75, 10), 57.5);
});

test('Profit-Floor Guard blocks any order where wholesale exceeds charged price', () => {
  const service = getServiceById(9091)!;
  const blocked = calculateOrderPricing({
    service,
    quantity: 1000,
    vipDiscountPct: 10,
    customSellPer1kPaise: 5000, // ₹50 sell < ₹62.62 wholesale
  });
  assert.equal(blocked.isBelowProfitFloor, true);
});

test('UPI deep link, 12-digit UTR validation, and INR formatting work strictly', () => {
  assert.equal(
    buildUpiDeepLink('dipanshjhally@ptaxis', 100),
    'upi://pay?pa=dipanshjhally%40ptaxis&pn=GOD%20PANEL&am=100&cu=INR',
  );
  assert.equal(validateUtr('434618290412'), true);
  assert.equal(validateUtr('12345'), false);
  assert.equal(validateUtr('43461829041A'), false);
  assert.equal(formatInr(873), '₹8.73');
  assert.equal(formatInr(50000), '₹500.00');
});

test('whole-rupee retail rounding and High-Trust 3-tier reasonable markup prevent awkward decimals', () => {
  const reelViews = getServiceById(4588)!;
  // Micro wholesale ₹1.10/1K -> clean whole-rupee ₹3/1K (300 paise)
  assert.equal(computeEffectiveSellPer1kPaise(reelViews, 75, null, 110), 300);

  // Mid wholesale ₹39.17 (3917 paise) at default smart 3-tier -> 1.59x = ₹62.28 -> ₹63/1K (6300 paise)
  const ytViews = getServiceById(7870)!;
  const smartRate = computeEffectiveSellPer1kPaise(ytViews, 75, null, 3917);
  assert.equal(smartRate, 6300);
  assert.equal(smartRate % 100, 0);

  // Passing effectiveSellPer1kPaise directly aligns Place Order with catalog rate
  const pricing = calculateOrderPricing({
    service: ytViews,
    quantity: 1000,
    vipDiscountPct: 0,
    effectiveSellPer1kPaise: 6300,
  });
  assert.equal(pricing.sellPer1kPaise, 6300);
  assert.equal(pricing.chargedPaise, 6300);
});

test('smart link helper normalizes bare URLs, strips tracking params, preserves YouTube v, and flags IG /share/ redirects', () => {
  assert.equal(
    normalizeTargetLink('  instagram.com/reel/abc123?igsh=MW9xyz&utm_source=ig_web#top  '),
    'https://www.instagram.com/reel/abc123/',
  );
  assert.equal(
    normalizeTargetLink('https://www.instagram.com/reel/Cx9988/?igsh=MzRlODBiNWFlZA=='),
    'https://www.instagram.com/reel/Cx9988/',
  );
  assert.equal(
    normalizeTargetLink('https://www.facebook.com/reel/998877?utm_medium=share#frag'),
    'https://www.facebook.com/reel/998877',
  );
  assert.equal(
    normalizeTargetLink('https://x.com/creator/status/12345?s=20&t=xyz#reply'),
    'https://x.com/creator/status/12345',
  );
  assert.equal(
    normalizeTargetLink('https://t.me/godpanel/42?single=1#msg'),
    'https://t.me/godpanel/42',
  );
  assert.equal(
    normalizeTargetLink('https://whatsapp.com/channel/0029VaXYZ?utm_campaign=bio#top'),
    'https://whatsapp.com/channel/0029VaXYZ',
  );
  assert.equal(
    normalizeTargetLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ&si=abc123&feature=shared&utm_source=copy#t=10'),
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  );
  assert.equal(
    normalizeTargetLink('https://youtu.be/dQw4w9WgXcQ?si=xyz999&utm_medium=social'),
    'https://youtu.be/dQw4w9WgXcQ',
  );
  assert.equal(normalizeTargetLink('javascript:alert(1)'), '');
  assert.equal(normalizeTargetLink('data:text/html,hi'), '');
  assert.equal(isInstagramShareRedirectLink('https://www.instagram.com/share/BA123xyz'), true);
  assert.equal(isInstagramShareRedirectLink('instagram.com/share/reel/xyz'), true);
  assert.equal(isInstagramShareRedirectLink('https://www.instagram.com/reel/Cx123/'), false);
});

test('Viral & Creator Packs (4 packs including Mega Viral Pack) compute live profit-safe prices and enforce +35% floor', () => {
  assert.equal(CREATOR_BUNDLES.length, 4);
  for (const bundle of CREATOR_BUNDLES) {
    const alloc = allocateBundleLegs(bundle);
    const sumCharged = alloc.legs.reduce((acc, leg) => acc + leg.chargedPaise, 0);
    assert.equal(sumCharged, alloc.totalChargedPaise, `Pack ${bundle.id} leg sum must equal totalChargedPaise`);
    assert.equal(alloc.isBelowProfitFloor, false, `Pack ${bundle.id} must stay >= +35% profit floor`);
    assert.ok(alloc.totalChargedPaise >= computeMinProfitFloorPaise(alloc.totalWholesalePaise));
    assert.ok(alloc.totalChargedPaise < alloc.normalTotalPaise || alloc.savingsPaise >= 0);
  }
});

test('Weekly Order Streak enforces 3 paid non-refunded orders >= ₹15 and rolling 7-day cooldown', () => {
  const now = Date.parse('2026-12-12T12:00:00Z');
  const recent = new Date(now - 2 * 60 * 60 * 1000).toISOString();
  const old = new Date(now - 9 * 24 * 60 * 60 * 1000).toISOString();

  // Refunded orders do not count
  const notEnough = computeWeeklyStreakStatus({
    now,
    lastClaimAt: null,
    orders: [
      { status: 'Completed', chargedPaise: 600, createdAt: recent },
      { status: 'Completed', chargedPaise: 600, createdAt: recent },
      { status: 'Refunded', chargedPaise: 1000, createdAt: recent },
      { status: 'Completed', chargedPaise: 1000, createdAt: old },
    ],
  });
  assert.equal(notEnough.paidOrdersCount, 2);
  assert.equal(notEnough.spentPaise, 1200);
  assert.equal(notEnough.eligible, false);

  // 3 paid orders >= ₹15 unlocks claim
  const eligible = computeWeeklyStreakStatus({
    now,
    lastClaimAt: null,
    orders: [
      { status: 'Completed', chargedPaise: 500, createdAt: recent },
      { status: 'In Progress', chargedPaise: 500, createdAt: recent },
      { status: 'Processing', chargedPaise: 500, createdAt: recent },
    ],
  });
  assert.equal(eligible.paidOrdersCount, 3);
  assert.equal(eligible.spentPaise, 1500);
  assert.equal(eligible.eligible, true);
  assert.equal(eligible.claimedThisWeek, false);

  // Already claimed 2 days ago blocks double-claim within rolling 7-day window
  const cooldown = computeWeeklyStreakStatus({
    now,
    lastClaimAt: new Date(now - 2 * 24 * 60 * 60 * 1000).toISOString(),
    orders: [
      { status: 'Completed', chargedPaise: 900, createdAt: recent },
      { status: 'Completed', chargedPaise: 900, createdAt: recent },
      { status: 'Completed', chargedPaise: 900, createdAt: recent },
    ],
  });
  assert.equal(cooldown.claimedThisWeek, true);
  assert.equal(cooldown.eligible, false);
  assert.ok(cooldown.nextClaimAvailableAt);
});

test('24-hour per-order refill cooldown computes remaining time accurately', () => {
  const now = Date.parse('2026-12-12T12:00:00Z');
  assert.equal(getRefillCooldownRemainingMs(null, now), 0);
  const twoHoursAgo = new Date(now - 2 * 60 * 60 * 1000).toISOString();
  const remaining = getRefillCooldownRemainingMs(twoHoursAgo, now);
  assert.equal(remaining, REFILL_COOLDOWN_MS - 2 * 60 * 60 * 1000);

  const twentyFiveHoursAgo = new Date(now - 25 * 60 * 60 * 1000).toISOString();
  assert.equal(getRefillCooldownRemainingMs(twentyFiveHoursAgo, now), 0);
});

test('custom UPI deposit validation allows any amount from ₹29 to ₹50,000 and updates deep link', () => {
  for (const custom of [29, 35, 75, 149, 1250, 50000]) {
    const res = validateDepositAmountInr(custom, 2900);
    assert.equal(res.ok, true, `Expected ₹${custom} to be valid`);
    if (res.ok) {
      assert.equal(res.amountPaise, custom * 100);
    }
    assert.equal(
      buildUpiDeepLink('dipanshjhally@ptaxis', custom),
      `upi://pay?pa=dipanshjhally%40ptaxis&pn=GOD%20PANEL&am=${custom}&cu=INR`,
    );
  }
  assert.equal(validateDepositAmountInr(28, 2900).ok, false);
  assert.equal(validateDepositAmountInr(0, 2900).ok, false);
  assert.equal(validateDepositAmountInr(-50, 2900).ok, false);
  assert.equal(validateDepositAmountInr(50001, 2900).ok, false);
  assert.equal(validateDepositAmountInr(Number.NaN, 2900).ok, false);
});

test('computeRealDeliveredCount never fakes progress when remains is missing, 0, or >= quantity on active orders', () => {
  // Completed always reports 100% quantity
  assert.equal(
    computeRealDeliveredCount({ status: 'Completed', quantity: 1000, remains: 0 }),
    1000,
  );
  assert.equal(
    computeRealDeliveredCount({ status: 'Completed', quantity: 1000, remains: null }),
    1000,
  );

  // Active Pending / In Progress with missing, 0, or >= quantity remains MUST return 0 (zero fake 99% / 1,000/1,000)
  assert.equal(
    computeRealDeliveredCount({ status: 'Pending', quantity: 1000, remains: null }),
    0,
  );
  assert.equal(
    computeRealDeliveredCount({ status: 'Pending', quantity: 1000, remains: 0 }),
    0,
  );
  assert.equal(
    computeRealDeliveredCount({ status: 'In Progress', quantity: 1000, remains: 0 }),
    0,
  );
  assert.equal(
    computeRealDeliveredCount({ status: 'In Progress', quantity: 1000, remains: 1000 }),
    0,
  );
  assert.equal(
    computeRealDeliveredCount({ status: 'In Progress', quantity: 1000, remains: 1200 }),
    0,
  );

  // Real partial delivery count
  assert.equal(
    computeRealDeliveredCount({ status: 'In Progress', quantity: 1000, remains: 650 }),
    350,
  );
  assert.equal(
    computeRealDeliveredCount({ status: 'Partial', quantity: 1000, remains: 400 }),
    600,
  );

  // Refunded is always 0
  assert.equal(
    computeRealDeliveredCount({ status: 'Refunded', quantity: 1000, remains: 200 }),
    0,
  );
});

test('computeOrderEta calculates honest real observed speed, live service average_time, Waiting for first count, and terminal labels', () => {
  const now = Date.parse('2026-12-12T12:30:00Z');
  const tenMinsAgo = new Date(now - 10 * 60 * 1000).toISOString();

  // Completed & Refunded terminal states
  assert.deepEqual(
    computeOrderEta({
      status: 'Completed',
      quantity: 1000,
      deliveredCount: 1000,
      createdAt: tenMinsAgo,
      averageTimeMinutes: 30,
      now,
    }),
    { estimatedMinutesRemaining: 0, estimatedCompletionLabel: 'Delivered' },
  );
  assert.deepEqual(
    computeOrderEta({
      status: 'Refunded',
      quantity: 1000,
      deliveredCount: 0,
      createdAt: tenMinsAgo,
      averageTimeMinutes: 30,
      now,
    }),
    { estimatedMinutesRemaining: null, estimatedCompletionLabel: 'Refunded' },
  );

  // Pre-delivery countdown from createdAt + real supplier averageTimeMinutes (45m avg - 10m elapsed = 35m left)
  const preDelivery = computeOrderEta({
    status: 'Pending',
    quantity: 1000,
    deliveredCount: 0,
    createdAt: tenMinsAgo,
    averageTimeMinutes: 45,
    now,
  });
  assert.equal(preDelivery.estimatedMinutesRemaining, 35);
  assert.equal(preDelivery.estimatedCompletionLabel, 'Avg. ~35m · live service speed');

  // Pre-delivery honest fallback when service does not report average_time (ZERO guessed timers!)
  const fallback = computeOrderEta({
    status: 'Pending',
    quantity: 1000,
    deliveredCount: 0,
    createdAt: tenMinsAgo,
    averageTimeMinutes: null,
    now,
  });
  assert.equal(fallback.estimatedMinutesRemaining, null);
  assert.equal(fallback.estimatedCompletionLabel, 'Waiting for first count');

  // Pure observed live speed when real delivery is underway (500/1000 delivered in 10 mins -> 50/min -> 500 left = 10m)
  const inFlight = computeOrderEta({
    status: 'In Progress',
    quantity: 1000,
    deliveredCount: 500,
    createdAt: tenMinsAgo,
    averageTimeMinutes: 40,
    now,
  });
  assert.equal(inFlight.estimatedMinutesRemaining, 10);
  assert.equal(inFlight.estimatedCompletionLabel, 'Est. ~10m left · live speed');

  // Formatting helper check
  assert.equal(formatEtaLabel(2, 'live'), 'Finishing soon · live speed');
  assert.equal(formatEtaLabel(70, 'live'), 'Est. ~1h 10m left · live speed');
  assert.equal(formatEtaLabel(120, 'live'), 'Est. ~2h left · live speed');
  assert.equal(formatEtaLabel(52, 'avg'), 'Avg. ~52m · live service speed');
});

test('validateScreenshotDataUrl accepts valid JPEG/PNG/WebP <= 200 KB and rejects SVG or oversized payloads', () => {
  assert.deepEqual(validateScreenshotDataUrl(undefined), { ok: true, value: null });
  assert.deepEqual(validateScreenshotDataUrl(''), { ok: true, value: null });

  const validJpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/';
  assert.deepEqual(validateScreenshotDataUrl(validJpeg), { ok: true, value: validJpeg });

  // Block SVG & non-image payloads
  assert.equal(validateScreenshotDataUrl('data:image/svg+xml;base64,PHN2Zz4=').ok, false);
  assert.equal(validateScreenshotDataUrl('javascript:alert(1)').ok, false);
  assert.equal(validateScreenshotDataUrl('https://evil.example/a.jpg').ok, false);

  // Block > 200 KB payload
  const oversized = `data:image/jpeg;base64,${'A'.repeat(205 * 1024)}`;
  assert.equal(validateScreenshotDataUrl(oversized).ok, false);
});

test('buildWhatsAppDepositUrl builds a clean wa.me link with amount, UTR, user info, AI status, and reminder', () => {
  const url = buildWhatsAppDepositUrl({
    whatsappSupport: '+91 76969 12501',
    amountInr: 100,
    utr: '434618290412',
    userName: 'Dipansh',
    userEmail: 'dipansh@example.com',
    aiVerified: true,
    hasScreenshot: true,
  });
  assert.equal(url.startsWith('https://wa.me/917696912501?text='), true);
  const decoded = decodeURIComponent(url.split('?text=')[1] || '');
  assert.match(decoded, /₹100/);
  assert.match(decoded, /434618290412/);
  assert.match(decoded, /Dipansh \(dipansh@example\.com\)/);
  assert.match(decoded, /Verified/);
  assert.match(decoded, /Screenshot attached in app — tap Send to notify admin/);
});

test('deriveServiceSubCategory and getAvailablePlatforms organize built-in and imported platforms cleanly', () => {
  assert.equal(deriveServiceSubCategory('Reels Views · Ultra Fast'), 'Views');
  assert.equal(deriveServiceSubCategory('Indian Real Followers · 30D Refill'), 'Followers');
  assert.equal(deriveServiceSubCategory('Post Likes · Instant'), 'Likes');
  assert.equal(deriveServiceSubCategory('Channel Members · Non-Drop'), 'Members');
  assert.equal(deriveServiceSubCategory('Positive Emoji Reactions'), 'Reactions');
  assert.equal(deriveServiceSubCategory('YouTube Subscribers · Real'), 'Subscribers');
  assert.equal(deriveServiceSubCategory('Custom Comments & Shares'), 'Comments & Shares');
  assert.equal(deriveServiceSubCategory('4000 Hours Watch Time'), 'Watch Time');

  // Every built-in service resolves cleanly to one of the standard sub-categories
  for (const svc of CURATED_SERVICES) {
    const sub = deriveServiceSubCategory(svc.name, svc.tag);
    assert.ok(sub.length > 0);
  }

  const platforms = getAvailablePlatforms([
    ...CURATED_SERVICES,
    { platform: 'Threads' },
    { platform: 'Spotify' },
  ]);
  assert.deepEqual(platforms.slice(0, 6), [...PLATFORMS]);
  assert.equal(platforms.includes('Threads'), true);
  assert.equal(platforms.includes('Spotify'), true);

  assert.equal(detectPlatformFromCategoryOrName('Threads', 'Threads Followers'), 'Threads');
  assert.equal(detectPlatformFromCategoryOrName('Spotify', 'Spotify Monthly Listeners'), 'Spotify');
  assert.equal(detectPlatformFromCategoryOrName('Instagram', 'Instagram Reels'), 'Instagram');
});

test('calculateSmart3TierRetail and calculateImportedRetailPaise apply High-Trust Reasonable 3-tier whole-rupee markup safely', () => {
  // Micro (<= ₹5/1K): 2.0x-2.2x rounded whole ₹ in ₹3-₹10 range
  const micro0 = calculateSmart3TierRetail(5); // ₹0.05 wholesale -> ₹3 floor
  assert.equal(micro0.tier, 'Micro');
  assert.equal(micro0.retailPer1kPaise, 300);
  const micro1 = calculateSmart3TierRetail(120); // ₹1.20 wholesale -> ₹3
  assert.equal(micro1.tier, 'Micro');
  assert.equal(micro1.retailPer1kPaise, 300);
  const micro2 = calculateSmart3TierRetail(200); // ₹2.00 wholesale -> 2.2x = ₹4.40 -> ₹5
  assert.equal(micro2.tier, 'Micro');
  assert.equal(micro2.retailPer1kPaise, 500);
  const micro3 = calculateSmart3TierRetail(500); // ₹5.00 wholesale -> 2.0x = ₹10
  assert.equal(micro3.tier, 'Micro');
  assert.equal(micro3.retailPer1kPaise, 1000);
  assert.equal(micro3.retailPer1kPaise % 100, 0);

  // Mid (₹5.01-₹50/1K): 1.55x-1.65x rounded whole ₹
  const mid1 = calculateSmart3TierRetail(1000); // ₹10.00 wholesale -> 1.65x = ₹16.50 -> ₹17
  assert.equal(mid1.tier, 'Mid');
  assert.equal(mid1.retailPer1kPaise, 1700);
  assert.equal(calculateImportedRetailPaise(1000), 1700);
  const mid30 = calculateSmart3TierRetail(3000); // ₹30.00 wholesale -> 1.62x = ₹48.60 -> ₹49
  assert.equal(mid30.tier, 'Mid');
  assert.equal(mid30.retailPer1kPaise, 4900);
  assert.equal(mid30.retailPer1kPaise % 100, 0);

  // Premium (> ₹50/1K): 1.45x-1.50x rounded whole ₹
  const prem1 = calculateSmart3TierRetail(10000); // ₹100 wholesale -> 1.49x = ₹149
  assert.equal(prem1.tier, 'Premium');
  assert.equal(prem1.retailPer1kPaise, 14900);
  const prem2 = calculateSmart3TierRetail(30000); // ₹300 wholesale -> 1.46x = ₹438
  assert.equal(prem2.tier, 'Premium');
  assert.equal(prem2.retailPer1kPaise, 43800);
});

test('validatePromoCodeConfig enforces 20% bonus cap, ₹500 max bonus, and ₹29 min deposit', () => {
  // Valid: ₹25 bonus on ₹150 deposit (16.7% <= 20%)
  const valid1 = validatePromoCodeConfig({
    code: 'diwali25',
    minDepositInr: 150,
    bonusInr: 25,
    maxUses: 100,
  });
  assert.equal(valid1.ok, true);
  if (valid1.ok) {
    assert.equal(valid1.code, 'DIWALI25');
    assert.equal(valid1.bonusPaise, 2500);
    assert.equal(valid1.minDepositPaise, 15000);
  }
  // Valid: ₹20 bonus on ₹100 deposit (exact 20%)
  assert.equal(
    validatePromoCodeConfig({ code: 'HOLI20', minDepositInr: 100, bonusInr: 20, maxUses: 50 }).ok,
    true,
  );
  // Valid: ₹500 bonus on ₹2500 deposit (exact 20% and <= ₹500 max)
  assert.equal(
    validatePromoCodeConfig({ code: 'VIP500', minDepositInr: 2500, bonusInr: 500, maxUses: 10 }).ok,
    true,
  );

  // Blocked: ₹30 bonus on ₹100 deposit (30% > 20%)
  assert.equal(
    validatePromoCodeConfig({ code: 'TOO30', minDepositInr: 100, bonusInr: 30, maxUses: 50 }).ok,
    false,
  );
  // Blocked: ₹600 bonus on ₹5000 deposit (> ₹500 max)
  assert.equal(
    validatePromoCodeConfig({ code: 'BIG600', minDepositInr: 5000, bonusInr: 600, maxUses: 10 }).ok,
    false,
  );
  // Blocked: min deposit below ₹29
  assert.equal(
    validatePromoCodeConfig({ code: 'LOW20', minDepositInr: 20, bonusInr: 2, maxUses: 50 }).ok,
    false,
  );
  // Blocked: bonus below ₹1
  assert.equal(
    validatePromoCodeConfig({ code: 'ZERO0', minDepositInr: 100, bonusInr: 0, maxUses: 50 }).ok,
    false,
  );
});

test('parseMassOrderLinks cleans tracking params and rejects dangerous or invalid lines', () => {
  const parsed = parseMassOrderLinks(`
    https://www.instagram.com/reel/ABC123/?igsh=xyz
    instagram.com/reel/DEF456?utm_source=ig
    javascript:alert(1)
    https://www.youtube.com/watch?v=dQw4w9WgXcQ&si=abc
  `);
  assert.deepEqual(parsed.links, [
    'https://www.instagram.com/reel/ABC123/',
    'https://www.instagram.com/reel/DEF456/',
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  ]);
  assert.deepEqual(parsed.invalidLines, ['javascript:alert(1)']);
});

test('expanded platforms, sub-categories, URL detection, and active-only platform pills work cleanly', () => {
  assert.equal(deriveServiceSubCategory('Snapchat Spotlight Views', null, null, 'Snapchat'), 'Spotlight Views');
  assert.equal(deriveServiceSubCategory('Snapchat Story Views', null, null, 'Snapchat'), 'Story Views');
  assert.equal(deriveServiceSubCategory('Snapchat Followers', null, null, 'Snapchat'), 'Followers');
  assert.equal(deriveServiceSubCategory('Spotify Track Plays', null, null, 'Spotify'), 'Plays');
  assert.equal(deriveServiceSubCategory('Spotify Monthly Listeners', null, null, 'Spotify'), 'Monthly Listeners');
  assert.equal(deriveServiceSubCategory('Spotify Track Saves', null, null, 'Spotify'), 'Saves');
  assert.equal(deriveServiceSubCategory('Threads Followers', null, null, 'Threads'), 'Followers');
  assert.equal(deriveServiceSubCategory('Threads Post Likes', null, null, 'Threads'), 'Likes');
  assert.equal(deriveServiceSubCategory('LinkedIn Company Followers', null, null, 'LinkedIn'), 'Followers');
  assert.equal(deriveServiceSubCategory('LinkedIn Post Likes', null, null, 'LinkedIn'), 'Post Likes');
  assert.equal(deriveServiceSubCategory('Instagram Broadcast Channel Members', null, null, 'Instagram'), 'Broadcast Channel');
  assert.equal(deriveServiceSubCategory('Instagram Post Saves', null, null, 'Instagram'), 'Saves');
  assert.equal(deriveServiceSubCategory('Instagram Live Video Views', null, null, 'Instagram'), 'Live Views');
  assert.equal(deriveServiceSubCategory('YouTube Shorts Views', null, null, 'YouTube'), 'Shorts');
  assert.equal(deriveServiceSubCategory('YouTube Live Stream Viewers', null, null, 'YouTube'), 'Live Viewers');

  assert.equal(detectPlatformFromUrl('https://www.snapchat.com/spotlight/W7_abc'), 'Snapchat');
  assert.equal(detectPlatformFromUrl('https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT?si=123'), 'Spotify');
  assert.equal(detectPlatformFromUrl('https://www.threads.net/@creator/post/abc?utm_source=ig'), 'Threads');
  assert.equal(detectPlatformFromUrl('https://www.linkedin.com/in/creator/?trk=abc'), 'LinkedIn');

  // Empty / hidden platforms must NEVER appear in getAvailablePlatforms
  const visiblePlatforms = getAvailablePlatforms([
    { platform: 'Instagram', hidden: false },
    { platform: 'Snapchat', hidden: true },
    { platform: 'Spotify', hidden: false },
  ]);
  assert.deepEqual(visiblePlatforms, ['Instagram', 'Spotify']);
});

test('matchesImporterPreset accurately filters Snapchat, Spotify, Threads, LinkedIn, IG extras, and YT extras', () => {
  assert.equal(
    matchesImporterPreset(
      { name: 'Snapchat Spotlight Views Fast', category: 'Snapchat', suggestedPlatform: 'Snapchat' },
      'snapchat',
    ),
    true,
  );
  assert.equal(
    matchesImporterPreset(
      { name: 'Spotify Monthly Listeners Global', category: 'Spotify', suggestedPlatform: 'Spotify' },
      'spotify',
    ),
    true,
  );
  assert.equal(
    matchesImporterPreset(
      { name: 'Instagram Broadcast Channel Members', category: 'Instagram', suggestedPlatform: 'Instagram' },
      'ig_extras',
    ),
    true,
  );
  assert.equal(
    matchesImporterPreset(
      { name: 'Instagram Reel Views', category: 'Instagram', suggestedPlatform: 'Instagram' },
      'ig_extras',
    ),
    false,
  );
  assert.equal(
    matchesImporterPreset(
      { name: 'YouTube Live Stream Concurrent Viewers', category: 'YouTube', suggestedPlatform: 'YouTube' },
      'yt_extras',
    ),
    true,
  );
});

test('GOD Membership (PREMIUM ₹30 / ULTRA ₹50) handles new, ₹20 upgrade, +30d renewal, and expiry cleanly', () => {
  const now = Date.parse('2026-12-13T10:00:00Z');
  assert.equal(MEMBERSHIP_PLANS.premium.pricePaise, 3000);
  assert.equal(MEMBERSHIP_PLANS.premium.discountPct, 6);
  assert.equal(MEMBERSHIP_PLANS.ultra.pricePaise, 5000);
  assert.equal(MEMBERSHIP_PLANS.ultra.discountPct, 14);

  // New PREMIUM purchase
  const newPrem = calculateMembershipPurchaseQuote({
    currentTier: 'none',
    currentExpiresAt: null,
    targetTier: 'premium',
    nowMs: now,
  });
  assert.equal(newPrem.ok, true);
  if (newPrem.ok) {
    assert.equal(newPrem.kind, 'new');
    assert.equal(newPrem.chargePaise, 3000);
  }

  // Active PREMIUM -> ULTRA smart upgrade charges only ₹20 difference
  const tenDaysLater = new Date(now + 10 * 24 * 60 * 60 * 1000).toISOString();
  const upgrade = calculateMembershipPurchaseQuote({
    currentTier: 'premium',
    currentExpiresAt: tenDaysLater,
    targetTier: 'ultra',
    nowMs: now,
  });
  assert.equal(upgrade.ok, true);
  if (upgrade.ok) {
    assert.equal(upgrade.kind, 'upgrade');
    assert.equal(upgrade.chargePaise, 2000);
  }

  // Active ULTRA renewal extends existing expiry by +30 days
  const renewUltra = calculateMembershipPurchaseQuote({
    currentTier: 'ultra',
    currentExpiresAt: tenDaysLater,
    targetTier: 'ultra',
    nowMs: now,
  });
  assert.equal(renewUltra.ok, true);
  if (renewUltra.ok) {
    assert.equal(renewUltra.kind, 'renewal');
    assert.equal(renewUltra.chargePaise, 5000);
    assert.equal(
      renewUltra.newExpiresAt.getTime() - Date.parse(tenDaysLater),
      30 * 24 * 60 * 60 * 1000,
    );
  }

  // Downgrade from active ULTRA to PREMIUM is blocked
  const downgrade = calculateMembershipPurchaseQuote({
    currentTier: 'ultra',
    currentExpiresAt: tenDaysLater,
    targetTier: 'premium',
    nowMs: now,
  });
  assert.equal(downgrade.ok, false);

  // Expired membership falls back cleanly to 'none'
  const expired = getEffectiveMembershipStatus(
    'ultra',
    new Date(now - 60_000).toISOString(),
    now,
  );
  assert.equal(expired.tier, 'none');
  assert.equal(expired.active, false);
  assert.equal(expired.discountPct, 0);
});

test('30-Day Rolling Micro-Spend Ladder (6 tiers) and 24-Hour Hot-Hand Streak compute accurately', () => {
  assert.equal(SPEND_LADDER_TIERS.length, 6);
  assert.equal(calculateSpendLadder(0).tier, 'Starter');
  assert.equal(calculateSpendLadder(4999).discountPct, 0);
  assert.equal(calculateSpendLadder(5000).tier, 'Spark');
  assert.equal(calculateSpendLadder(5000).discountPct, 2);
  assert.equal(calculateSpendLadder(10000).tier, 'Bronze');
  assert.equal(calculateSpendLadder(10000).discountPct, 4);
  assert.equal(calculateSpendLadder(20000).tier, 'Silver');
  assert.equal(calculateSpendLadder(20000).discountPct, 7);
  assert.equal(calculateSpendLadder(25000).tier, 'Gold');
  assert.equal(calculateSpendLadder(25000).discountPct, 10);
  assert.equal(calculateSpendLadder(50000).tier, 'GOD Crown');
  assert.equal(calculateSpendLadder(50000).discountPct, 15);
  assert.equal(calculateSpendLadder(50000).nextTier, null);

  const now = Date.parse('2026-12-13T12:00:00Z');
  const orders = [
    { status: 'Completed', chargedPaise: 6000, createdAt: new Date(now - 2 * 3600_000).toISOString() },
    { status: 'In Progress', chargedPaise: 5000, createdAt: new Date(now - 5 * 3600_000).toISOString() },
    { status: 'Refunded', chargedPaise: 20000, createdAt: new Date(now - 1 * 3600_000).toISOString() },
    { status: 'Completed', chargedPaise: 40000, createdAt: new Date(now - 35 * 86400_000).toISOString() },
  ];
  // Only the 2 non-refunded orders within 30 days count (₹110 -> Bronze 4%)
  assert.equal(computeRolling30dSpendPaise(orders, now), 11000);

  // 2 non-refunded paid orders in last 24h -> +4% Hot-Hand Streak
  const hot2 = calculateHotStreakStatus(orders, now);
  assert.equal(hot2.orders24hCount, 2);
  assert.equal(hot2.discountPct, 4);
  assert.ok(hot2.remainingMs > 0);
  assert.equal(formatCountdownShort(18 * 3600_000 + 24 * 60_000), '18h 24m');

  // 1 non-refunded paid order in last 24h -> +2%
  const hot1 = calculateHotStreakStatus([orders[0]], now);
  assert.equal(hot1.discountPct, 2);
});

test('Non-Stacking Best-Rate Rule, Hard +35% Profit Guard, and Locked Cashback Vault work strictly', () => {
  const highMarginSvc = CURATED_SERVICES.find((s) => s.id === 4588)!; // ₹0.05 wholesale, ₹3.00 sell (huge margin)

  // Non-stacking rule: GOD ULTRA (14%) beats Bronze (4%) + Hot Streak (4%) = 8% -> 14% applied, never 22%!
  const ultraBeats = calculateOrderPricing({
    service: highMarginSvc,
    quantity: 15000, // ₹45 base
    membershipDiscountPct: 14,
    spendLadderPct: 4,
    hotStreakPct: 4,
  });
  assert.equal(ultraBeats.combinedDiscountPct, 14);
  assert.equal(ultraBeats.discountSource, 'membership');
  assert.equal(ultraBeats.isBelowProfitFloor, false);
  assert.ok(ultraBeats.chargedPaise >= Math.ceil(ultraBeats.wholesaleCostPaise * MIN_PROFIT_FLOOR_MULTIPLIER));

  // GOD Crown (15%) + Hot Streak (4%) -> capped strictly at 15% max, beating GOD ULTRA (14%)
  const crownCap = calculateOrderPricing({
    service: highMarginSvc,
    quantity: 15000,
    membershipDiscountPct: 14,
    spendLadderPct: 15,
    hotStreakPct: 4,
  });
  assert.equal(crownCap.combinedDiscountPct, 15);
  assert.equal(crownCap.discountSource, 'ladder_streak');

  // Locked Cashback Vault: does NOT redeem on orders < ₹30
  const smallOrder = calculateOrderPricing({
    service: highMarginSvc,
    quantity: 6000, // ₹18 base (< ₹30)
    vaultBalancePaise: 500,
  });
  assert.equal(smallOrder.vaultRedeemedPaise, 0);
  assert.ok(smallOrder.vaultEarnedPaise > 0);

  // Locked Cashback Vault: auto-redeems on ₹30+ orders up to 25% of order
  const eligibleOrder = calculateOrderPricing({
    service: highMarginSvc,
    quantity: 15000, // ₹45 base -> 25% cap = ₹11.25 (1125 paise)
    vaultBalancePaise: 1500,
  });
  assert.equal(eligibleOrder.vaultRedeemedPaise, 1125);
  assert.equal(eligibleOrder.chargedPaise, 3375);
  assert.ok(eligibleOrder.chargedPaise >= Math.ceil(eligibleOrder.wholesaleCostPaise * 1.35));

  // Locked Cashback Vault: clamped cleanly to preserve +35% profit floor when headroom < 25%
  const tighterVaultSvc = {
    ...highMarginSvc,
    apiPer1kPaise: 520, // ₹5.20 wholesale -> 5K = ₹26 wholesale, +35% floor = ₹35.10 (3510 paise)
    sellPer1kPaise: 900, // ₹9 retail -> 5K = ₹45 base (headroom = 990 paise < 25% of 4500)
  };
  const floorClampedVault = calculateOrderPricing({
    service: tighterVaultSvc,
    quantity: 5000,
    vaultBalancePaise: 1500,
    effectiveSellPer1kPaise: 900,
  });
  assert.equal(floorClampedVault.vaultRedeemedPaise, 990);
  assert.equal(floorClampedVault.chargedPaise, 3510);

  // Vault accrual preserves +35% profit floor (when already at +35% floor, accrual is 0; with headroom it's 5%)
  assert.equal(calculateVaultAccrualPaise({ chargedPaise: 3375, wholesaleCostPaise: 2500 }), 0);
  assert.equal(calculateVaultAccrualPaise({ chargedPaise: 4500, wholesaleCostPaise: 2500 }), 225);

  // Vault expiry check
  const now = Date.parse('2026-12-13T12:00:00Z');
  assert.equal(getEffectiveVaultStatus(500, new Date(now - 1000).toISOString(), now).active, false);
  assert.equal(getEffectiveVaultStatus(500, new Date(now + 3 * 86400_000).toISOString(), now).daysRemaining, 3);

  // Tight-margin service (40% base margin): discount clamped cleanly at +35% profit floor
  const tightSvc = {
    ...highMarginSvc,
    apiPer1kPaise: 10000, // ₹100 wholesale
    sellPer1kPaise: 14000, // ₹140 retail (40% base margin)
    minRetailFloorPer1kPaise: 1200,
  };
  const clamped = calculateOrderPricing({
    service: tightSvc,
    quantity: 1000,
    membershipDiscountPct: 14,
    effectiveSellPer1kPaise: 14000,
  });
  assert.equal(clamped.isBelowProfitFloor, false);
  assert.equal(clamped.profitFloorClamped, true);
  assert.equal(clamped.chargedPaise, Math.ceil(clamped.wholesaleCostPaise * 1.35));

  // Loss / sub-floor base price (30% margin < 35% floor) -> strictly blocked
  const blocked = calculateOrderPricing({
    service: tightSvc,
    quantity: 1000,
    effectiveSellPer1kPaise: 13000,
  });
  assert.equal(blocked.isBelowProfitFloor, true);
});

test('pickDailyFlashDeal rotates deterministically by date across high-margin (>=55%) active services only', () => {
  const day1 = pickDailyFlashDeal(CURATED_SERVICES, '2026-12-13');
  const day1Repeat = pickDailyFlashDeal(CURATED_SERVICES, '2026-12-13');
  assert.ok(day1);
  assert.equal(day1.service.id, day1Repeat?.service.id);
  assert.ok(day1.marginPct >= 55, `Expected margin >= 55%, got ${day1.marginPct}%`);

  // Verify low-margin (<55%) or hidden services are excluded
  const onlyLowMargin = [
    { ...CURATED_SERVICES[0], apiPer1kPaise: 1000, sellPer1kPaise: 1400, hidden: false },
    { ...CURATED_SERVICES[1], apiPer1kPaise: 1000, sellPer1kPaise: 2500, hidden: true },
  ];
  assert.equal(pickDailyFlashDeal(onlyLowMargin, '2026-12-13'), null);
});

test('sanitizeSupplierServiceName and deriveCleanServiceTag produce spotless white-label titles', () => {
  const dirty1 = '🚫PVT [SERVER 4] 🔥 Instagram - Indian Reel Views | Instant | 30D Refill https://cheap-smm-panel.com';
  const clean1 = sanitizeSupplierServiceName(dirty1, 'Instagram');
  assert.equal(/pvt|server|cheap-smm|https|🔥|🚫/i.test(clean1), false);
  assert.match(clean1, /Indian Reel Views/i);
  assert.match(clean1, /30D Refill/i);
  assert.equal(clean1.startsWith('Instagram'), false);

  const dirty2 = '⚡ [VIP] YouTube Shorts Views | Non-Drop | Global | #99123 smmking.in';
  const clean2 = sanitizeSupplierServiceName(dirty2, 'YouTube');
  assert.equal(/smmking|#99123|⚡/i.test(clean2), false);
  assert.match(clean2, /Shorts Views/i);
  assert.match(clean2, /Non-Drop/i);

  assert.equal(deriveCleanServiceTag('Indian Real Followers 30D Refill', true), '30D Refill · Indian');
  assert.equal(deriveCleanServiceTag('Lifetime Non-Drop Views Instant', true), 'Lifetime Refill · Instant');
  assert.equal(deriveCleanServiceTag('Fast Global Post Views', false), 'Global · Fast Start');
});

test('selectTopBalancedServices filters invalid/existing rows, balances up to 200 across platforms, and enforces Smart 3-Tier Markup + >=40% profit', () => {
  const platforms = [
    'Instagram',
    'YouTube',
    'Telegram',
    'WhatsApp',
    'Facebook',
    'X',
    'Snapchat',
    'Spotify',
    'Threads',
    'LinkedIn',
  ];
  const subLabels = ['Views', 'Followers', 'Likes', 'Comments', 'Story Views', 'Shares'];

  const syntheticRaw = [];
  let nextId = 10000;

  // Add invalid rows (must all be skipped)
  syntheticRaw.push(
    { serviceId: 0, name: 'Bad ID', category: 'Instagram', wholesalePer1kPaise: 500, minQty: 100, maxQty: 1000, refill: false },
    { serviceId: 10001, name: 'Zero rate', category: 'Instagram', wholesalePer1kPaise: 0, minQty: 100, maxQty: 1000, refill: false },
    { serviceId: 10002, name: 'Bad min', category: 'Instagram', wholesalePer1kPaise: 500, minQty: 0, maxQty: 1000, refill: false },
    { serviceId: 10003, name: 'Max < Min', category: 'Instagram', wholesalePer1kPaise: 500, minQty: 500, maxQty: 100, refill: false },
    // Existing curated service ID (4588) must be skipped
    { serviceId: 4588, name: 'Duplicate Curated Views', category: 'Instagram', wholesalePer1kPaise: 20, minQty: 100, maxQty: 50000, refill: true },
  );

  // Add 50 valid services per platform (500 valid total) across sub-categories and price tiers
  nextId = 20000;
  for (const plat of platforms) {
    for (let i = 0; i < 50; i++) {
      const sub = subLabels[i % subLabels.length];
      const wholesale = i % 3 === 0 ? 150 + i * 10 : i % 3 === 1 ? 1800 + i * 50 : 9500 + i * 100;
      syntheticRaw.push({
        serviceId: nextId++,
        name: `🚫PVT 🔥 ${plat} ${sub} Tier-${i + 1} | Instant | ${i % 2 === 0 ? '30D Refill' : 'Non-Drop'}`,
        category: `${plat} ${sub}`,
        wholesalePer1kPaise: wholesale,
        minQty: 100,
        maxQty: 50000,
        refill: i % 2 === 0,
      });
    }
  }

  const existingIds = CURATED_SERVICES.map((s) => s.id);
  const result = selectTopBalancedServices({
    rawServices: syntheticRaw,
    existingServiceIds: existingIds,
    targetCount: 200,
  });

  assert.equal(result.selected.length, 200);
  assert.equal(result.skippedInvalid, 4);
  assert.equal(result.skippedExisting, 1);

  // Every selected service must be unique, not in existingIds, cleanly sanitized, whole-rupee, and >= +40% profit
  const seen = new Set<number>();
  for (const svc of result.selected) {
    assert.equal(seen.has(svc.serviceId), false);
    assert.equal(existingIds.includes(svc.serviceId), false);
    seen.add(svc.serviceId);
    assert.equal(/pvt|🔥|🚫/i.test(svc.name), false);
    assert.equal(svc.sellPer1kPaise % 100, 0, `Expected whole rupee retail for #${svc.serviceId}`);
    assert.ok(
      svc.sellPer1kPaise >= Math.ceil(svc.apiPer1kPaise * MIN_PROFIT_FLOOR_MULTIPLIER),
      `Expected >= +40% floor for #${svc.serviceId}`,
    );
  }

  // Verify balanced platform distribution across all 10 platforms
  for (const plat of platforms) {
    assert.ok(
      (result.platformBreakdown[plat] ?? 0) >= 8,
      `Expected balanced representation for ${plat}, got ${result.platformBreakdown[plat]}`,
    );
  }
  assert.ok((result.platformBreakdown['Instagram'] ?? 0) >= 40);
  assert.ok((result.platformBreakdown['YouTube'] ?? 0) >= 30);
});

test('Strict platform classifier classifies Facebook Reel/Video ONLY as Facebook (never Instagram) and rejects ambiguous/conflicting services', () => {
  // Exact regression case from production bug
  const fbReel = classifySupplierServicePlatform(
    'Facebook Video & Reel Views',
    '🚫PVT Facebook Views · Reel/Video · 100K/Day',
  );
  assert.equal(fbReel.platform, 'Facebook');
  assert.equal(fbReel.conflict, false);
  assert.equal(detectPlatformFromCategoryOrName('Facebook Reels', 'Views · Reel/Video · 100K/Day'), 'Facebook');

  // Sanitized + displayed title must NEVER become "Instagram Facebook Views" or "Facebook Facebook Views"
  const fbClean = sanitizeSupplierServiceName('🚫PVT Facebook Views · Reel/Video · 100K/Day', 'Facebook');
  assert.equal(/pvt|🚫/i.test(fbClean), false);
  assert.equal(formatServiceDisplayTitle('Facebook', fbClean), 'Facebook Views · Reel/Video · 100K/Day');
  assert.equal(formatServiceDisplayTitle('Instagram', 'Facebook Views · Reel/Video · 100K/Day'), 'Facebook Views · Reel/Video · 100K/Day');
  assert.equal(formatServiceDisplayTitle('Facebook', 'Facebook Views · Reel/Video · 100K/Day'), 'Facebook Views · Reel/Video · 100K/Day');

  // Generic words like "Reel", "Story", "Short", "Views" alone MUST NOT classify to Instagram/YouTube
  const genericReel = classifySupplierServicePlatform('Video Promotion', 'Reel Views · 100K/Day');
  assert.equal(genericReel.platform, null);
  assert.equal(genericReel.conflict, false);
  const genericShort = classifySupplierServicePlatform('Fast Views', 'Shorts & Story Views');
  assert.equal(genericShort.platform, null);

  // Multi-platform conflict (e.g. mentions both Instagram and Facebook) MUST be rejected
  const conflict = classifySupplierServicePlatform('Instagram', 'Facebook Reel Views');
  assert.equal(conflict.platform, null);
  assert.equal(conflict.conflict, true);
  assert.deepEqual(conflict.matchedPlatforms.sort(), ['Facebook', 'Instagram']);

  // X prefix matching works without false-matching "10x" or "Max"
  assert.equal(classifySupplierServicePlatform('X / Twitter Followers', 'HQ Profile Followers').platform, 'X');
  assert.equal(classifySupplierServicePlatform('X Views', 'Instant Post Views').platform, 'X');
  assert.equal(classifySupplierServicePlatform('Fast Max 10x Views', 'Super Views').platform, null);

  // selectTopBalancedServices strictly skips 0-platform and multi-platform conflict services
  const autoRes = selectTopBalancedServices({
    rawServices: [
      {
        serviceId: 91001,
        name: '🚫PVT Facebook Views · Reel/Video · 100K/Day',
        category: 'Facebook Reels',
        wholesalePer1kPaise: 300,
        minQty: 100,
        maxQty: 100000,
        refill: true,
      },
      {
        serviceId: 91002,
        name: 'Reel Views Fast 50K/Day',
        category: 'General Video',
        wholesalePer1kPaise: 200,
        minQty: 100,
        maxQty: 100000,
        refill: false,
      },
      {
        serviceId: 91003,
        name: 'Instagram / Facebook Reel Views',
        category: 'Combo Social',
        wholesalePer1kPaise: 250,
        minQty: 100,
        maxQty: 100000,
        refill: false,
      },
    ],
    existingServiceIds: [],
    targetCount: 10,
  });
  assert.equal(autoRes.selected.length, 1);
  assert.equal(autoRes.selected[0].serviceId, 91001);
  assert.equal(autoRes.selected[0].platform, 'Facebook');
  assert.equal(autoRes.skippedInvalid, 2);
});

test('isMisclassifiedImportedService flags corrupted imported rows for auto-cleanup while sparing clean rows', () => {
  assert.equal(
    isMisclassifiedImportedService({ platform: 'Instagram', name: 'Facebook Views · Reel/Video · 100K/Day' }),
    true,
  );
  assert.equal(
    isMisclassifiedImportedService({ platform: 'Instagram', name: 'Instagram Facebook Views' }),
    true,
  );
  assert.equal(
    isMisclassifiedImportedService({ platform: 'Other', name: 'Generic Views' }),
    true,
  );
  assert.equal(
    isMisclassifiedImportedService({ platform: 'Facebook', name: 'Views · Reel/Video · 100K/Day' }),
    false,
  );
  assert.equal(
    isMisclassifiedImportedService({ platform: 'Instagram', name: 'Reel Views · Instant' }),
    false,
  );
});

test('validateOrderLinkForPlatform strictly blocks cross-platform links and normalizes supported @usernames', () => {
  // Instagram link on a Facebook service MUST be blocked with actionable message & detectedPlatform
  const igOnFb = validateOrderLinkForPlatform({
    rawLink: 'https://www.instagram.com/reel/Cx12345/',
    platform: 'Facebook',
    subCategory: 'Views',
    serviceName: 'Views · Reel/Video · 100K/Day',
  });
  assert.equal(igOnFb.ok, false);
  if (!igOnFb.ok) {
    assert.equal(igOnFb.detectedPlatform, 'Instagram');
    assert.match(igOnFb.error, /Facebook service/i);
    assert.match(igOnFb.error, /facebook\.com/i);
    assert.match(igOnFb.error, /Instagram/i);
  }

  // Facebook link on an Instagram service MUST be blocked
  const fbOnIg = validateOrderLinkForPlatform({
    rawLink: 'https://fb.watch/abc123XYZ/',
    platform: 'Instagram',
    subCategory: 'Views',
    serviceName: 'Reel Views · Fast',
  });
  assert.equal(fbOnIg.ok, false);
  if (!fbOnIg.ok) {
    assert.equal(fbOnIg.detectedPlatform, 'Facebook');
  }

  // Valid matching links succeed and strip tracking params
  const validFb = validateOrderLinkForPlatform({
    rawLink: 'https://www.facebook.com/reel/998877?utm_source=share',
    platform: 'Facebook',
    subCategory: 'Views',
    serviceName: 'Reel Views',
  });
  assert.equal(validFb.ok, true);
  if (validFb.ok) {
    assert.equal(validFb.normalizedLink, 'https://www.facebook.com/reel/998877');
  }

  // @username shortcut allowed for IG/TG/X Followers/Members, blocked for post/reel views
  const igUserFollowers = validateOrderLinkForPlatform({
    rawLink: '@dipansh_creator',
    platform: 'Instagram',
    subCategory: 'Followers',
    serviceName: 'Indian Followers · 30D Refill',
  });
  assert.equal(igUserFollowers.ok, true);
  if (igUserFollowers.ok) {
    assert.equal(igUserFollowers.normalizedLink, 'https://www.instagram.com/dipansh_creator/');
  }

  const tgChannelMembers = validateOrderLinkForPlatform({
    rawLink: '@godpanel_official',
    platform: 'Telegram',
    subCategory: 'Members',
    serviceName: 'Channel Members · Non-Drop',
  });
  assert.equal(tgChannelMembers.ok, true);
  if (tgChannelMembers.ok) {
    assert.equal(tgChannelMembers.normalizedLink, 'https://t.me/godpanel_official');
  }

  const igUserOnReelViews = validateOrderLinkForPlatform({
    rawLink: '@dipansh_creator',
    platform: 'Instagram',
    subCategory: 'Views',
    serviceName: 'Reel Views · Instant',
  });
  assert.equal(igUserOnReelViews.ok, false);
});

test('computeIdempotentAutoRefund refunds Canceled/Failed 100% and Partial pro-rata strictly once', () => {
  // 1. Canceled -> 100% refund on first sync
  const cancelFirst = computeIdempotentAutoRefund({
    status: 'Canceled',
    chargedPaise: 5000,
    quantity: 1000,
    remains: 1000,
    alreadyRefundedPaise: 0,
    orderCode: 'GP-4201',
  });
  assert.equal(cancelFirst.shouldRefund, true);
  assert.equal(cancelFirst.refundPaise, 5000);
  assert.equal(cancelFirst.totalRefundedPaise, 5000);
  assert.equal(cancelFirst.ledgerTitle, 'Auto-Refund · Order #GP-4201');

  // Second sync after already refunded -> 0 (strictly idempotent!)
  const cancelSecond = computeIdempotentAutoRefund({
    status: 'Cancelled',
    chargedPaise: 5000,
    quantity: 1000,
    remains: 1000,
    alreadyRefundedPaise: 5000,
    orderCode: 'GP-4201',
  });
  assert.equal(cancelSecond.shouldRefund, false);
  assert.equal(cancelSecond.refundPaise, 0);

  // 2. Partial -> exact pro-rata Math.floor(chargedPaise * (remains / quantity)) on first sync
  const partialFirst = computeIdempotentAutoRefund({
    status: 'Partial',
    chargedPaise: 4500, // ₹45.00
    quantity: 1000,
    remains: 350, // 35% undelivered -> ₹15.75 = 1575 paise
    alreadyRefundedPaise: 0,
    orderCode: 'GP-4202',
  });
  assert.equal(partialFirst.shouldRefund, true);
  assert.equal(partialFirst.refundPaise, 1575);
  assert.equal(partialFirst.totalRefundedPaise, 1575);
  assert.equal(partialFirst.isPartial, true);
  assert.equal(partialFirst.ledgerTitle, 'Auto-Refund (Partial) · Order #GP-4202');

  // Second sync on same Partial order -> 0 (strictly idempotent!)
  const partialSecond = computeIdempotentAutoRefund({
    status: 'Partial',
    chargedPaise: 4500,
    quantity: 1000,
    remains: 350,
    alreadyRefundedPaise: 1575,
    orderCode: 'GP-4202',
  });
  assert.equal(partialSecond.shouldRefund, false);
  assert.equal(partialSecond.refundPaise, 0);

  // Active / Completed statuses never refund
  const inProgress = computeIdempotentAutoRefund({
    status: 'In Progress',
    chargedPaise: 4500,
    quantity: 1000,
    remains: 350,
    alreadyRefundedPaise: 0,
    orderCode: 'GP-4203',
  });
  assert.equal(inProgress.shouldRefund, false);
  assert.equal(inProgress.refundPaise, 0);
});

test('Pre-order link-type guard blocks mismatched Post/Reel vs Profile/Channel links across Instagram, YouTube, X, and Telegram', () => {
  // Instagram: Profile URL blocked on Reel Views, Reel URL blocked on Followers
  const igProfileOnViews = validateOrderLinkForPlatform({
    rawLink: 'https://www.instagram.com/dipansh_creator/',
    platform: 'Instagram',
    subCategory: 'Views',
    serviceName: 'Reels Views · Ultra Fast',
  });
  assert.equal(igProfileOnViews.ok, false);
  if (!igProfileOnViews.ok) {
    assert.equal(igProfileOnViews.reasonCode, 'WRONG_LINK_TYPE');
    assert.match(igProfileOnViews.error, /REEL links only/i);
  }

  const igReelOnFollowers = validateOrderLinkForPlatform({
    rawLink: 'https://www.instagram.com/reel/Cx9988/',
    platform: 'Instagram',
    subCategory: 'Followers',
    serviceName: 'Indian Followers · 30D Refill',
  });
  assert.equal(igReelOnFollowers.ok, false);
  if (!igReelOnFollowers.ok) {
    assert.equal(igReelOnFollowers.reasonCode, 'WRONG_LINK_TYPE');
    assert.match(igReelOnFollowers.error, /Profile link/i);
  }

  // Instagram valid matches pass
  assert.equal(
    validateOrderLinkForPlatform({
      rawLink: 'https://www.instagram.com/reel/Cx9988/',
      platform: 'Instagram',
      subCategory: 'Views',
      serviceName: 'Reels Views',
    }).ok,
    true,
  );
  assert.equal(
    validateOrderLinkForPlatform({
      rawLink: 'https://www.instagram.com/dipansh_creator/',
      platform: 'Instagram',
      subCategory: 'Followers',
      serviceName: 'Indian Followers',
    }).ok,
    true,
  );
  assert.equal(
    validateOrderLinkForPlatform({
      rawLink: 'https://www.instagram.com/dipansh_creator/',
      platform: 'Instagram',
      subCategory: 'Views',
      serviceName: 'Story Views',
    }).ok,
    true,
  );

  // YouTube: Channel blocked on Views, Video blocked on Subscribers
  assert.equal(
    validateOrderLinkForPlatform({
      rawLink: 'https://www.youtube.com/@godpanel',
      platform: 'YouTube',
      subCategory: 'Views',
      serviceName: 'Native Video Views',
    }).ok,
    false,
  );
  assert.equal(
    validateOrderLinkForPlatform({
      rawLink: 'https://youtu.be/dQw4w9WgXcQ',
      platform: 'YouTube',
      subCategory: 'Subscribers',
      serviceName: 'Non-Drop Subscribers',
    }).ok,
    false,
  );
  assert.equal(
    validateOrderLinkForPlatform({
      rawLink: 'https://www.youtube.com/@godpanel',
      platform: 'YouTube',
      subCategory: 'Subscribers',
      serviceName: 'Non-Drop Subscribers',
    }).ok,
    true,
  );

  // X: Profile blocked on Post Views, Status blocked on Followers
  assert.equal(
    validateOrderLinkForPlatform({
      rawLink: 'https://x.com/dipansh',
      platform: 'X',
      subCategory: 'Views',
      serviceName: 'Post Views & Reach Boost',
    }).ok,
    false,
  );
  assert.equal(
    validateOrderLinkForPlatform({
      rawLink: 'https://x.com/dipansh/status/123456789',
      platform: 'X',
      subCategory: 'Followers',
      serviceName: 'Profile Followers',
    }).ok,
    false,
  );

  // Telegram: Channel blocked on Single Post Views, Post blocked on Members, Channel allowed on Auto Views
  assert.equal(
    validateOrderLinkForPlatform({
      rawLink: 'https://t.me/godpanel',
      platform: 'Telegram',
      subCategory: 'Views',
      serviceName: 'Post Views (Single Post)',
    }).ok,
    false,
  );
  assert.equal(
    validateOrderLinkForPlatform({
      rawLink: 'https://t.me/godpanel/42',
      platform: 'Telegram',
      subCategory: 'Members',
      serviceName: 'Channel Members',
    }).ok,
    false,
  );
  assert.equal(
    validateOrderLinkForPlatform({
      rawLink: 'https://t.me/godpanel',
      platform: 'Telegram',
      subCategory: 'Views',
      serviceName: 'Auto Views (Last 5 Posts)',
    }).ok,
    true,
  );
});

test('classifyReachabilityResponse blocks 404/private/unavailable links while passing bot-walls/timeouts gracefully', () => {
  assert.equal(classifyReachabilityResponse({ httpStatus: 404 }).ok, false);
  assert.equal(classifyReachabilityResponse({ httpStatus: 410 }).ok, false);
  assert.equal(
    classifyReachabilityResponse({
      httpStatus: 200,
      bodySnippet: '<html><body>This Account is Private</body></html>',
    }).ok,
    false,
  );
  assert.equal(
    classifyReachabilityResponse({
      httpStatus: 200,
      bodySnippet: "<html><body>Sorry, this page isn't available.</body></html>",
    }).ok,
    false,
  );

  const ok200 = classifyReachabilityResponse({
    httpStatus: 200,
    bodySnippet: '<html><title>Public Reel</title></html>',
  });
  assert.equal(ok200.ok, true);
  assert.equal(ok200.graceful, false);

  // Bot-walls & timeouts must pass gracefully so real public links are never falsely rejected
  for (const res of [
    classifyReachabilityResponse({ httpStatus: 403 }),
    classifyReachabilityResponse({ httpStatus: 429 }),
    classifyReachabilityResponse({ httpStatus: null, timedOut: true }),
    classifyReachabilityResponse({ httpStatus: null, networkError: true }),
  ]) {
    assert.equal(res.ok, true);
    assert.equal(res.graceful, true);
    assert.match(res.detail, /ensure account is Public/i);
  }
});

test('hasDuplicateActiveOrder blocks Pending/In Progress/Processing on same normalized link + serviceId and permits Completed/Refunded', () => {
  assert.equal(isActiveOrderStatus('Pending'), true);
  assert.equal(isActiveOrderStatus('In Progress'), true);
  assert.equal(isActiveOrderStatus('Processing'), true);
  assert.equal(isActiveOrderStatus('Completed'), false);
  assert.equal(isActiveOrderStatus('Refunded'), false);

  const existing = [
    {
      orderCode: 'GP-1001',
      serviceId: 4588,
      link: 'https://www.instagram.com/reel/ABC123/',
      status: 'Processing',
    },
    {
      orderCode: 'GP-1002',
      serviceId: 4588,
      link: 'https://www.instagram.com/reel/DONE99/',
      status: 'Completed',
    },
    {
      orderCode: 'GP-1003',
      serviceId: 4588,
      link: 'https://www.instagram.com/reel/REF99/',
      status: 'Refunded',
    },
  ];

  // Same link with tracking params on active order -> blocked
  const dup = hasDuplicateActiveOrder(
    existing,
    4588,
    'https://instagram.com/reel/ABC123?igsh=xyz123',
  );
  assert.equal(dup.duplicate, true);
  assert.equal(dup.existingOrderCode, 'GP-1001');

  // Different service on same link -> allowed
  assert.equal(
    hasDuplicateActiveOrder(existing, 9090, 'https://www.instagram.com/reel/ABC123/').duplicate,
    false,
  );

  // Completed or Refunded order on same link -> allowed
  assert.equal(
    hasDuplicateActiveOrder(existing, 4588, 'https://www.instagram.com/reel/DONE99/').duplicate,
    false,
  );
  assert.equal(
    hasDuplicateActiveOrder(existing, 4588, 'https://www.instagram.com/reel/REF99/').duplicate,
    false,
  );
});

test('buildReferralUrl defaults to https://god-smm.ai.studio and isInAppSocialBrowser detects Instagram/Facebook webviews only', () => {
  assert.equal(DEFAULT_PUBLIC_APP_ORIGIN, 'https://god-smm.ai.studio');
  assert.equal(buildReferralUrl('GOD42'), 'https://god-smm.ai.studio/?ref=GOD42');
  assert.equal(
    buildReferralUrl('GOD42', 'https://god-smm.ai.studio'),
    'https://god-smm.ai.studio/?ref=GOD42',
  );
  assert.equal(
    buildReferralUrl('GOD42', 'https://custom-host.example/'),
    'https://custom-host.example/?ref=GOD42',
  );
  assert.equal(buildReferralUrl('GOD42').includes('god-panel.ai.studio'), false);

  assert.equal(
    isInAppSocialBrowser(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21E219 Instagram 325.0.0.21.97',
    ),
    true,
  );
  assert.equal(
    isInAppSocialBrowser('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 [FBAN/EMA;FBAV/390.0.0]'),
    true,
  );
  assert.equal(
    isInAppSocialBrowser(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
    ),
    false,
  );
});

test('Strict Content-Type Separation (Reel vs Post vs Shorts vs Channel) and 1-Tap Auto-Switch matcher work across platforms', () => {
  // Verify derived link types for key services
  assert.equal(deriveServiceLinkType('Instagram', 'Views', 'Reel & Video Views'), 'ig_reel_only');
  assert.equal(deriveServiceLinkType('Instagram', 'Likes', 'Indian Post Likes'), 'ig_post_only');
  assert.equal(deriveServiceLinkType('Instagram', 'Comments & Shares', 'Post & Reel Shares'), 'ig_reel_or_post');
  assert.equal(deriveServiceLinkType('Instagram', 'Story Views', 'Story Views'), 'ig_story');
  assert.equal(deriveServiceLinkType('Instagram', 'Followers', 'Indian Followers'), 'ig_profile');
  assert.equal(deriveServiceLinkType('YouTube', 'Shorts', 'YouTube Shorts Views'), 'yt_shorts');
  assert.equal(deriveServiceLinkType('YouTube', 'Views', 'Native Video Views'), 'yt_video');
  assert.equal(deriveServiceLinkType('YouTube', 'Subscribers', 'Non-Drop Subscribers'), 'yt_channel');
  assert.equal(deriveServiceLinkType('Facebook', 'Views', 'Lifetime Non-Drop Reel Views'), 'fb_reel');
  assert.equal(deriveServiceLinkType('Facebook', 'Followers', 'Page & Profile Followers'), 'fb_page');
  assert.equal(deriveServiceLinkType('Telegram', 'Members', 'Channel Members'), 'tg_channel');
  assert.equal(deriveServiceLinkType('Telegram', 'Views', 'Post Views (Single Post)'), 'tg_post');

  assert.equal(getLinkTypeMeta('ig_reel_only').badgeLabel, 'Reel Only (/reel/)');
  assert.equal(getLinkTypeMeta('ig_post_only').badgeLabel, 'Post / Photo (/p/)');
  assert.equal(getLinkTypeMeta('yt_shorts').badgeLabel, 'Shorts Only (/shorts/)');

  // Photo Post (/p/) MUST be blocked on ig_reel_only (#4588)
  const photoOnReel = validateOrderLinkForPlatform({
    rawLink: 'https://www.instagram.com/p/C9abc123/?igsh=xyz',
    platform: 'Instagram',
    subCategory: 'Views',
    serviceName: 'Reel & Video Views',
    linkType: 'ig_reel_only',
  });
  assert.equal(photoOnReel.ok, false);
  if (!photoOnReel.ok) {
    assert.equal(photoOnReel.reasonCode, 'WRONG_LINK_TYPE');
    assert.equal(photoOnReel.expectedLinkType, 'ig_reel_only');
    assert.equal(photoOnReel.detectedLinkType, 'ig_post_only');
  }

  // 1-Tap Auto-Switch finds matching Instagram Post service (#6965 Indian Post Likes) for /p/ URL
  const catalogWithTypes = CURATED_SERVICES.map((svc) => ({
    ...svc,
    subCategory: deriveServiceSubCategory(svc.name, svc.tag, svc.subCategory, svc.platform),
    linkType: deriveServiceLinkType(svc.platform, svc.subCategory, svc.name, svc.tag),
  }));
  const matchedIgPost = findBestMatchingServiceForLink(
    'https://www.instagram.com/p/C9abc123/',
    catalogWithTypes,
    4588,
  );
  assert.ok(matchedIgPost);
  assert.equal(matchedIgPost.platform, 'Instagram');
  assert.equal(matchedIgPost.id, 6965);

  // YouTube Shorts (/shorts/) MUST be blocked on yt_video (#7870) and match a yt_shorts service
  const shortsOnVideo = validateOrderLinkForPlatform({
    rawLink: 'https://www.youtube.com/shorts/dQw4w9WgXcQ?si=123',
    platform: 'YouTube',
    subCategory: 'Views',
    serviceName: 'Native Video Views',
    linkType: 'yt_video',
  });
  assert.equal(shortsOnVideo.ok, false);
  if (!shortsOnVideo.ok) {
    assert.equal(shortsOnVideo.expectedLinkType, 'yt_video');
    assert.equal(shortsOnVideo.detectedLinkType, 'yt_shorts');
  }

  const catalogWithYtShorts = [
    ...catalogWithTypes,
    {
      ...CURATED_SERVICES[14],
      id: 99001,
      platform: 'YouTube' as const,
      subCategory: 'Shorts' as const,
      linkType: 'yt_shorts' as const,
      name: 'Shorts Views · Instant',
    },
  ];
  const matchedYtShorts = findBestMatchingServiceForLink(
    'https://www.youtube.com/shorts/dQw4w9WgXcQ',
    catalogWithYtShorts,
    7870,
  );
  assert.equal(matchedYtShorts?.id, 99001);

  // Facebook bare page URL blocked on fb_reel and auto-switches to fb_page (#4936)
  const fbPageOnReel = validateOrderLinkForPlatform({
    rawLink: 'https://www.facebook.com/godpanelpage',
    platform: 'Facebook',
    subCategory: 'Views',
    serviceName: 'Lifetime Non-Drop Reel Views',
    linkType: 'fb_reel',
  });
  assert.equal(fbPageOnReel.ok, false);
  const matchedFbPage = findBestMatchingServiceForLink(
    'https://www.facebook.com/godpanelpage',
    catalogWithTypes,
    8598,
  );
  assert.equal(matchedFbPage?.platform, 'Facebook');
  assert.equal(matchedFbPage?.linkType, 'fb_page');

  assert.equal(detectUrlLinkType('https://t.me/godpanel/42').linkType, 'tg_post');
  assert.equal(detectUrlLinkType('https://t.me/godpanel').linkType, 'tg_channel');
});

test('Completed Before -> After Growth Proof, sync age formatter, idempotency sanitizer, ₹5 Welcome Vault, First-Order Picks, and GOD ULTRA savings work accurately', () => {
  // Completed with valid startCount -> shows Before -> After
  const proofWithStart = computeCompletedGrowthProof({
    status: 'Completed',
    quantity: 1000,
    deliveredCount: 1000,
    startCount: 1240,
  });
  assert.ok(proofWithStart);
  assert.equal(proofWithStart.hasBeforeAfter, true);
  assert.equal(proofWithStart.beforeCount, 1240);
  assert.equal(proofWithStart.afterCount, 2240);
  assert.equal(proofWithStart.label, 'Before: 1,240 → After: 2,240 (+1,000 delivered)');

  // Completed with missing or 0 startCount -> clean +1,000 delivered (no fake before count)
  const proofNoStart = computeCompletedGrowthProof({
    status: 'Completed',
    quantity: 1000,
    deliveredCount: 1000,
    startCount: 0,
  });
  assert.ok(proofNoStart);
  assert.equal(proofNoStart.hasBeforeAfter, false);
  assert.equal(proofNoStart.label, '+1,000 delivered');

  // Non-completed returns null
  assert.equal(
    computeCompletedGrowthProof({ status: 'In Progress', quantity: 1000, deliveredCount: 500, startCount: 1200 }),
    null,
  );

  // Sync timestamp formatter
  const now = Date.parse('2026-12-14T10:00:00Z');
  assert.equal(formatRelativeSyncAgo(new Date(now - 2000).toISOString(), now), 'Last synced just now');
  assert.equal(formatRelativeSyncAgo(new Date(now - 25_000).toISOString(), now), 'Last synced 25s ago');
  assert.equal(formatRelativeSyncAgo(new Date(now - 5 * 60_000).toISOString(), now), 'Last synced 5m ago');

  // Idempotency key sanitizer accepts valid keys and rejects malformed/injection inputs
  assert.equal(sanitizeIdempotencyKey('ord_1234-5678_abcd'), 'ord_1234-5678_abcd');
  assert.equal(sanitizeIdempotencyKey('short'), null);
  assert.equal(sanitizeIdempotencyKey('bad key with spaces!'), null);
  assert.equal(sanitizeIdempotencyKey(null), null);

  // ₹5 Welcome Vault (500 paise) respects ₹30+ unlock rule and +35% net profit floor
  assert.equal(WELCOME_VAULT_PAISE, 500);
  const igViews = getServiceById(4588)!; // ₹3/1K reasonable price
  const under30 = calculateOrderPricing({
    service: igViews,
    quantity: 6000, // ₹18 (< ₹30)
    vaultBalancePaise: WELCOME_VAULT_PAISE,
  });
  assert.equal(under30.vaultRedeemedPaise, 0);

  const over30 = calculateOrderPricing({
    service: igViews,
    quantity: 12000, // ₹36 (>= ₹30) -> ₹5 welcome vault unlocks cleanly
    vaultBalancePaise: WELCOME_VAULT_PAISE,
  });
  assert.equal(over30.vaultRedeemedPaise, 500);
  assert.equal(over30.chargedPaise, 3100);
  assert.ok(over30.chargedPaise >= Math.ceil(over30.wholesaleCostPaise * MIN_PROFIT_FLOOR_MULTIPLIER));

  // Best-for-First-Order picks return up to 3 top verified services for each platform
  const igTopPicks = pickFirstOrderTopServices(CURATED_SERVICES, 'Instagram', 3);
  assert.equal(igTopPicks.length, 3);
  assert.ok(igTopPicks.every((s) => s.platform === 'Instagram' && s.minQty <= 1000));

  // Inline GOD ULTRA savings shows savings >= ₹2 for non-members and 0 for ULTRA members
  const igFollowers = getServiceById(9091)!;
  const baseQuote = calculateOrderPricing({ service: igFollowers, quantity: 1000 });
  const ultraSavings = computeUltraOrderSavingsPaise({
    service: igFollowers,
    quantity: 1000,
    currentPayablePaise: baseQuote.chargedPaise,
    membershipTier: 'none',
  });
  assert.ok(ultraSavings >= 200, `Expected savings >= ₹2, got ${ultraSavings}`);
  assert.equal(
    computeUltraOrderSavingsPaise({
      service: igFollowers,
      quantity: 1000,
      currentPayablePaise: baseQuote.chargedPaise,
      membershipTier: 'ultra',
    }),
    0,
  );
});

test('inferServiceLinkType classifies Reach/Impressions/Profile Visits/Explore (#3731) as ig_reel_or_post, never ig_reel_only or ig_profile', () => {
  // Exact #3731 service case: must be ig_reel_or_post (/reel/ or /p/)
  const reachLinkType = inferServiceLinkType(
    'Instagram',
    'Views',
    'Instagram Reach Impressions Profile Visits and Explore',
    'Instant',
  );
  assert.equal(reachLinkType, 'ig_reel_or_post');
  assert.notEqual(reachLinkType, 'ig_reel_only');
  assert.notEqual(reachLinkType, 'ig_profile');

  // Accepts both /reel/ and /p/ links, rejects bare profile link
  assert.equal(
    validateOrderLinkForPlatform({
      rawLink: 'https://www.instagram.com/reel/ABC123xyz/',
      platform: 'Instagram',
      subCategory: 'Views',
      serviceName: 'Instagram Reach Impressions Profile Visits and Explore',
      linkType: reachLinkType,
    }).ok,
    true,
  );
  assert.equal(
    validateOrderLinkForPlatform({
      rawLink: 'https://www.instagram.com/p/POST123xyz/',
      platform: 'Instagram',
      subCategory: 'Views',
      serviceName: 'Instagram Reach Impressions Profile Visits and Explore',
      linkType: reachLinkType,
    }).ok,
    true,
  );
  assert.equal(
    validateOrderLinkForPlatform({
      rawLink: 'https://www.instagram.com/dipansh/',
      platform: 'Instagram',
      subCategory: 'Views',
      serviceName: 'Instagram Reach Impressions Profile Visits and Explore',
      linkType: reachLinkType,
    }).ok,
    false,
  );

  // Explicit Reel Views -> ig_reel_only; Photo Post -> ig_post_only; Followers -> ig_profile
  assert.equal(
    inferServiceLinkType('Instagram', 'Views', 'Instagram Reels Views Ultra Fast', 'Instant'),
    'ig_reel_only',
  );
  assert.equal(
    inferServiceLinkType('Instagram', 'Likes', 'Instagram Photo Post Likes', 'Fast'),
    'ig_post_only',
  );
  assert.equal(
    inferServiceLinkType('Instagram', 'Followers', 'Instagram Real Followers 30D Refill', '30D Refill'),
    'ig_profile',
  );
  assert.equal(
    inferServiceLinkType('Instagram', 'Views', 'Instagram Story Views Fast', 'Instant'),
    'ig_story',
  );
});

test('Platform sub-category chips cleanly separate Instagram, YouTube, Facebook, and Telegram, and Best-for-First-Order strictly matches active sub-category', () => {
  const sampleCatalog = [
    ...CURATED_SERVICES,
    {
      id: 3731,
      platform: 'Instagram' as const,
      subCategory: 'Views' as const,
      name: 'Instagram Reach Impressions Profile Visits and Explore',
      wholesalePer1kPaise: 400,
      sellPer1kPaise: 1200,
      minQty: 100,
      maxQty: 100000,
      tag: 'Instant',
      refillProtected: false,
      linkType: 'ig_reel_or_post' as const,
    },
    {
      id: 99301,
      platform: 'Instagram' as const,
      subCategory: 'Views' as const,
      name: 'Instagram Story Views Instant',
      wholesalePer1kPaise: 500,
      sellPer1kPaise: 1400,
      minQty: 100,
      maxQty: 50000,
      tag: 'Instant',
      refillProtected: false,
      linkType: 'ig_story' as const,
    },
    {
      id: 99302,
      platform: 'YouTube' as const,
      subCategory: 'Views' as const,
      name: 'YouTube Shorts Views Non-Drop',
      wholesalePer1kPaise: 1500,
      sellPer1kPaise: 3200,
      minQty: 100,
      maxQty: 100000,
      tag: 'Fast',
      refillProtected: true,
      linkType: 'yt_shorts' as const,
    },
  ];

  // Bucket checks
  assert.equal(
    getPlatformPickerBucket(sampleCatalog.find((s) => s.id === 3731)!),
    'Post & Reach',
  );
  assert.equal(
    getPlatformPickerBucket(sampleCatalog.find((s) => s.id === 99301)!),
    'Story Views',
  );
  assert.equal(
    getPlatformPickerBucket(getServiceById(4588)!),
    'Reel Views',
  );
  assert.equal(
    getPlatformPickerBucket(getServiceById(9091)!),
    'Followers',
  );
  assert.equal(
    getPlatformPickerBucket(sampleCatalog.find((s) => s.id === 99302)!),
    'Shorts',
  );

  // Chip separation per platform
  const igChips = getPlatformPickerChips(
    'Instagram',
    sampleCatalog.filter((s) => s.platform === 'Instagram'),
  ).map((c) => c.id);
  assert.equal(igChips[0], 'All');
  assert.ok(igChips.includes('Reel Views'));
  assert.ok(igChips.includes('Post & Reach'));
  assert.ok(igChips.includes('Story Views'));
  assert.ok(igChips.includes('Followers'));

  const ytChips = getPlatformPickerChips(
    'YouTube',
    sampleCatalog.filter((s) => s.platform === 'YouTube'),
  ).map((c) => c.id);
  assert.ok(ytChips.includes('Shorts'));
  assert.ok(ytChips.includes('Video Views'));

  const fbChips = getPlatformPickerChips(
    'Facebook',
    sampleCatalog.filter((s) => s.platform === 'Facebook'),
  ).map((c) => c.id);
  assert.ok(fbChips.includes('Reel Views'));
  assert.ok(fbChips.includes('Followers & Page'));

  const tgChips = getPlatformPickerChips(
    'Telegram',
    sampleCatalog.filter((s) => s.platform === 'Telegram'),
  ).map((c) => c.id);
  assert.ok(tgChips.includes('Channel Members'));
  assert.ok(tgChips.includes('Post Views'));

  // Best for First Order strictly matches selected sub-category (never leaks Followers into Reel Views or Post & Reach)
  const reelTopPicks = pickFirstOrderTopServices(sampleCatalog, 'Instagram', 3, 'Reel Views');
  assert.ok(reelTopPicks.length > 0);
  for (const pick of reelTopPicks) {
    assert.equal(getPlatformPickerBucket(pick), 'Reel Views');
    assert.notEqual(
      pick.linkType ?? deriveServiceLinkType(pick.platform, pick.subCategory, pick.name, pick.tag),
      'ig_profile',
    );
  }

  const postReachTopPicks = pickFirstOrderTopServices(sampleCatalog, 'Instagram', 3, 'Post & Reach');
  assert.ok(postReachTopPicks.length > 0);
  for (const pick of postReachTopPicks) {
    assert.equal(getPlatformPickerBucket(pick), 'Post & Reach');
    assert.notEqual(
      pick.linkType ?? deriveServiceLinkType(pick.platform, pick.subCategory, pick.name, pick.tag),
      'ig_profile',
    );
  }
});

test('applyLiveServiceLimits overlays live supplier minQty/maxQty (5M+) safely and rejects invalid limits', () => {
  const reelViews = getServiceById(4588)!;
  assert.equal(reelViews.maxQty, 100000);

  const overlaid = applyLiveServiceLimits(reelViews, { minQty: 100, maxQty: 5_000_000 });
  assert.equal(overlaid.minQty, 100);
  assert.equal(overlaid.maxQty, 5_000_000);
  assert.equal(overlaid.id, reelViews.id);

  // Invalid limits fall back cleanly to base service limits
  assert.equal(applyLiveServiceLimits(reelViews, null).maxQty, 100000);
  assert.equal(applyLiveServiceLimits(reelViews, { minQty: 0, maxQty: 5000 }).maxQty, 100000);
  assert.equal(applyLiveServiceLimits(reelViews, { minQty: 1000, maxQty: 500 }).maxQty, 100000);
});

test('buildDynamicQuantityPresets adapts to small-max and 5M+ large-max services strictly inside [minQty, maxQty]', () => {
  assert.deepEqual(buildDynamicQuantityPresets(10, 5000), [10, 500, 1000, 2500]);
  assert.deepEqual(buildDynamicQuantityPresets(100, 5_000_000), [1000, 10000, 50000, 100000]);
  assert.deepEqual(buildDynamicQuantityPresets(5000, 5_000_000), [5000, 10000, 50000, 100000]);
  assert.deepEqual(buildDynamicQuantityPresets(50, 25000), [50, 500, 1000, 2500]);
  assert.deepEqual(buildDynamicQuantityPresets(500, 500), [500]);

  assert.equal(formatCompactQtyLabel(5_000_000), '5M');
  assert.equal(formatCompactQtyLabel(2_500_000), '2.5M');
  assert.equal(formatCompactQtyLabel(100_000), '100K');
  assert.equal(formatCompactQtyLabel(2_500), '2.5K');
  assert.equal(formatCompactQtyLabel(500), '500');
});

test('calculateMaxAffordableQuantity computes exact highest valid quantity with discounts, ₹30 vault cliff, and 5M+ cap', () => {
  const reelViews = applyLiveServiceLimits(getServiceById(4588)!, {
    minQty: 100,
    maxQty: 5_000_000,
  });

  // Wallet cannot afford minQty (100 units at ₹3/1K = ₹0.30 = 30 paise)
  assert.equal(
    calculateMaxAffordableQuantity({
      service: reelViews,
      walletBalancePaise: 20,
    }),
    null,
  );

  // ₹30 wallet with ₹3/1K rate -> highest affordable qty where charged <= 3000 and qty+1 > 3000
  const q10k = calculateMaxAffordableQuantity({
    service: reelViews,
    walletBalancePaise: 3000,
  });
  assert.ok(q10k !== null && q10k >= 10000);
  assert.ok(calculateOrderPricing({ service: reelViews, quantity: q10k! }).chargedPaise <= 3000);
  assert.ok(calculateOrderPricing({ service: reelViews, quantity: q10k! + 1 }).chargedPaise > 3000);

  // With GOD ULTRA 14% OFF, ₹30 wallet affords more units and stays <= wallet
  const qUltra = calculateMaxAffordableQuantity({
    service: reelViews,
    walletBalancePaise: 3000,
    membershipDiscountPct: 14,
  });
  assert.ok(qUltra !== null && qUltra > 10000);
  const ultraPricing = calculateOrderPricing({
    service: reelViews,
    quantity: qUltra!,
    membershipDiscountPct: 14,
  });
  assert.ok(ultraPricing.chargedPaise <= 3000);
  const ultraNext = calculateOrderPricing({
    service: reelViews,
    quantity: qUltra! + 1,
    membershipDiscountPct: 14,
  });
  assert.ok(ultraNext.chargedPaise > 3000);

  // Vault ₹30 unlock cliff test: wallet = ₹28 (2800 paise), vault = ₹5 (500 paise), sell = ₹10/1K
  const customSvc = {
    ...reelViews,
    apiPer1kPaise: 400,
    sellPer1kPaise: 1000,
    minRetailFloorPer1kPaise: 1000,
    minQty: 100,
    maxQty: 100_000,
  };
  const qVaultCliff = calculateMaxAffordableQuantity({
    service: customSvc,
    walletBalancePaise: 2800,
    vaultBalancePaise: 500,
    effectiveSellPer1kPaise: 1000,
  });
  // At 3,300 units: base = ₹33, vault unlocks −₹5 -> payable = ₹28 <= ₹28 wallet!
  assert.equal(qVaultCliff, 3300);

  // Massive wallet caps cleanly at live service.maxQty (5,000,000)
  const qMaxCap = calculateMaxAffordableQuantity({
    service: reelViews,
    walletBalancePaise: 900_000_000,
  });
  assert.equal(qMaxCap, 5_000_000);
});

test('Big-order pricing math (1M–10M units) has zero integer overflow and exact >= +35% net profit floor', () => {
  const highRateSvc = applyLiveServiceLimits(getServiceById(8924)!, {
    minQty: 50,
    maxQty: 10_000_000,
  });

  // 5,000,000 units of Reel Views (api=5 paise/1K, reasonable sell=300 paise/1K)
  const reelViews5M = calculateOrderPricing({
    service: applyLiveServiceLimits(getServiceById(4588)!, { minQty: 100, maxQty: 5_000_000 }),
    quantity: 5_000_000,
    membershipDiscountPct: 14,
    vaultBalancePaise: 50_000,
  });
  assert.equal(reelViews5M.basePricePaise, 1_500_000); // ₹15,000.00
  assert.equal(reelViews5M.wholesaleCostPaise, 25_000); // ₹250.00
  assert.equal(reelViews5M.minProfitChargedPaise, computeMinProfitFloorPaise(25_000));
  assert.equal(reelViews5M.isBelowProfitFloor, false);
  assert.ok(reelViews5M.chargedPaise >= reelViews5M.minProfitChargedPaise);
  assert.ok(Number.isSafeInteger(reelViews5M.chargedPaise));

  // 1,000,000 units of high-rate service (api=171370 paise/1K)
  const subs1M = calculateOrderPricing({
    service: highRateSvc,
    quantity: 1_000_000,
    membershipDiscountPct: 14,
    spendLadderPct: 15,
    vaultBalancePaise: 500_000,
  });
  assert.equal(subs1M.wholesaleCostPaise, 171_370_000);
  assert.equal(subs1M.minProfitChargedPaise, computeMinProfitFloorPaise(171_370_000));
  assert.equal(subs1M.isBelowProfitFloor, false);
  assert.ok(subs1M.chargedPaise >= subs1M.minProfitChargedPaise);
  assert.ok(subs1M.netProfitPaise / subs1M.wholesaleCostPaise >= 0.35);
  assert.ok(Number.isSafeInteger(subs1M.basePricePaise));

  // Direct BigInt helper accuracy on massive numbers (+35% profit floor)
  assert.equal(computePer1kPaiseTotal(250_300, 10_000_000), 2_503_000_000);
  assert.equal(computeMinProfitFloorPaise(1_000_000), 1_350_000);
  assert.equal(computeMinProfitFloorPaise(101), 137);
});

test('Mega Viral Pack (100K Reel Views + 20K Likes) and all 4 Viral & Creator Packs enforce live pricing, min/max limits, strict link types, and +35% profit floor', () => {
  const megaPack = CREATOR_BUNDLES.find((b) => b.id === 'mega-viral-pack')!;
  assert.ok(megaPack);
  assert.equal(megaPack.badge, 'Most Popular');
  assert.equal(megaPack.legs[0].quantity, 100_000);
  assert.equal(megaPack.legs[1].quantity, 20_000);

  // Mega Viral Pack normal = 100 * ₹3 + 20 * ₹10 = ₹300 + ₹200 = ₹500; ~8% bundle off = ₹460 (saves ₹40)
  const megaQuote = calculatePackPricing({
    bundle: megaPack,
    catalogServices: CURATED_SERVICES,
  });
  assert.equal(megaQuote.outOfRangeError, null);
  assert.equal(megaQuote.normalTotalPaise, 50_000); // ₹500
  assert.equal(megaQuote.bundlePricePaise, 46_000); // ₹460
  assert.equal(megaQuote.savingsPaise, 4_000); // ₹40 saved (8%)
  assert.equal(megaQuote.isBelowProfitFloor, false);
  assert.ok(megaQuote.totalChargedPaise >= computeMinProfitFloorPaise(megaQuote.totalWholesalePaise));
  assert.equal(
    megaQuote.legs.reduce((s, l) => s + l.chargedPaise, 0),
    megaQuote.totalChargedPaise,
  );

  // Mega Viral Pack with max 15% discount + ₹50 Cashback Vault still respects <= 15% cap and +35% hard profit floor
  const megaUltraVault = calculatePackPricing({
    bundle: megaPack,
    catalogServices: CURATED_SERVICES,
    extraUserDiscountPct: 19, // exceeds 15% -> strictly capped at 15%
    vaultBalancePaise: 5000,
  });
  assert.equal(megaUltraVault.appliedDiscountPct, 15);
  assert.equal(megaUltraVault.isBelowProfitFloor, false);
  assert.ok(
    megaUltraVault.totalChargedPaise >= computeMinProfitFloorPaise(megaUltraVault.totalWholesalePaise),
  );

  // Wholesale spike on a pack leg clamps discount cleanly to preserve +35% profit floor
  const spikedCatalog = CURATED_SERVICES.map((svc) =>
    svc.id === 4588
      ? { ...svc, apiPer1kPaise: 250, sellPer1kPaise: 360 }
      : svc.id === 6965
        ? { ...svc, apiPer1kPaise: 700, sellPer1kPaise: 1000 }
        : svc,
  );
  const spikedQuote = calculatePackPricing({
    bundle: megaPack,
    catalogServices: spikedCatalog,
    extraUserDiscountPct: 14,
    vaultBalancePaise: 5000,
  });
  assert.equal(spikedQuote.isBelowProfitFloor, false);
  assert.ok(spikedQuote.totalChargedPaise >= computeMinProfitFloorPaise(spikedQuote.totalWholesalePaise));

  // YouTube Viral Shorts Pack resolves real active YT Shorts Views service (#7416) dynamically when present
  const ytShortsPack = CREATOR_BUNDLES.find((b) => b.id === 'yt-viral-shorts-pack')!;
  const catalogWithRealShorts = [
    ...CURATED_SERVICES,
    {
      id: 7416,
      platform: 'YouTube' as const,
      subCategory: 'Shorts' as const,
      name: 'Views [ Video/Shorts ] · NON Drop · 30 Days',
      apiPer1kPaise: 4200,
      sellPer1kPaise: 6700,
      minRetailFloorPer1kPaise: 5700,
      minQty: 100,
      maxQty: 1_000_000,
      tag: '30D Refill',
      refillProtected: true,
      linkType: 'yt_shorts' as const,
      goalKeywords: ['youtube', 'shorts', 'views'],
    },
  ];
  const ytPackQuote = calculatePackPricing({
    bundle: ytShortsPack,
    catalogServices: catalogWithRealShorts,
  });
  assert.equal(ytPackQuote.outOfRangeError, null);
  assert.equal(ytPackQuote.legs[0].service.id, 7416);
  assert.equal(ytPackQuote.legs[1].service.id, 8950);
  assert.ok(ytPackQuote.totalChargedPaise >= computeMinProfitFloorPaise(ytPackQuote.totalWholesalePaise));

  // Live minQty/maxQty violation sets outOfRangeError instead of allowing an invalid supplier dispatch
  const tooSmallMaxCatalog = CURATED_SERVICES.map((svc) =>
    svc.id === 4588 || svc.id === 8627 ? { ...svc, maxQty: 50_000 } : svc,
  );
  const blockedByLimit = calculatePackPricing({
    bundle: megaPack,
    catalogServices: tooSmallMaxCatalog,
  });
  assert.ok(blockedByLimit.outOfRangeError);
  assert.match(blockedByLimit.outOfRangeError || '', /outside the live supplier range/i);

  // Strict linkType enforcement on Viral Packs BEFORE charging:
  // Instagram Reel packs accept /reel/ and block /p/ and profile URLs
  assert.equal(
    validateOrderLinkForPlatform({
      rawLink: 'https://www.instagram.com/reel/ABC123xyz/?igsh=track',
      platform: megaPack.platform,
      serviceName: megaPack.name,
      linkType: megaPack.linkType,
    }).ok,
    true,
  );
  assert.equal(
    validateOrderLinkForPlatform({
      rawLink: 'https://www.instagram.com/p/POST123/',
      platform: megaPack.platform,
      serviceName: megaPack.name,
      linkType: megaPack.linkType,
    }).ok,
    false,
  );
  assert.equal(
    validateOrderLinkForPlatform({
      rawLink: 'https://www.instagram.com/dipansh/',
      platform: megaPack.platform,
      serviceName: megaPack.name,
      linkType: megaPack.linkType,
    }).ok,
    false,
  );

  // YouTube Viral Shorts Pack accepts /shorts/ and blocks watch?v= and channels
  assert.equal(
    validateOrderLinkForPlatform({
      rawLink: 'https://www.youtube.com/shorts/dQw4w9WgXcQ?si=track',
      platform: ytShortsPack.platform,
      serviceName: ytShortsPack.name,
      linkType: ytShortsPack.linkType,
    }).ok,
    true,
  );
  assert.equal(
    validateOrderLinkForPlatform({
      rawLink: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      platform: ytShortsPack.platform,
      serviceName: ytShortsPack.name,
      linkType: ytShortsPack.linkType,
    }).ok,
    false,
  );
});





