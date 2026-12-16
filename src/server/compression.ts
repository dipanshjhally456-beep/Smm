import zlib from 'node:zlib';
import type { NextFunction, Request, Response } from 'express';

const COMPRESSIBLE_CONTENT_TYPE_RE =
  /^(?:application\/(?:json|javascript|ecmascript|xml|xhtml\+xml|manifest\+json|ld\+json)|text\/(?!event-stream\b)[a-z0-9.+-]+|image\/svg\+xml)(?:\s*;|$)/i;

const IMMUTABLE_ASSET_PATH_RE = /^\/assets\/[^/]+[-.][a-z0-9_-]{6,}\.(?:js|css|mjs|woff2?|svg|png|webp|jpg|jpeg)$/i;
const PUBLIC_IMAGE_PATH_RE = /^\/(?:logo\.png|founder\.png|favicon\.ico|icon-[^/]+\.png|[^/]+\.(?:png|webp|ico|svg))$/i;

export const MIN_COMPRESS_BYTES = 256;

export function pickResponseEncoding(acceptEncodingHeader?: string): 'gzip' | 'deflate' | null {
  if (!acceptEncodingHeader || typeof acceptEncodingHeader !== 'string') return null;
  const lower = acceptEncodingHeader.toLowerCase();
  if (/\bgzip\b/.test(lower) && !/\bgzip\s*;\s*q=0(?:\.0+)?\b/.test(lower)) {
    return 'gzip';
  }
  if (/\bdeflate\b/.test(lower) && !/\bdeflate\s*;\s*q=0(?:\.0+)?\b/.test(lower)) {
    return 'deflate';
  }
  return null;
}

export function isCompressibleContentType(contentType?: string | number | string[]): boolean {
  if (!contentType) return false;
  const raw = Array.isArray(contentType) ? contentType[0] : String(contentType);
  if (!raw) return false;
  if (/text\/event-stream/i.test(raw)) return false;
  return COMPRESSIBLE_CONTENT_TYPE_RE.test(raw.trim());
}

export function getStaticAssetCacheControl(pathname: string): string | null {
  if (!pathname || typeof pathname !== 'string') return null;
  const cleanPath = pathname.split('?')[0] ?? '';
  if (cleanPath === '/index.html') {
    return 'no-cache';
  }
  if (IMMUTABLE_ASSET_PATH_RE.test(cleanPath) || PUBLIC_IMAGE_PATH_RE.test(cleanPath)) {
    return 'public, max-age=31536000, immutable';
  }
  return null;
}

function appendVaryAcceptEncoding(res: Response): void {
  const existing = res.getHeader('Vary');
  if (!existing) {
    res.setHeader('Vary', 'Accept-Encoding');
    return;
  }
  const str = Array.isArray(existing) ? existing.join(', ') : String(existing);
  if (!/\baccept-encoding\b/i.test(str)) {
    res.setHeader('Vary', `${str}, Accept-Encoding`);
  }
}

function toBuffer(chunk: unknown, encoding?: BufferEncoding): Buffer {
  if (Buffer.isBuffer(chunk)) return chunk;
  if (chunk instanceof Uint8Array) return Buffer.from(chunk);
  if (typeof chunk === 'string') return Buffer.from(chunk, encoding || 'utf8');
  return Buffer.from(String(chunk), 'utf8');
}

/**
 * Sets long-lived browser Cache-Control headers on public images and hashed build assets.
 */
export function createPublicAssetCacheMiddleware() {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (req.method === 'GET' || req.method === 'HEAD') {
      const cacheControl = getStaticAssetCacheControl(req.path);
      if (cacheControl && !res.getHeader('Cache-Control')) {
        res.setHeader('Cache-Control', cacheControl);
      }
    }
    next();
  };
}

/**
 * Built-in Node zlib HTTP compression middleware (gzip / deflate) with zero external dependencies.
 * Safely skips SSE streams, HEAD/204/304 responses, already-encoded bodies, and binary assets.
 */
export function createHttpCompressionMiddleware() {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (req.method === 'HEAD' || req.path.startsWith('/api/assistant/stream')) {
      next();
      return;
    }

    const chosenEncoding = pickResponseEncoding(req.headers['accept-encoding']);
    if (!chosenEncoding) {
      next();
      return;
    }

    const origWrite = res.write.bind(res) as (...args: unknown[]) => boolean;
    const origEnd = res.end.bind(res) as (...args: unknown[]) => Response;

    let decided = false;
    let compressing = false;
    let stream: zlib.Gzip | zlib.Deflate | null = null;
    let waitingForSocketDrain = false;
    let needsUpstreamDrain = false;
    let emittingUpstreamDrain = false;

    const shouldCompressCurrentResponse = (singleChunkBytes?: number): boolean => {
      if (res.headersSent) return false;
      const status = res.statusCode;
      if (status < 200 || status === 204 || status === 304) return false;
      if (res.getHeader('Content-Encoding')) return false;
      const contentType = res.getHeader('Content-Type');
      if (!isCompressibleContentType(contentType)) return false;
      if (typeof singleChunkBytes === 'number' && singleChunkBytes < MIN_COMPRESS_BYTES) {
        return false;
      }
      return true;
    };

    const startStream = (): zlib.Gzip | zlib.Deflate => {
      res.removeHeader('Content-Length');
      res.setHeader('Content-Encoding', chosenEncoding);
      appendVaryAcceptEncoding(res);
      const z =
        chosenEncoding === 'gzip'
          ? zlib.createGzip({ level: 6 })
          : zlib.createDeflate({ level: 6 });

      const waitForDownstreamDrain = () => {
        if (waitingForSocketDrain) return;
        waitingForSocketDrain = true;
        z.pause();
        const resume = () => {
          waitingForSocketDrain = false;
          if (!z.destroyed) {
            z.resume();
          }
        };
        if (res.socket && typeof res.socket.once === 'function') {
          res.socket.once('drain', resume);
        } else {
          const onResDrain = () => {
            if (emittingUpstreamDrain) return;
            res.off('drain', onResDrain);
            resume();
          };
          res.on('drain', onResDrain);
        }
      };

      z.on('drain', () => {
        if (needsUpstreamDrain) {
          needsUpstreamDrain = false;
          emittingUpstreamDrain = true;
          try {
            res.emit('drain');
          } finally {
            emittingUpstreamDrain = false;
          }
        }
      });

      z.on('data', (chunk: Buffer) => {
        const ok = origWrite(chunk);
        if (!ok && !waitingForSocketDrain) {
          waitForDownstreamDrain();
        }
      });

      z.on('end', () => {
        origEnd();
      });

      z.on('error', () => {
        origEnd();
      });

      res.on('close', () => {
        if (!res.writableEnded && !z.destroyed) {
          z.destroy();
        }
      });

      return z;
    };

    (
      res as unknown as {
        write: (
          chunk: unknown,
          encodingOrCb?: BufferEncoding | (() => void),
          cb?: () => void,
        ) => boolean;
      }
    ).write = (
      chunk: unknown,
      encodingOrCb?: BufferEncoding | (() => void),
      cb?: () => void,
    ): boolean => {
      if (!decided) {
        decided = true;
        compressing = shouldCompressCurrentResponse();
        if (compressing) {
          stream = startStream();
        }
      }

      if (!compressing || !stream) {
        return origWrite(chunk, encodingOrCb, cb);
      }

      const enc = typeof encodingOrCb === 'string' ? encodingOrCb : undefined;
      const callback = typeof encodingOrCb === 'function' ? encodingOrCb : cb;
      const buf = toBuffer(chunk, enc);
      const ok = stream.write(buf, callback);
      if (!ok) {
        needsUpstreamDrain = true;
      }
      return ok;
    };

    (
      res as unknown as {
        end: (
          chunk?: unknown,
          encodingOrCb?: BufferEncoding | (() => void),
          cb?: () => void,
        ) => Response;
      }
    ).end = (
      chunk?: unknown,
      encodingOrCb?: BufferEncoding | (() => void),
      cb?: () => void,
    ): Response => {
      const hasChunk = chunk !== undefined && chunk !== null && typeof chunk !== 'function';
      const enc = typeof encodingOrCb === 'string' ? encodingOrCb : undefined;
      const callback =
        typeof chunk === 'function'
          ? (chunk as () => void)
          : typeof encodingOrCb === 'function'
            ? encodingOrCb
            : cb;

      // Fast path for single-shot JSON / HTML responses (res.json / res.send)
      if (!decided) {
        decided = true;
        if (!hasChunk) {
          return origEnd(chunk, encodingOrCb, cb);
        }
        const buf = toBuffer(chunk, enc);
        if (!shouldCompressCurrentResponse(buf.length)) {
          return origEnd(chunk, encodingOrCb, cb);
        }
        const compressor = chosenEncoding === 'gzip' ? zlib.gzip : zlib.deflate;
        compressor(buf, { level: 6 }, (err, compressed) => {
          if (err || !compressed) {
            origEnd(buf, callback);
            return;
          }
          res.removeHeader('Content-Length');
          res.setHeader('Content-Encoding', chosenEncoding);
          res.setHeader('Content-Length', String(compressed.length));
          appendVaryAcceptEncoding(res);
          origEnd(compressed, callback);
        });
        return res;
      }

      if (!compressing || !stream) {
        return origEnd(chunk, encodingOrCb, cb);
      }

      if (hasChunk) {
        stream.end(toBuffer(chunk, enc), callback);
      } else {
        stream.end(callback);
      }
      return res;
    };

    next();
  };
}
