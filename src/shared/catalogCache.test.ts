import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CATALOG_CACHE_MAX_AGE_MS,
  CATALOG_CACHE_STORAGE_KEY,
  parseCatalogCachePayload,
  readCachedCatalog,
  serializeCatalogCachePayload,
  writeCachedCatalog,
} from './catalogCache';
import { CURATED_SERVICES } from './catalog';
import type { ServiceCatalogItem } from '../lib/types';

function makeSampleService(overrides: Partial<ServiceCatalogItem> = {}): ServiceCatalogItem {
  const base = CURATED_SERVICES[0];
  return {
    ...base,
    subCategory: base.subCategory ?? 'Views',
    linkType: 'ig_reel_or_post',
    effectiveSellPer1kPaise: 120,
    per100Paise: 12,
    customSellPer1kPaise: null,
    hidden: false,
    isCustom: false,
    ...overrides,
  };
}

test('serializeCatalogCachePayload & parseCatalogCachePayload round-trip valid catalog', () => {
  const now = 1_750_000_000_000;
  const services = [makeSampleService(), makeSampleService({ id: 8700, name: 'IG Likes' })];
  const raw = serializeCatalogCachePayload(services, now);
  const parsed = parseCatalogCachePayload(raw, now + 10_000);
  assert.ok(parsed);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].id, 4588);
  assert.equal(parsed[1].id, 8700);
});

test('parseCatalogCachePayload rejects expired, wrong-version, and corrupt payloads', () => {
  const now = 1_750_000_000_000;
  const raw = serializeCatalogCachePayload([makeSampleService()], now);

  assert.equal(parseCatalogCachePayload(raw, now + CATALOG_CACHE_MAX_AGE_MS + 1), null);
  assert.equal(parseCatalogCachePayload('not-json{', now), null);
  assert.equal(parseCatalogCachePayload(JSON.stringify({ v: 1, savedAt: now, services: [makeSampleService()] }), now), null);
  assert.equal(parseCatalogCachePayload(JSON.stringify({ v: 2, savedAt: now, services: [] }), now), null);
});

test('readCachedCatalog & writeCachedCatalog handle storage safely including quota failures', () => {
  const map = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };

  const now = 1_750_000_000_000;
  assert.equal(writeCachedCatalog([makeSampleService()], mockStorage, now), true);
  assert.ok(map.has(CATALOG_CACHE_STORAGE_KEY));

  const readBack = readCachedCatalog(mockStorage, now + 5000);
  assert.ok(readBack);
  assert.equal(readBack.length, 1);
  assert.equal(readBack[0].id, 4588);

  // Storage throwing quota error should return false gracefully
  const failingStorage = {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
  };
  assert.equal(writeCachedCatalog([makeSampleService()], failingStorage, now), false);
  assert.equal(readCachedCatalog(failingStorage, now), null);
});
