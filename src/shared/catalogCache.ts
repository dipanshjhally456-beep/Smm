import type { ServiceCatalogItem } from '../lib/types';

export const CATALOG_CACHE_STORAGE_KEY = 'gp_catalog_swr_v2';
export const CATALOG_CACHE_VERSION = 2;
export const CATALOG_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours for instant SWR paint

export interface CatalogCacheEnvelope {
  v: number;
  savedAt: number;
  services: ServiceCatalogItem[];
}

interface MinimalStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

function isValidCachedService(item: unknown): item is ServiceCatalogItem {
  if (!item || typeof item !== 'object') return false;
  const s = item as Record<string, unknown>;
  return (
    typeof s.id === 'number' &&
    Number.isFinite(s.id) &&
    s.id > 0 &&
    typeof s.name === 'string' &&
    s.name.length > 0 &&
    typeof s.platform === 'string' &&
    s.platform.length > 0 &&
    typeof s.effectiveSellPer1kPaise === 'number' &&
    Number.isFinite(s.effectiveSellPer1kPaise) &&
    s.effectiveSellPer1kPaise > 0 &&
    typeof s.minQty === 'number' &&
    Number.isFinite(s.minQty) &&
    s.minQty > 0 &&
    typeof s.maxQty === 'number' &&
    Number.isFinite(s.maxQty) &&
    s.maxQty >= s.minQty
  );
}

export function serializeCatalogCachePayload(
  services: ServiceCatalogItem[],
  nowMs: number = Date.now(),
): string {
  const envelope: CatalogCacheEnvelope = {
    v: CATALOG_CACHE_VERSION,
    savedAt: nowMs,
    services,
  };
  return JSON.stringify(envelope);
}

export function parseCatalogCachePayload(
  raw: string | null,
  nowMs: number = Date.now(),
): ServiceCatalogItem[] | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as Partial<CatalogCacheEnvelope> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.v !== CATALOG_CACHE_VERSION) return null;
    if (typeof parsed.savedAt !== 'number' || !Number.isFinite(parsed.savedAt)) return null;
    if (nowMs - parsed.savedAt > CATALOG_CACHE_MAX_AGE_MS || parsed.savedAt > nowMs + 60_000) {
      return null;
    }
    if (!Array.isArray(parsed.services) || parsed.services.length === 0) return null;

    const valid = parsed.services.filter(isValidCachedService);
    return valid.length > 0 ? valid : null;
  } catch {
    return null;
  }
}

export function readCachedCatalog(
  storage?: MinimalStorage | null,
  nowMs: number = Date.now(),
): ServiceCatalogItem[] | null {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store) return null;
  try {
    return parseCatalogCachePayload(store.getItem(CATALOG_CACHE_STORAGE_KEY), nowMs);
  } catch {
    return null;
  }
}

export function writeCachedCatalog(
  services: ServiceCatalogItem[],
  storage?: MinimalStorage | null,
  nowMs: number = Date.now(),
): boolean {
  if (!Array.isArray(services) || services.length === 0) return false;
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store) return false;
  try {
    store.setItem(CATALOG_CACHE_STORAGE_KEY, serializeCatalogCachePayload(services, nowMs));
    return true;
  } catch {
    // Ignore quota exceeded or private browsing storage blocks
    return false;
  }
}
