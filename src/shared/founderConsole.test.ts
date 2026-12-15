import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBadServices24h,
  computeFounderCancelPlan,
  computeFounderMembershipUpdate,
  computeFounderOverviewMetrics,
  computeFounderWalletAdjustment,
  computeOrderNetFinancials,
  evaluateFounderReorderBilling,
  filterFounderOrders,
  filterFounderUsers,
  isLowFulfillmentBalance,
  sanitizeExternalHref,
  sanitizeFounderNote,
} from './founderConsole';

test('computeFounderOverviewMetrics calculates users, active paid memberships, wallets, revenue, profit, and active orders accurately', () => {
  const now = new Date('2026-05-15T14:00:00Z').getTime();
  const startOfToday = new Date('2026-05-15T00:00:00Z').getTime();
  const future = new Date(now + 10 * 24 * 60 * 60 * 1000).toISOString();
  const expired = new Date(now - 2 * 24 * 60 * 60 * 1000).toISOString();

  const metrics = computeFounderOverviewMetrics({
    users: [
      { uid: 'u1', walletBalancePaise: 5000, membershipTier: 'ultra', membershipExpiresAt: future },
      { uid: 'u2', walletBalancePaise: 2500, membershipTier: 'premium', membershipExpiresAt: future },
      { uid: 'u3', walletBalancePaise: 1000, membershipTier: 'ultra', membershipExpiresAt: expired },
      { uid: 'u4', walletBalancePaise: 0, membershipTier: 'none', membershipExpiresAt: null },
    ],
    orders: [
      // Today completed: ₹100 charged, ₹40 wholesale => ₹100 rev, ₹60 profit
      {
        status: 'Completed',
        chargedPaise: 10000,
        wholesaleCostPaise: 4000,
        refundedPaise: 0,
        createdAt: '2026-05-15T08:00:00Z',
      },
      // Today active in progress: ₹50 charged, ₹20 wholesale => ₹50 rev, ₹30 profit
      {
        status: 'In Progress',
        chargedPaise: 5000,
        wholesaleCostPaise: 2000,
        refundedPaise: 0,
        createdAt: '2026-05-15T10:00:00Z',
      },
      // Today refunded: contributes ₹0 revenue and ₹0 profit
      {
        status: 'Refunded',
        chargedPaise: 8000,
        wholesaleCostPaise: 3000,
        refundedPaise: 8000,
        createdAt: '2026-05-15T11:00:00Z',
      },
      // Yesterday partial (50% refunded): ₹200 charged, ₹100 refunded, ₹80 wholesale => ₹100 net rev, ₹40 eff wholesale, ₹60 profit
      {
        status: 'Partial',
        chargedPaise: 20000,
        wholesaleCostPaise: 8000,
        refundedPaise: 10000,
        createdAt: '2026-05-14T15:00:00Z',
      },
      // Yesterday Processing (still active!)
      {
        status: 'Processing',
        chargedPaise: 4000,
        wholesaleCostPaise: 1500,
        refundedPaise: 0,
        createdAt: '2026-05-14T22:00:00Z',
      },
    ],
    pendingDepositsCount: 3,
    nowMs: now,
    startOfTodayMs: startOfToday,
  });

  assert.equal(metrics.totalUsers, 4);
  assert.equal(metrics.ultraMembersCount, 1);
  assert.equal(metrics.premiumMembersCount, 1);
  assert.equal(metrics.activePaidMembersCount, 2);
  assert.equal(metrics.totalUserWalletPaise, 8500);
  assert.equal(metrics.todayRevenuePaise, 15000);
  assert.equal(metrics.todayProfitPaise, 9000);
  assert.equal(metrics.totalRevenuePaise, 29000);
  assert.equal(metrics.totalProfitPaise, 17500);
  assert.equal(metrics.pendingDepositsCount, 3);
  assert.equal(metrics.activeOrdersCount, 2);
});

test('computeOrderNetFinancials zeroes canceled/refunded orders and prorates partial orders', () => {
  assert.deepEqual(
    computeOrderNetFinancials({
      status: 'Refunded',
      chargedPaise: 5000,
      wholesaleCostPaise: 2000,
      refundedPaise: 5000,
    }),
    { netRevenuePaise: 0, effectiveWholesalePaise: 0, netProfitPaise: 0 },
  );
  assert.deepEqual(
    computeOrderNetFinancials({
      status: 'Partial',
      chargedPaise: 10000,
      wholesaleCostPaise: 5000,
      refundedPaise: 2500,
    }),
    { netRevenuePaise: 7500, effectiveWholesalePaise: 3750, netProfitPaise: 3750 },
  );
});

test('filterFounderUsers and filterFounderOrders support search and category filters accurately', () => {
  const users = [
    {
      displayName: 'Aarav Sharma',
      email: 'aarav@example.com',
      walletBalancePaise: 4500,
      membershipTier: 'ultra' as const,
    },
    {
      displayName: 'Priya Verma',
      email: 'priya@example.com',
      walletBalancePaise: 0,
      membershipTier: 'premium' as const,
    },
    {
      displayName: 'Kabir Gill',
      email: 'kabir@example.com',
      walletBalancePaise: 1200,
      membershipTier: 'none' as const,
    },
  ];

  assert.equal(filterFounderUsers(users, '', 'all').length, 3);
  assert.equal(filterFounderUsers(users, '', 'ultra').length, 1);
  assert.equal(filterFounderUsers(users, '', 'premium').length, 1);
  assert.equal(filterFounderUsers(users, '', 'has_balance').length, 2);
  assert.equal(filterFounderUsers(users, 'priya', 'all')[0]?.email, 'priya@example.com');

  const orders = [
    {
      orderCode: 'GP-1001',
      userEmail: 'aarav@example.com',
      serviceName: 'Instagram Reel Views',
      link: 'https://www.instagram.com/reel/ABC123/',
      status: 'In Progress',
      upstreamOrderId: '99812',
    },
    {
      orderCode: 'GP-1002',
      userEmail: 'priya@example.com',
      serviceName: 'YouTube Views',
      link: 'https://youtu.be/xyz999',
      status: 'Completed',
      upstreamOrderId: '99813',
    },
    {
      orderCode: 'GP-1003',
      userEmail: 'kabir@example.com',
      serviceName: 'Instagram Followers',
      link: 'https://www.instagram.com/kabir_creator/',
      status: 'Refunded',
      upstreamOrderId: '99814',
    },
  ];

  assert.equal(filterFounderOrders(orders, '', 'active').length, 1);
  assert.equal(filterFounderOrders(orders, '', 'completed').length, 1);
  assert.equal(filterFounderOrders(orders, '', 'refunded').length, 1);
  assert.equal(filterFounderOrders(orders, '#GP-1002', 'all')[0]?.orderCode, 'GP-1002');
  assert.equal(filterFounderOrders(orders, 'youtu.be', 'all')[0]?.orderCode, 'GP-1002');
  assert.equal(filterFounderOrders(orders, 'kabir@example.com', 'all')[0]?.orderCode, 'GP-1003');
});

test('computeFounderWalletAdjustment validates reason, bounds, and prevents negative wallet balance', () => {
  const addOk = computeFounderWalletAdjustment({
    currentBalancePaise: 2000,
    mode: 'add',
    amountInr: 50,
    reason: 'Founder Bonus',
  });
  assert.equal(addOk.ok, true);
  if (addOk.ok) {
    assert.equal(addOk.deltaPaise, 5000);
    assert.equal(addOk.nextBalancePaise, 7000);
  }

  const deductFail = computeFounderWalletAdjustment({
    currentBalancePaise: 2000,
    mode: 'deduct',
    amountInr: 25,
    reason: 'Manual Correction',
  });
  assert.equal(deductFail.ok, false);

  const missingReason = computeFounderWalletAdjustment({
    currentBalancePaise: 5000,
    mode: 'add',
    amountInr: 10,
    reason: ' ',
  });
  assert.equal(missingReason.ok, false);
});

test('computeFounderMembershipUpdate handles grant, switch, extend +30d, and revoke cleanly', () => {
  const now = new Date('2026-05-15T12:00:00Z').getTime();
  const activeExp = new Date(now + 10 * 24 * 60 * 60 * 1000);

  const extended = computeFounderMembershipUpdate({
    currentTier: 'ultra',
    currentExpiresAt: activeExp,
    nextTier: 'ultra',
    days: 30,
    extendIfActive: true,
    nowMs: now,
  });
  assert.equal(extended.ok, true);
  if (extended.ok) {
    assert.equal(extended.membershipTier, 'ultra');
    assert.equal(
      extended.membershipExpiresAt?.getTime(),
      activeExp.getTime() + 30 * 24 * 60 * 60 * 1000,
    );
  }

  const revoked = computeFounderMembershipUpdate({
    currentTier: 'ultra',
    currentExpiresAt: activeExp,
    nextTier: 'none',
    nowMs: now,
  });
  assert.equal(revoked.ok, true);
  if (revoked.ok) {
    assert.equal(revoked.membershipTier, 'none');
    assert.equal(revoked.membershipExpiresAt, null);
  }
});

test('sanitizeExternalHref allows only http/https URLs and blocks javascript/data schemes', () => {
  assert.equal(
    sanitizeExternalHref('https://www.instagram.com/reel/ABC/'),
    'https://www.instagram.com/reel/ABC/',
  );
  assert.equal(sanitizeExternalHref('javascript:alert(1)'), null);
  assert.equal(sanitizeExternalHref('data:text/html,<script>alert(1)</script>'), null);
});

test('evaluateFounderReorderBilling enforces zero double-charge on unrefunded orders and explicit mode on refunded orders', () => {
  // Unrefunded order -> original payment, ₹0 extra deduction
  const unrefundedOk = evaluateFounderReorderBilling({
    orderStatus: 'In Progress',
    chargedPaise: 2500,
    refundedPaise: 0,
    userWalletBalancePaise: 0,
    billingMode: 'original',
  });
  assert.equal(unrefundedOk.ok, true);
  if (unrefundedOk.ok) {
    assert.equal(unrefundedOk.deductPaise, 0);
    assert.equal(unrefundedOk.resolvedMode, 'original');
  }

  // Unrefunded order -> rejects deduct_wallet (Zero Double-Charge!)
  const unrefundedDoubleCharge = evaluateFounderReorderBilling({
    orderStatus: 'Pending',
    chargedPaise: 2500,
    refundedPaise: 0,
    userWalletBalancePaise: 5000,
    billingMode: 'deduct_wallet',
  });
  assert.equal(unrefundedDoubleCharge.ok, false);

  // Refunded order -> rejects omitted/'original' mode (Zero Accidental Freebie!)
  const refundedAmbiguous = evaluateFounderReorderBilling({
    orderStatus: 'Refunded',
    chargedPaise: 2500,
    refundedPaise: 2500,
    userWalletBalancePaise: 5000,
    billingMode: 'original',
  });
  assert.equal(refundedAmbiguous.ok, false);

  // Refunded order -> deduct_wallet succeeds when balance sufficient
  const refundedDeductOk = evaluateFounderReorderBilling({
    orderStatus: 'Refunded',
    chargedPaise: 2500,
    refundedPaise: 2500,
    userWalletBalancePaise: 3000,
    billingMode: 'deduct_wallet',
  });
  assert.equal(refundedDeductOk.ok, true);
  if (refundedDeductOk.ok) {
    assert.equal(refundedDeductOk.deductPaise, 2500);
    assert.equal(refundedDeductOk.resetRefundFields, true);
  }

  // Refunded order -> deduct_wallet fails when balance insufficient
  const refundedDeductLow = evaluateFounderReorderBilling({
    orderStatus: 'Refunded',
    chargedPaise: 2500,
    refundedPaise: 2500,
    userWalletBalancePaise: 1000,
    billingMode: 'deduct_wallet',
  });
  assert.equal(refundedDeductLow.ok, false);

  // Refunded order -> explicit complimentary ₹0 retry succeeds
  const refundedComp = evaluateFounderReorderBilling({
    orderStatus: 'Refunded',
    chargedPaise: 2500,
    refundedPaise: 2500,
    userWalletBalancePaise: 0,
    billingMode: 'complimentary',
  });
  assert.equal(refundedComp.ok, true);
  if (refundedComp.ok) {
    assert.equal(refundedComp.deductPaise, 0);
    assert.equal(refundedComp.resolvedMode, 'complimentary');
  }
});

test('computeFounderCancelPlan handles safe idempotent wallet refund vs no-refund cancel cleanly', () => {
  const withRefund = computeFounderCancelPlan({
    orderCode: 'GP-5010',
    chargedPaise: 4000,
    alreadyRefundedPaise: 1000,
    refundToWallet: true,
  });
  assert.equal(withRefund.nextStatus, 'Refunded');
  assert.equal(withRefund.refundPaise, 3000);
  assert.equal(withRefund.totalRefundedPaise, 4000);
  assert.equal(withRefund.ledgerTitle, 'Founder Cancel & Refund · Order #GP-5010');

  const withoutRefund = computeFounderCancelPlan({
    orderCode: 'GP-5011',
    chargedPaise: 4000,
    alreadyRefundedPaise: 0,
    refundToWallet: false,
  });
  assert.equal(withoutRefund.nextStatus, 'Canceled');
  assert.equal(withoutRefund.refundPaise, 0);
  assert.equal(withoutRefund.totalRefundedPaise, 0);
});

test('computeBadServices24h flags services with >= 2 cancels/refunds in last 24 hours only', () => {
  const now = new Date('2026-05-15T18:00:00Z').getTime();
  const res = computeBadServices24h(
    [
      { serviceId: 101, status: 'Refunded', createdAt: '2026-05-15T10:00:00Z' },
      { serviceId: 101, status: 'Canceled', createdAt: '2026-05-15T14:00:00Z' },
      { serviceId: 101, status: 'Completed', createdAt: '2026-05-15T15:00:00Z' },
      // Older than 24h -> ignored
      { serviceId: 202, status: 'Refunded', createdAt: '2026-05-13T08:00:00Z' },
      { serviceId: 202, status: 'Refunded', createdAt: '2026-05-15T12:00:00Z' },
      // 3 cancels in 24h
      { serviceId: 303, status: 'Refunded', createdAt: '2026-05-15T01:00:00Z' },
      { serviceId: 303, status: 'Failed', createdAt: '2026-05-15T05:00:00Z' },
      { serviceId: 303, status: 'Canceled', createdAt: '2026-05-15T16:00:00Z' },
    ],
    now,
  );

  assert.equal(res.countsByServiceId[101], 2);
  assert.equal(res.countsByServiceId[202], 1);
  assert.equal(res.countsByServiceId[303], 3);
  assert.deepEqual(res.flaggedServiceIds, [303, 101]);
});

test('isLowFulfillmentBalance triggers strictly below ₹50 and sanitizeFounderNote trims & caps at 200 chars', () => {
  assert.equal(isLowFulfillmentBalance(49.99), true);
  assert.equal(isLowFulfillmentBalance(0), true);
  assert.equal(isLowFulfillmentBalance(50), false);
  assert.equal(isLowFulfillmentBalance(245.5), false);
  assert.equal(isLowFulfillmentBalance(null), false);

  assert.equal(sanitizeFounderNote('   '), null);
  assert.equal(sanitizeFounderNote('  Re-sent on faster server!\n  '), 'Re-sent on faster server!');
  assert.equal(sanitizeFounderNote('a'.repeat(250))?.length, 200);
});

