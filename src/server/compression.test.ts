import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getStaticAssetCacheControl,
  isCompressibleContentType,
  pickResponseEncoding,
} from './compression';

test('pickResponseEncoding selects gzip over deflate and respects q=0', () => {
  assert.equal(pickResponseEncoding('gzip, deflate, br'), 'gzip');
  assert.equal(pickResponseEncoding('deflate'), 'deflate');
  assert.equal(pickResponseEncoding('gzip;q=0, deflate'), 'deflate');
  assert.equal(pickResponseEncoding('identity'), null);
  assert.equal(pickResponseEncoding(undefined), null);
});

test('isCompressibleContentType allows JSON/JS/CSS/HTML/SVG and skips SSE & binaries', () => {
  assert.equal(isCompressibleContentType('application/json; charset=utf-8'), true);
  assert.equal(isCompressibleContentType('text/html; charset=utf-8'), true);
  assert.equal(isCompressibleContentType('application/javascript'), true);
  assert.equal(isCompressibleContentType('text/css'), true);
  assert.equal(isCompressibleContentType('image/svg+xml'), true);

  assert.equal(isCompressibleContentType('text/event-stream'), false);
  assert.equal(isCompressibleContentType('text/event-stream; charset=utf-8'), false);
  assert.equal(isCompressibleContentType('image/png'), false);
  assert.equal(isCompressibleContentType('image/jpeg'), false);
  assert.equal(isCompressibleContentType('application/octet-stream'), false);
});

test('getStaticAssetCacheControl assigns long-lived caching for /logo.png and hashed assets only', () => {
  assert.equal(
    getStaticAssetCacheControl('/logo.png'),
    'public, max-age=604800, stale-while-revalidate=86400',
  );
  assert.equal(
    getStaticAssetCacheControl('/favicon.ico'),
    'public, max-age=604800, stale-while-revalidate=86400',
  );
  assert.equal(
    getStaticAssetCacheControl('/assets/vendor-react-AbC12345.js'),
    'public, max-age=31536000, immutable',
  );
  assert.equal(getStaticAssetCacheControl('/'), null);
  assert.equal(getStaticAssetCacheControl('/api/public/catalog'), null);
});
