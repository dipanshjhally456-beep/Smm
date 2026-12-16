import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { Readable, Writable } from 'node:stream';
import zlib from 'node:zlib';
import type { Request, Response } from 'express';
import {
  createHttpCompressionMiddleware,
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

test('getStaticAssetCacheControl assigns immutable caching for /logo.png, /favicon.ico, and hashed assets while keeping index.html no-cache', () => {
  assert.equal(
    getStaticAssetCacheControl('/logo.png'),
    'public, max-age=31536000, immutable',
  );
  assert.equal(
    getStaticAssetCacheControl('/favicon.ico'),
    'public, max-age=31536000, immutable',
  );
  assert.equal(
    getStaticAssetCacheControl('/assets/vendor-react-AbC12345.js'),
    'public, max-age=31536000, immutable',
  );
  assert.equal(getStaticAssetCacheControl('/index.html'), 'no-cache');
  assert.equal(getStaticAssetCacheControl('/'), null);
  assert.equal(getStaticAssetCacheControl('/api/public/catalog'), null);
});

function createMockCompressedResponse(options?: { simulateSlowSocket?: boolean }) {
  const headers = new Map<string, string | number | string[]>();
  const outputChunks: Buffer[] = [];
  const socket = new EventEmitter();

  let ended = false;
  let writeCount = 0;

  const mockRes = new Writable({
    write(chunk, _encoding, callback) {
      outputChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      callback();
    },
  }) as unknown as Response;

  Object.defineProperty(mockRes, 'statusCode', { value: 200, writable: true });
  Object.defineProperty(mockRes, 'headersSent', {
    get: () => ended,
  });
  Object.defineProperty(mockRes, 'socket', { value: socket });

  mockRes.setHeader = ((name: string, value: string | number | string[]) => {
    headers.set(name.toLowerCase(), value);
    return mockRes;
  }) as Response['setHeader'];
  mockRes.getHeader = ((name: string) =>
    headers.get(name.toLowerCase())) as Response['getHeader'];
  mockRes.removeHeader = ((name: string) => {
    headers.delete(name.toLowerCase());
  }) as Response['removeHeader'];

  const origEnd = mockRes.end.bind(mockRes);

  mockRes.write = ((chunk: unknown, encodingOrCb?: unknown, cb?: unknown) => {
    writeCount += 1;
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    outputChunks.push(buf);
    if (typeof encodingOrCb === 'function') encodingOrCb();
    else if (typeof cb === 'function') cb();
    if (options?.simulateSlowSocket && writeCount % 2 === 1) {
      setTimeout(() => socket.emit('drain'), 2);
      return false;
    }
    return true;
  }) as Response['write'];

  mockRes.end = ((chunk?: unknown, encodingOrCb?: unknown, cb?: unknown) => {
    if (chunk !== undefined && chunk !== null && typeof chunk !== 'function') {
      outputChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    }
    ended = true;
    if (typeof chunk === 'function') (chunk as () => void)();
    else if (typeof encodingOrCb === 'function') (encodingOrCb as () => void)();
    else if (typeof cb === 'function') (cb as () => void)();
    origEnd();
    return mockRes;
  }) as Response['end'];

  return { res: mockRes, outputChunks };
}

test('createHttpCompressionMiddleware streams 256 KB JS payload in 64 KB chunks without deadlocking', async () => {
  const middleware = createHttpCompressionMiddleware();
  const mockReq = {
    method: 'GET',
    path: '/assets/vendor-react-test1234.js',
    headers: { 'accept-encoding': 'gzip, deflate, br' },
  } as unknown as Request;
  const { res: mockRes, outputChunks } = createMockCompressedResponse();
  mockRes.setHeader('Content-Type', 'application/javascript');
  mockRes.setHeader('Content-Length', String(256 * 1024));

  await new Promise<void>((resolve) => middleware(mockReq, mockRes, () => resolve()));

  // Build deterministic 256 KB pseudo-JS payload (4 x 64 KB chunks)
  const totalBytes = 256 * 1024;
  const chunkBytes = 64 * 1024;
  const parts: Buffer[] = [];
  for (let i = 0; i < 4; i++) {
    const line = `/* chunk-${i} */ export const v${i} = "${String(i).repeat(24)}";\n`;
    const buf = Buffer.alloc(chunkBytes);
    let offset = 0;
    while (offset < chunkBytes) {
      const written = buf.write(line, offset, Math.min(line.length, chunkBytes - offset), 'utf8');
      offset += written;
    }
    parts.push(buf);
  }
  const fullInput = Buffer.concat(parts);
  assert.equal(fullInput.length, totalBytes);

  let idx = 0;
  const readable = new Readable({
    read() {
      if (idx < parts.length) {
        this.push(parts[idx++]);
      } else {
        this.push(null);
      }
    },
  });

  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error('Gzip stream deadlocked while piping 256 KB JS payload')),
      3_000,
    );
    mockRes.once('finish', () => {
      clearTimeout(timeout);
      resolve();
    });
    mockRes.once('error', (err) => {
      clearTimeout(timeout);
      reject(err);
    });
    readable.pipe(mockRes);
  });

  assert.equal(mockRes.getHeader('Content-Encoding'), 'gzip');
  assert.equal(mockRes.getHeader('Content-Length'), undefined);

  const compressedOutput = Buffer.concat(outputChunks);
  assert.ok(compressedOutput.length > 10, 'must emit full gzip stream, not just 10-byte header');
  const decompressed = zlib.gunzipSync(compressedOutput);
  assert.equal(decompressed.length, fullInput.length);
  assert.ok(decompressed.equals(fullInput), 'decompressed bytes must match exact 256 KB input');
});

test('createHttpCompressionMiddleware handles downstream socket backpressure cleanly on 256 KB piped stream', async () => {
  const middleware = createHttpCompressionMiddleware();
  const mockReq = {
    method: 'GET',
    path: '/assets/index-backpressure.js',
    headers: { 'accept-encoding': 'gzip' },
  } as unknown as Request;
  const { res: mockRes, outputChunks } = createMockCompressedResponse({
    simulateSlowSocket: true,
  });
  mockRes.setHeader('Content-Type', 'application/javascript');

  await new Promise<void>((resolve) => middleware(mockReq, mockRes, () => resolve()));

  const chunks = Array.from({ length: 4 }, (_, i) =>
    Buffer.from(`console.log(${i});`.repeat(4096)).subarray(0, 64 * 1024),
  );
  const fullInput = Buffer.concat(chunks);
  let idx = 0;
  const readable = new Readable({
    read() {
      if (idx < chunks.length) this.push(chunks[idx++]);
      else this.push(null);
    },
  });

  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error('Gzip stream deadlocked under downstream socket backpressure')),
      3_000,
    );
    mockRes.once('finish', () => {
      clearTimeout(timeout);
      resolve();
    });
    readable.pipe(mockRes);
  });

  assert.equal(mockRes.getHeader('Content-Encoding'), 'gzip');
  const decompressed = zlib.gunzipSync(Buffer.concat(outputChunks));
  assert.ok(decompressed.equals(fullInput));
});

