import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ORDER_REJECTED_MESSAGE,
  FulfillmentRejectedError,
  buildAddOrderPayload,
  computeCatalogBackoffMs,
  getUpstreamDetail,
  getWholesaleActionTimeoutMs,
  mapUpstreamErrorToWhiteLabel,
  normalizeUpstreamStatus,
  parseAverageTimeMinutes,
  parseNullableCount,
  parsePositiveIntLimit,
  parseRefillResponse,
  parseUpstreamServiceLimits,
  sanitizeUpstreamDetail,
  shouldSkipBackgroundCatalogRefresh,
} from './smmProxy';

test('mapUpstreamErrorToWhiteLabel maps all upstream rejection categories cleanly and stays 100% white-label', () => {
  assert.equal(
    mapUpstreamErrorToWhiteLabel('You already have an active order with this link on supplier.example'),
    'An order is already active on this link — wait for it to finish or try another post.',
  );
  assert.equal(
    mapUpstreamErrorToWhiteLabel('Duplicate order detected'),
    'An order is already active on this link — wait for it to finish or try another post.',
  );
  assert.equal(
    mapUpstreamErrorToWhiteLabel('Incorrect link format: bad URL'),
    "This link format wasn't accepted — paste a direct public post or reel link (e.g. https://www.instagram.com/reel/...).",
  );
  assert.equal(
    mapUpstreamErrorToWhiteLabel('Invalid link provided'),
    "This link format wasn't accepted — paste a direct public post or reel link (e.g. https://www.instagram.com/reel/...).",
  );
  assert.equal(
    mapUpstreamErrorToWhiteLabel('Instagram account is private'),
    'This account looks private — switch it to Public and try again.',
  );
  assert.equal(
    mapUpstreamErrorToWhiteLabel('Not enough funds on balance at upstream-panel.com'),
    'Service is temporarily busy — your full wallet balance was automatically refunded.',
  );
  assert.equal(
    mapUpstreamErrorToWhiteLabel('Quantity less than minimal 100'),
    "Quantity is outside this service's current limits — try adjusting the quantity.",
  );
  assert.equal(
    mapUpstreamErrorToWhiteLabel('Max quantity exceeded for service'),
    "Quantity is outside this service's current limits — try adjusting the quantity.",
  );
  assert.equal(
    mapUpstreamErrorToWhiteLabel('Unexpected upstream panel timeout'),
    DEFAULT_ORDER_REJECTED_MESSAGE,
  );
  assert.equal(mapUpstreamErrorToWhiteLabel(''), DEFAULT_ORDER_REJECTED_MESSAGE);

  const err = new FulfillmentRejectedError(
    mapUpstreamErrorToWhiteLabel('Private profile on secretpanel.io'),
    'HTTP 200: Private profile on [upstream]',
  );
  assert.equal(err instanceof Error, true);
  assert.equal(err instanceof FulfillmentRejectedError, true);
  assert.equal(err.userMessage.includes('secretpanel'), false);
  assert.equal(getUpstreamDetail(err), 'HTTP 200: Private profile on [upstream]');
});

test('sanitizeUpstreamDetail strips upstream domains and URLs while preserving diagnostic message', () => {
  const sanitized = sanitizeUpstreamDetail(
    'Failed at https://api.secret-supplier.com/v2 (secret-supplier.com): Incorrect service ID 4588',
    'https://api.secret-supplier.com/v2',
  );
  assert.equal(sanitized.includes('secret-supplier'), false);
  assert.equal(sanitized.includes('https://'), false);
  assert.match(sanitized, /Incorrect service ID 4588/);
});

test('buildAddOrderPayload sends both link and url and includes drip-feed runs/interval only when enabled', () => {
  const basic = buildAddOrderPayload({
    serviceId: 4588,
    link: 'https://www.instagram.com/reel/Cx123/',
    quantity: 1000,
  });
  assert.deepEqual(basic, {
    service: 4588,
    link: 'https://www.instagram.com/reel/Cx123/',
    url: 'https://www.instagram.com/reel/Cx123/',
    quantity: 1000,
  });

  const drip = buildAddOrderPayload({
    serviceId: 4588,
    link: 'https://www.instagram.com/reel/Cx123/',
    quantity: 2000,
    dripFeed: true,
    runs: 4,
    intervalMinutes: 30,
  });
  assert.deepEqual(drip, {
    service: 4588,
    link: 'https://www.instagram.com/reel/Cx123/',
    url: 'https://www.instagram.com/reel/Cx123/',
    quantity: 2000,
    runs: 4,
    interval: 30,
  });
});

test('parseRefillResponse accepts both { refill } and { status: "Success", message } formats', () => {
  assert.deepEqual(parseRefillResponse({ refill: 99123 }), { refillId: '99123' });
  assert.deepEqual(parseRefillResponse({ status: 'Success', message: 'Refill started' }), {
    refillId: 'queued',
    message: 'Refill started',
  });
  assert.throws(
    () => parseRefillResponse({ status: 'Failed', message: 'Not eligible yet' }),
    FulfillmentRejectedError,
  );
});

test('normalizeUpstreamStatus preserves real Pending, In Progress, Partial, Completed, and Refunded statuses', () => {
  assert.equal(normalizeUpstreamStatus('Pending'), 'Pending');
  assert.equal(normalizeUpstreamStatus('Awaiting'), 'Pending');
  assert.equal(normalizeUpstreamStatus('In queue'), 'Pending');
  assert.equal(normalizeUpstreamStatus(''), 'Pending');
  assert.equal(normalizeUpstreamStatus('In progress'), 'In Progress');
  assert.equal(normalizeUpstreamStatus('Processing'), 'In Progress');
  assert.equal(normalizeUpstreamStatus('Partial'), 'Partial');
  assert.equal(normalizeUpstreamStatus('Completed'), 'Completed');
  assert.equal(normalizeUpstreamStatus('Canceled'), 'Refunded');
  assert.equal(normalizeUpstreamStatus('Cancelled'), 'Refunded');
  assert.equal(normalizeUpstreamStatus('Refunded'), 'Refunded');
  assert.equal(normalizeUpstreamStatus('Fail'), 'Refunded');
  assert.equal(normalizeUpstreamStatus('Failed'), 'Refunded');
  assert.equal(normalizeUpstreamStatus('Error'), 'Refunded');
});

test('parseNullableCount preserves null for missing or empty remains/start_count values', () => {
  assert.equal(parseNullableCount(null), null);
  assert.equal(parseNullableCount(undefined), null);
  assert.equal(parseNullableCount(''), null);
  assert.equal(parseNullableCount('   '), null);
  assert.equal(parseNullableCount('N/A'), null);
  assert.equal(parseNullableCount(-5), null);
  assert.equal(parseNullableCount(0), 0);
  assert.equal(parseNullableCount('0'), 0);
  assert.equal(parseNullableCount('1,250'), 1250);
  assert.equal(parseNullableCount(420.9), 420);
});

test('parseAverageTimeMinutes accurately parses upstream average_time formats into minutes', () => {
  assert.equal(parseAverageTimeMinutes('15 minutes'), 15);
  assert.equal(parseAverageTimeMinutes('1 hour 20 minutes'), 80);
  assert.equal(parseAverageTimeMinutes('1h 15m'), 75);
  assert.equal(parseAverageTimeMinutes('2 hours'), 120);
  assert.equal(parseAverageTimeMinutes('1 day 2 hours'), 1560);
  assert.equal(parseAverageTimeMinutes('Instant'), 5);
  assert.equal(parseAverageTimeMinutes('45'), 45);
  assert.equal(parseAverageTimeMinutes('Not enough data'), null);
  assert.equal(parseAverageTimeMinutes('N/A'), null);
  assert.equal(parseAverageTimeMinutes(''), null);
  assert.equal(parseAverageTimeMinutes(null), null);
});

test('parseUpstreamServiceLimits parses live supplier minQty and 5M+ maxQty cleanly', () => {
  assert.equal(parsePositiveIntLimit('5,000,000'), 5_000_000);
  assert.equal(parsePositiveIntLimit(100), 100);
  assert.equal(parsePositiveIntLimit('0'), null);
  assert.equal(parsePositiveIntLimit('-50'), null);
  assert.equal(parsePositiveIntLimit('invalid'), null);

  const limits = parseUpstreamServiceLimits([
    { service: '4588', min: '100', max: '5,000,000', rate: '0.05' },
    { service: 8627, min: 50, max: 10_000_000, rate: 1.2 },
    { service: 9999, min: 500, max: 100 }, // invalid max < min -> ignored
    { service: 0, min: 10, max: 1000 }, // invalid serviceId -> ignored
  ]);
  assert.deepEqual(limits.get(4588), { minQty: 100, maxQty: 5_000_000 });
  assert.deepEqual(limits.get(8627), { minQty: 50, maxQty: 10_000_000 });
  assert.equal(limits.has(9999), false);
  assert.equal(limits.has(0), false);
});

test('wholesale catalog timeouts, exponential failure backoff, and skip guards prevent timeout stampedes', () => {
  assert.equal(getWholesaleActionTimeoutMs('services'), 25_000);
  assert.equal(getWholesaleActionTimeoutMs('add'), 15_000);
  assert.equal(getWholesaleActionTimeoutMs('status'), 15_000);
  assert.equal(getWholesaleActionTimeoutMs('balance'), 15_000);

  assert.equal(computeCatalogBackoffMs(0), 0);
  assert.equal(computeCatalogBackoffMs(1), 60_000);
  assert.equal(computeCatalogBackoffMs(2), 120_000);
  assert.equal(computeCatalogBackoffMs(3), 300_000);
  assert.equal(computeCatalogBackoffMs(4), 600_000);
  assert.equal(computeCatalogBackoffMs(12), 600_000);

  const now = 1_000_000;
  // Fresh cache skips refresh
  assert.equal(
    shouldSkipBackgroundCatalogRefresh({
      nowMs: now,
      cacheFetchedAt: now - 5 * 60_000,
      cooldownUntilMs: 0,
    }),
    true,
  );
  // Cold cache inside failure cooldown skips refresh
  assert.equal(
    shouldSkipBackgroundCatalogRefresh({
      nowMs: now,
      cacheFetchedAt: null,
      cooldownUntilMs: now + 30_000,
    }),
    true,
  );
  // Cold cache after cooldown expires allows refresh
  assert.equal(
    shouldSkipBackgroundCatalogRefresh({
      nowMs: now,
      cacheFetchedAt: null,
      cooldownUntilMs: now - 1,
    }),
    false,
  );
  // Explicit forceRefresh always bypasses fresh TTL and cooldown
  assert.equal(
    shouldSkipBackgroundCatalogRefresh({
      nowMs: now,
      cacheFetchedAt: now - 1_000,
      cooldownUntilMs: now + 60_000,
      forceRefresh: true,
    }),
    false,
  );
});



