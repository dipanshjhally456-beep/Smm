const CACHE_TTL_MS = 45 * 60 * 1000; // 45 minutes
const COLD_CACHE_WAIT_BUDGET_MS = 3_500; // Don't block cold page loads for 15–25s while upstream catalog warms

export function getWholesaleActionTimeoutMs(
  action: 'services' | 'add' | 'status' | 'balance' | 'refill' | 'cancel',
): number {
  return action === 'services' ? 25_000 : 15_000;
}

export function computeCatalogBackoffMs(consecutiveFailures: number): number {
  const n = Math.max(0, Math.floor(consecutiveFailures));
  if (n <= 0) return 0;
  if (n === 1) return 60_000; // 1 min
  if (n === 2) return 2 * 60_000; // 2 min
  if (n === 3) return 5 * 60_000; // 5 min
  return 10 * 60_000; // 10 min cap
}

export function shouldSkipBackgroundCatalogRefresh(params: {
  nowMs: number;
  cacheFetchedAt: number | null;
  cacheTtlMs?: number;
  cooldownUntilMs: number;
  forceRefresh?: boolean;
}): boolean {
  if (params.forceRefresh) return false;
  const ttl = params.cacheTtlMs ?? CACHE_TTL_MS;
  if (params.cacheFetchedAt !== null && params.nowMs - params.cacheFetchedAt < ttl) {
    return true;
  }
  if (params.cooldownUntilMs > params.nowMs) {
    return true;
  }
  return false;
}

export interface LiveServiceLimits {
  minQty: number;
  maxQty: number;
}

export interface RawUpstreamService {
  serviceId: number;
  name: string;
  category: string;
  wholesalePer1kPaise: number;
  minQty: number;
  maxQty: number;
  refill: boolean;
}

interface CachedWholesaleMap {
  fetchedAt: number;
  ratesPer1kPaise: Map<number, number>;
  limitsByServiceId: Map<number, LiveServiceLimits>;
  averageTimeMinutes: Map<number, number>;
  rawServices: RawUpstreamService[];
}

const MAX_PG_INT_QTY = 2_147_483_647;

export function parsePositiveIntLimit(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  let num: number;
  if (typeof value === 'number') {
    num = value;
  } else {
    const cleaned = String(value).replace(/,/g, '').trim();
    if (!cleaned) return null;
    num = Number(cleaned);
  }
  if (!Number.isFinite(num)) return null;
  const floored = Math.floor(num);
  if (floored < 1) return null;
  return Math.min(MAX_PG_INT_QTY, floored);
}

export function parseUpstreamServiceLimits(raw: unknown): Map<number, LiveServiceLimits> {
  const limits = new Map<number, LiveServiceLimits>();
  if (!Array.isArray(raw)) return limits;
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const serviceId = Number(rec['service']);
    if (!Number.isInteger(serviceId) || serviceId <= 0) continue;
    const minQty = parsePositiveIntLimit(rec['min']);
    const maxQty = parsePositiveIntLimit(rec['max']);
    if (minQty !== null && maxQty !== null && maxQty >= minQty) {
      limits.set(serviceId, { minQty, maxQty });
    }
  }
  return limits;
}

let wholesaleCache: CachedWholesaleMap | null = null;
let inFlightCatalogRefresh: Promise<CachedWholesaleMap> | null = null;
let consecutiveCatalogFailures = 0;
let catalogCooldownUntilMs = 0;

export type NormalizedOrderStatus =
  | 'Pending'
  | 'In Progress'
  | 'Partial'
  | 'Completed'
  | 'Refunded';

export function normalizeUpstreamStatus(rawStatus: unknown): NormalizedOrderStatus {
  const text = String(rawStatus ?? '').trim().toLowerCase();
  if (!text) return 'Pending';
  if (/complete/.test(text)) return 'Completed';
  if (/partial/.test(text)) return 'Partial';
  if (/cancel|refund|fail|error/.test(text)) return 'Refunded';
  if (/pending|await|queue/.test(text)) return 'Pending';
  return 'In Progress';
}

export function parseNullableCount(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? Math.floor(value) : null;
  }
  const cleaned = String(value).replace(/,/g, '').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) && num >= 0 ? Math.floor(num) : null;
}

export function parseAverageTimeMinutes(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= 0) return null;
    return Math.min(7 * 24 * 60, Math.max(1, Math.round(raw)));
  }
  const text = String(raw).trim().toLowerCase();
  if (!text || /not enough|n\/a|unknown|none|^-+$/.test(text)) return null;
  if (/\binstant\b/.test(text)) return 5;

  let totalMinutes = 0;
  let matched = false;

  const dayMatches = text.matchAll(/(\d+(?:\.\d+)?)\s*(?:d|day|days)\b/g);
  for (const m of dayMatches) {
    totalMinutes += Number(m[1]) * 1440;
    matched = true;
  }
  const hourMatches = text.matchAll(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b/g);
  for (const m of hourMatches) {
    totalMinutes += Number(m[1]) * 60;
    matched = true;
  }
  const minMatches = text.matchAll(/(\d+(?:\.\d+)?)\s*(?:m|min|mins|minute|minutes)\b/g);
  for (const m of minMatches) {
    totalMinutes += Number(m[1]);
    matched = true;
  }
  const secMatches = text.matchAll(/(\d+(?:\.\d+)?)\s*(?:s|sec|secs|second|seconds)\b/g);
  for (const m of secMatches) {
    totalMinutes += Number(m[1]) / 60;
    matched = true;
  }

  if (!matched && /^\d+(?:\.\d+)?$/.test(text)) {
    totalMinutes = Number(text);
    matched = true;
  }

  if (!matched || !Number.isFinite(totalMinutes) || totalMinutes <= 0) return null;
  return Math.min(7 * 24 * 60, Math.max(1, Math.round(totalMinutes)));
}

export function isSmmConfigured(): boolean {
  return Boolean(process.env['SMM_API_URL']?.trim() && process.env['SMM_API_KEY']?.trim());
}

function getSmmConfig(): { url: string; key: string } | null {
  const url = process.env['SMM_API_URL']?.trim();
  const key = process.env['SMM_API_KEY']?.trim();
  if (!url || !key) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return null;
    return { url: parsed.toString(), key };
  } catch {
    return null;
  }
}

export const DEFAULT_ORDER_REJECTED_MESSAGE =
  'Order could not be accepted for that link — your full wallet balance was automatically refunded.';

export function mapUpstreamErrorToWhiteLabel(rawError: unknown): string {
  const text = String(rawError ?? '').trim().toLowerCase();
  if (!text) return DEFAULT_ORDER_REJECTED_MESSAGE;

  if (text.includes('active order') || text.includes('duplicate')) {
    return 'An order is already active on this link — wait for it to finish or try another post.';
  }
  if (text.includes('private')) {
    return 'This account looks private — switch it to Public and try again.';
  }
  if (text.includes('balance') || text.includes('funds')) {
    return 'Service is temporarily busy — your full wallet balance was automatically refunded.';
  }
  if (/\b(quantity|qty|min|minimal|minimum|max|maximal|maximum)\b/i.test(text)) {
    return "Quantity is outside this service's current limits — try adjusting the quantity.";
  }
  if (text.includes('link') || text.includes('url') || text.includes('invalid')) {
    return "This link format wasn't accepted — paste a direct public post or reel link (e.g. https://www.instagram.com/reel/...).";
  }
  return DEFAULT_ORDER_REJECTED_MESSAGE;
}

export function sanitizeUpstreamDetail(raw: string, configuredUrl?: string): string {
  let clean = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';

  if (configuredUrl) {
    try {
      const host = new URL(configuredUrl).hostname;
      if (host) {
        const escapedHost = host.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        clean = clean.replace(new RegExp(escapedHost, 'gi'), '[upstream]');
      }
    } catch {
      // ignore invalid URL
    }
  }

  // Strip full URLs and bare domain names so no supplier domain ever leaks
  clean = clean
    .replace(/https?:\/\/[^\s'"<>]+/gi, '[upstream]')
    .replace(/\bwww\.[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi, '[upstream]')
    .replace(
      /\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|in|co|xyz|pro|vip|me|app|dev|gg|site|online|shop|panel|smm)\b/gi,
      '[upstream]',
    );

  return clean.slice(0, 160).trim();
}

export class FulfillmentRejectedError extends Error {
  readonly userMessage: string;
  readonly upstreamDetail?: string;

  constructor(userMessage: string, upstreamDetail?: string) {
    super('FULFILLMENT_REJECTED');
    this.name = 'FulfillmentRejectedError';
    this.userMessage = userMessage;
    this.upstreamDetail = upstreamDetail;
  }
}

export function getUpstreamDetail(error: unknown): string | null {
  if (!error || typeof error !== 'object') return null;
  const detail = (error as { upstreamDetail?: unknown }).upstreamDetail;
  return typeof detail === 'string' && detail.trim() ? detail.trim() : null;
}

function createDetailError(code: string, upstreamDetail: string): Error {
  const err = new Error(code) as Error & { upstreamDetail?: string };
  err.upstreamDetail = upstreamDetail;
  return err;
}

async function postWholesaleAction(
  action: 'services' | 'add' | 'status' | 'balance' | 'refill' | 'cancel',
  extraParams: Record<string, string | number> = {},
  options: { quietOnNetworkError?: boolean } = {},
): Promise<unknown> {
  const cfg = getSmmConfig();
  if (!cfg) {
    throw new Error('FULFILLMENT_NOT_CONFIGURED');
  }

  const form = new URLSearchParams();
  form.set('key', cfg.key);
  form.set('action', action);
  for (const [k, v] of Object.entries(extraParams)) {
    form.set(k, String(v));
  }

  const timeoutMs = getWholesaleActionTimeoutMs(action);
  const timeoutSec = Math.round(timeoutMs / 1000);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(cfg.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: form.toString(),
      signal: controller.signal,
    });
    const rawText = await response.text();
    if (!response.ok) {
      const snippet = sanitizeUpstreamDetail(rawText.slice(0, 160), cfg.url);
      const detail = `HTTP ${response.status}${snippet ? `: ${snippet}` : ''}`;
      if (options.quietOnNetworkError) {
        console.warn(`[Fulfillment] ${action} HTTP ${response.status} (using cached catalog fallback)`);
      } else {
        console.error(`[Fulfillment] ${action} HTTP error:`, detail);
      }
      throw createDetailError('FULFILLMENT_UPSTREAM_HTTP_ERROR', detail);
    }

    let data: unknown;
    try {
      data = JSON.parse(rawText);
    } catch {
      const snippet = sanitizeUpstreamDetail(rawText.slice(0, 160), cfg.url);
      const detail = `HTTP ${response.status} non-JSON: ${snippet || 'empty response'}`;
      if (options.quietOnNetworkError) {
        console.warn(`[Fulfillment] ${action} non-JSON response (using cached catalog fallback)`);
      } else {
        console.error(`[Fulfillment] ${action} non-JSON response:`, detail);
      }
      throw new FulfillmentRejectedError(DEFAULT_ORDER_REJECTED_MESSAGE, detail);
    }

    if (data && typeof data === 'object' && 'error' in data && (data as { error?: unknown }).error) {
      const rawErrVal = (data as { error?: unknown }).error;
      const rawErrStr = typeof rawErrVal === 'string' ? rawErrVal : JSON.stringify(rawErrVal);
      const snippet = sanitizeUpstreamDetail(rawErrStr.slice(0, 160), cfg.url);
      const detail = `HTTP ${response.status}: ${snippet || 'rejected'}`;
      if (options.quietOnNetworkError) {
        console.warn(`[Fulfillment] ${action} rejected (using cached catalog fallback):`, detail);
      } else {
        console.error(`[Fulfillment] ${action} rejected:`, detail);
      }
      const mapped = mapUpstreamErrorToWhiteLabel(rawErrStr);
      throw new FulfillmentRejectedError(mapped, detail);
    }
    return data;
  } catch (error) {
    if (error instanceof FulfillmentRejectedError) {
      throw error;
    }
    if (
      error instanceof Error &&
      (error.message === 'FULFILLMENT_NOT_CONFIGURED' ||
        error.message === 'FULFILLMENT_REJECTED' ||
        error.message === 'FULFILLMENT_UPSTREAM_HTTP_ERROR')
    ) {
      throw error;
    }
    const netReason =
      error instanceof Error && error.name === 'AbortError'
        ? `Request timed out (${timeoutSec}s)`
        : sanitizeUpstreamDetail(error instanceof Error ? error.message : 'Network failure', cfg.url);
    const detail = `Network error: ${netReason || 'unreachable'}`;
    if (options.quietOnNetworkError) {
      console.warn(`[Fulfillment] ${action} background sync deferred (${detail})`);
    } else {
      console.error(`[Fulfillment] ${action} network failure:`, detail);
    }
    throw createDetailError('FULFILLMENT_NETWORK_ERROR', detail);
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchAndCacheWholesaleCatalog(
  options: { quietOnNetworkError?: boolean } = {},
): Promise<CachedWholesaleMap> {
  if (inFlightCatalogRefresh) {
    return inFlightCatalogRefresh;
  }

  const run = (async (): Promise<CachedWholesaleMap> => {
    const cfg = getSmmConfig();
    const raw = await postWholesaleAction('services', {}, options);
    if (!Array.isArray(raw)) {
      throw createDetailError(
        'FULFILLMENT_INVALID_JSON',
        'Live catalog response was not a valid list of services.',
      );
    }
    const rates = new Map<number, number>();
    const limits = new Map<number, LiveServiceLimits>();
    const avgTimes = new Map<number, number>();
    const rawServices: RawUpstreamService[] = [];
    const seenIds = new Set<number>();

    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const serviceId = Number(rec['service']);
      const rateInr = Number(rec['rate']);
      if (!Number.isInteger(serviceId) || serviceId <= 0) continue;

      const minQty = parsePositiveIntLimit(rec['min']);
      const maxQty = parsePositiveIntLimit(rec['max']);
      if (minQty !== null && maxQty !== null && maxQty >= minQty) {
        limits.set(serviceId, { minQty, maxQty });
      }

      const avgMins = parseAverageTimeMinutes(rec['average_time'] ?? rec['averageTime']);
      if (avgMins !== null) {
        avgTimes.set(serviceId, avgMins);
      }

      if (!Number.isFinite(rateInr) || rateInr <= 0) continue;
      const paise = Math.max(1, Math.round(rateInr * 100));
      rates.set(serviceId, paise);

      if (seenIds.has(serviceId)) continue;
      if (minQty === null || maxQty === null || maxQty < minQty) continue;

      const rawName = sanitizeUpstreamDetail(String(rec['name'] ?? ''), cfg?.url).slice(0, 140).trim();
      const rawCategory = sanitizeUpstreamDetail(String(rec['category'] ?? ''), cfg?.url).slice(0, 100).trim();
      const refillRaw = rec['refill'];
      const refill =
        refillRaw === true ||
        refillRaw === 1 ||
        String(refillRaw ?? '').toLowerCase() === 'true' ||
        /\brefill\b/i.test(rawName);

      if (rawName) {
        seenIds.add(serviceId);
        rawServices.push({
          serviceId,
          name: rawName,
          category: rawCategory || 'General',
          wholesalePer1kPaise: paise,
          minQty,
          maxQty,
          refill,
        });
      }
    }

    wholesaleCache = {
      fetchedAt: Date.now(),
      ratesPer1kPaise: rates,
      limitsByServiceId: limits,
      averageTimeMinutes: avgTimes,
      rawServices,
    };
    consecutiveCatalogFailures = 0;
    catalogCooldownUntilMs = 0;
    return wholesaleCache;
  })();

  inFlightCatalogRefresh = run;
  try {
    return await run;
  } catch (error) {
    consecutiveCatalogFailures += 1;
    const backoffMs = computeCatalogBackoffMs(consecutiveCatalogFailures);
    catalogCooldownUntilMs = Date.now() + backoffMs;
    throw error;
  } finally {
    if (inFlightCatalogRefresh === run) {
      inFlightCatalogRefresh = null;
    }
  }
}

const EMPTY_WHOLESALE_CACHE: CachedWholesaleMap = {
  fetchedAt: 0,
  ratesPer1kPaise: new Map(),
  limitsByServiceId: new Map(),
  averageTimeMinutes: new Map(),
  rawServices: [],
};

async function refreshWholesaleCache(forceRefresh = false): Promise<CachedWholesaleMap> {
  const nowMs = Date.now();
  if (
    shouldSkipBackgroundCatalogRefresh({
      nowMs,
      cacheFetchedAt: wholesaleCache ? wholesaleCache.fetchedAt : null,
      cooldownUntilMs: catalogCooldownUntilMs,
      forceRefresh,
    })
  ) {
    return wholesaleCache ?? EMPTY_WHOLESALE_CACHE;
  }

  if (!isSmmConfigured()) {
    return EMPTY_WHOLESALE_CACHE;
  }

  // Stale-while-revalidate: if we already have cached data and this isn't a forced refresh,
  // serve existing cache immediately and refresh asynchronously in the background.
  if (!forceRefresh && wholesaleCache) {
    void fetchAndCacheWholesaleCatalog({ quietOnNetworkError: true }).catch(() => {
      // Backoff & warning already handled inside fetchAndCacheWholesaleCatalog
    });
    return wholesaleCache;
  }

  // Cold cache: start single-flight refresh, but cap request wait so page loads stay fast.
  const refreshPromise = fetchAndCacheWholesaleCatalog({ quietOnNetworkError: true });
  // Attach catch handler so background rejections never become unhandled promise rejections.
  const safeRefreshPromise = refreshPromise.catch(() => wholesaleCache ?? EMPTY_WHOLESALE_CACHE);

  if (forceRefresh) {
    return safeRefreshPromise;
  }

  let budgetTimer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      safeRefreshPromise,
      new Promise<CachedWholesaleMap>((resolve) => {
        budgetTimer = setTimeout(() => {
          resolve(wholesaleCache ?? EMPTY_WHOLESALE_CACHE);
        }, COLD_CACHE_WAIT_BUDGET_MS);
      }),
    ]);
  } finally {
    if (budgetTimer !== null) {
      clearTimeout(budgetTimer);
    }
  }
}

export async function getCachedWholesaleRates(): Promise<Map<number, number>> {
  const cached = await refreshWholesaleCache();
  return cached.ratesPer1kPaise;
}

export async function getCachedWholesaleLimits(): Promise<Map<number, LiveServiceLimits>> {
  const cached = await refreshWholesaleCache();
  return cached.limitsByServiceId;
}

export async function getCachedWholesaleCatalogSnapshot(): Promise<{
  ratesPer1kPaise: Map<number, number>;
  limitsByServiceId: Map<number, LiveServiceLimits>;
  averageTimeMinutes: Map<number, number>;
}> {
  const cached = await refreshWholesaleCache();
  return {
    ratesPer1kPaise: cached.ratesPer1kPaise,
    limitsByServiceId: cached.limitsByServiceId,
    averageTimeMinutes: cached.averageTimeMinutes,
  };
}

export async function getCachedAverageTimes(): Promise<Map<number, number>> {
  const cached = await refreshWholesaleCache();
  return cached.averageTimeMinutes;
}

export function getCachedAverageTimeSnapshot(): Map<number, number> {
  return wholesaleCache?.averageTimeMinutes ?? new Map();
}

export async function fetchUpstreamServicesStrict(
  forceRefresh = false,
): Promise<{ configured: boolean; services: RawUpstreamService[]; error: string | null }> {
  if (!isSmmConfigured()) {
    return {
      configured: false,
      services: [],
      error: 'Configure SMM_API_URL and SMM_API_KEY in Secrets to import live services.',
    };
  }
  if (
    !forceRefresh &&
    wholesaleCache &&
    wholesaleCache.rawServices.length > 0 &&
    Date.now() - wholesaleCache.fetchedAt < CACHE_TTL_MS
  ) {
    return { configured: true, services: wholesaleCache.rawServices, error: null };
  }
  try {
    const fresh = await fetchAndCacheWholesaleCatalog({ quietOnNetworkError: true });
    return { configured: true, services: fresh.rawServices, error: null };
  } catch (error) {
    const detail = getUpstreamDetail(error);
    return {
      configured: true,
      services: [],
      error: detail
        ? `Live catalog sync failed (${detail}). Check your SMM_API_URL and SMM_API_KEY secrets and retry.`
        : 'Unable to fetch the live service catalog right now. Please try again shortly.',
    };
  }
}

export async function fetchUpstreamServicesList(
  forceRefresh = false,
): Promise<{ configured: boolean; services: RawUpstreamService[]; error?: string | null }> {
  return fetchUpstreamServicesStrict(forceRefresh);
}

export function buildAddOrderPayload(params: {
  serviceId: number;
  link: string;
  quantity: number;
  dripFeed?: boolean;
  runs?: number;
  intervalMinutes?: number;
}): Record<string, string | number> {
  const payload: Record<string, string | number> = {
    service: params.serviceId,
    link: params.link,
    url: params.link,
    quantity: params.quantity,
  };
  if (params.dripFeed && params.runs && params.runs >= 2) {
    payload['runs'] = params.runs;
    payload['interval'] = params.intervalMinutes ?? 60;
  }
  return payload;
}

export async function placeWholesaleOrder(params: {
  serviceId: number;
  link: string;
  quantity: number;
  dripFeed?: boolean;
  runs?: number;
  intervalMinutes?: number;
}): Promise<{ upstreamOrderId: string }> {
  const payload = buildAddOrderPayload(params);
  const result = (await postWholesaleAction('add', payload)) as Record<string, unknown>;
  const orderId = result?.['order'];
  if (!orderId) {
    const snippet = sanitizeUpstreamDetail(JSON.stringify(result ?? {}).slice(0, 140));
    const detail = `HTTP 200 missing order ID: ${snippet}`;
    console.error('[Fulfillment] add missing order ID:', detail);
    throw new FulfillmentRejectedError(DEFAULT_ORDER_REJECTED_MESSAGE, detail);
  }
  return { upstreamOrderId: String(orderId) };
}

export async function fetchWholesaleOrderStatus(upstreamOrderId: string): Promise<{
  status: NormalizedOrderStatus;
  remains: number | null;
  startCount: number | null;
}> {
  const result = (await postWholesaleAction('status', { order: upstreamOrderId })) as Record<
    string,
    unknown
  >;
  const status = normalizeUpstreamStatus(result?.['status']);
  const remains = parseNullableCount(result?.['remains']);
  const startCount = parseNullableCount(result?.['start_count'] ?? result?.['startCount']);
  return { status, remains, startCount };
}

export function parseRefillResponse(result: Record<string, unknown> | null | undefined): {
  refillId: string;
  message?: string;
} {
  const refillVal = result?.['refill'];
  if (refillVal !== undefined && refillVal !== null && String(refillVal).trim() !== '') {
    return { refillId: String(refillVal).trim() };
  }
  const statusVal = typeof result?.['status'] === 'string' ? result['status'].trim() : '';
  const msgVal = typeof result?.['message'] === 'string' ? sanitizeUpstreamDetail(result['message']) : '';
  if (/^success$/i.test(statusVal)) {
    return {
      refillId: 'queued',
      message: msgVal || undefined,
    };
  }
  if (/^(fail|failed|error|denied|rejected)$/i.test(statusVal)) {
    throw new FulfillmentRejectedError(
      'Refill could not be requested for this order right now.',
      `HTTP 200 refill ${statusVal}${msgVal ? `: ${msgVal}` : ''}`,
    );
  }
  return { refillId: 'queued', message: msgVal || undefined };
}

export async function requestWholesaleRefill(
  upstreamOrderId: string,
): Promise<{ refillId: string; message?: string }> {
  const result = (await postWholesaleAction('refill', { order: upstreamOrderId })) as Record<
    string,
    unknown
  >;
  return parseRefillResponse(result);
}

/**
 * Best-effort upstream order cancellation.
 * Many fulfillment servers reject cancel requests once delivery has started;
 * this helper never throws so Founder Cancel can always proceed cleanly.
 */
export async function cancelWholesaleOrder(
  upstreamOrderId: string,
): Promise<{ ok: boolean; attempted: boolean; detail: string }> {
  const cleanId = String(upstreamOrderId ?? '').trim();
  if (!cleanId || !isSmmConfigured()) {
    return {
      ok: false,
      attempted: false,
      detail: 'No live upstream order ID available to cancel.',
    };
  }
  try {
    const result = await postWholesaleAction('cancel', {
      order: cleanId,
      orders: cleanId,
    });
    const detailText =
      result && typeof result === 'object'
        ? sanitizeUpstreamDetail(JSON.stringify(result).slice(0, 120))
        : 'Cancel request submitted';
    return {
      ok: true,
      attempted: true,
      detail: detailText || 'Cancel request submitted to fulfillment server.',
    };
  } catch (error) {
    const detail =
      getUpstreamDetail(error) ??
      (error instanceof FulfillmentRejectedError ? error.userMessage : 'Upstream cancel not supported for this order');
    return {
      ok: false,
      attempted: true,
      detail: sanitizeUpstreamDetail(detail) || 'Upstream cancel not accepted; marked canceled locally.',
    };
  }
}

interface CachedBalanceSnapshot {
  fetchedAt: number;
  configured: boolean;
  balancePaise: number | null;
}

const BALANCE_CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes
let balanceCache: CachedBalanceSnapshot | null = null;

export async function fetchWholesaleBalance(): Promise<{
  configured: boolean;
  balanceInr: number | null;
  error: string | null;
}> {
  if (!isSmmConfigured()) {
    balanceCache = { fetchedAt: Date.now(), configured: false, balancePaise: null };
    return {
      configured: false,
      balanceInr: null,
      error: 'Set SMM_API_URL and SMM_API_KEY in AI Studio Secrets',
    };
  }
  try {
    const result = (await postWholesaleAction('balance', {}, { quietOnNetworkError: true })) as Record<
      string,
      unknown
    >;
    const bal = Number(result?.['balance']);
    if (!Number.isFinite(bal)) {
      return { configured: true, balanceInr: null, error: 'Unable to parse fulfillment balance' };
    }
    const roundedInr = Math.round(bal * 100) / 100;
    balanceCache = {
      fetchedAt: Date.now(),
      configured: true,
      balancePaise: Math.max(0, Math.round(roundedInr * 100)),
    };
    return { configured: true, balanceInr: roundedInr, error: null };
  } catch {
    return { configured: true, balanceInr: null, error: 'Fulfillment balance temporarily unreachable' };
  }
}

export async function getCachedWholesaleBalancePaise(): Promise<{
  configured: boolean;
  balancePaise: number | null;
}> {
  if (!isSmmConfigured()) {
    return { configured: false, balancePaise: null };
  }
  if (balanceCache && Date.now() - balanceCache.fetchedAt < BALANCE_CACHE_TTL_MS) {
    return { configured: balanceCache.configured, balancePaise: balanceCache.balancePaise };
  }
  const fresh = await fetchWholesaleBalance();
  return {
    configured: fresh.configured,
    balancePaise:
      fresh.balanceInr !== null ? Math.max(0, Math.round(fresh.balanceInr * 100)) : null,
  };
}
