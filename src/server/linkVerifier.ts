import { classifyReachabilityResponse, type ReachabilityClassification } from '../shared/catalog';

const REACHABILITY_TIMEOUT_MS = 3000;
const MAX_REDIRECT_HOPS = 2;
const MAX_BODY_BYTES = 64 * 1024;

// Strict SSRF allowlist: only known public social domains may ever be probed
const ALLOWED_SOCIAL_DOMAIN_PATTERNS: RegExp[] = [
  /(^|\.)instagram\.com$/i,
  /(^|\.)instagr\.am$/i,
  /(^|\.)facebook\.com$/i,
  /(^|\.)fb\.com$/i,
  /(^|\.)fb\.watch$/i,
  /(^|\.)youtube\.com$/i,
  /(^|\.)youtu\.be$/i,
  /(^|\.)t\.me$/i,
  /(^|\.)telegram\.me$/i,
  /(^|\.)telegram\.org$/i,
  /(^|\.)whatsapp\.com$/i,
  /(^|\.)wa\.me$/i,
  /(^|\.)x\.com$/i,
  /(^|\.)twitter\.com$/i,
  /(^|\.)spotify\.com$/i,
  /(^|\.)snapchat\.com$/i,
  /(^|\.)threads\.net$/i,
  /(^|\.)threads\.com$/i,
  /(^|\.)linkedin\.com$/i,
  /(^|\.)lnkd\.in$/i,
  /(^|\.)tiktok\.com$/i,
  /(^|\.)discord\.gg$/i,
  /(^|\.)discord\.com$/i,
  /(^|\.)twitch\.tv$/i,
  /(^|\.)pinterest\.com$/i,
  /(^|\.)pin\.it$/i,
];

function isSafeAllowlistedSocialUrl(candidate: string): URL | null {
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  // Strictly HTTPS only; no userinfo credentials, no non-standard ports
  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  if (parsed.port && parsed.port !== '443') return null;

  const host = parsed.hostname.toLowerCase();
  // Reject IPv4/IPv6 literals or localhost
  if (!host || host === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':')) {
    return null;
  }

  const allowed = ALLOWED_SOCIAL_DOMAIN_PATTERNS.some((pattern) => pattern.test(host));
  return allowed ? parsed : null;
}

async function readBoundedText(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: false });
  let totalBytes = 0;
  let result = '';

  try {
    while (totalBytes < maxBytes) {
      const { value, done } = await reader.read();
      if (done || !value) break;
      totalBytes += value.byteLength;
      result += decoder.decode(value, { stream: true });
      if (totalBytes >= maxBytes) {
        await reader.cancel().catch(() => {});
        break;
      }
    }
    result += decoder.decode();
  } catch {
    // Graceful stop on stream abort/close
  }
  return result;
}

export async function verifyPublicSocialLinkReachability(
  normalizedUrl: string,
): Promise<ReachabilityClassification> {
  // Upgrade http:// to https:// before checking allowlist
  const upgraded = normalizedUrl.replace(/^http:\/\//i, 'https://');
  let currentUrl = isSafeAllowlistedSocialUrl(upgraded);
  if (!currentUrl) {
    return {
      ok: true,
      graceful: true,
      detail: 'Link format verified — ensure account is Public',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REACHABILITY_TIMEOUT_MS);

  try {
    for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
      const response = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const loc = response.headers.get('location');
        // Cancel body immediately on redirect
        if (response.body) {
          await response.body.cancel().catch(() => {});
        }
        if (!loc || hop === MAX_REDIRECT_HOPS) {
          return classifyReachabilityResponse({ httpStatus: response.status });
        }
        let resolvedNext: URL;
        try {
          resolvedNext = new URL(loc, currentUrl);
        } catch {
          return classifyReachabilityResponse({ httpStatus: response.status });
        }
        // If redirected to a login wall on the same social site (e.g. /accounts/login/), pass gracefully
        if (/\/(accounts\/login|login|signin)/i.test(resolvedNext.pathname)) {
          return {
            ok: true,
            graceful: true,
            detail: 'Link format verified — ensure account is Public',
          };
        }
        const safeNext = isSafeAllowlistedSocialUrl(resolvedNext.toString());
        if (!safeNext) {
          return {
            ok: true,
            graceful: true,
            detail: 'Link format verified — ensure account is Public',
          };
        }
        currentUrl = safeNext;
        continue;
      }

      if (response.status === 404 || response.status === 410) {
        if (response.body) {
          await response.body.cancel().catch(() => {});
        }
        return classifyReachabilityResponse({ httpStatus: response.status });
      }

      if (response.status >= 200 && response.status < 300) {
        const contentType = response.headers.get('content-type') || '';
        const snippet = /text\/html|application\/json|text\/plain/i.test(contentType)
          ? await readBoundedText(response, MAX_BODY_BYTES)
          : '';
        return classifyReachabilityResponse({
          httpStatus: response.status,
          bodySnippet: snippet,
        });
      }

      if (response.body) {
        await response.body.cancel().catch(() => {});
      }
      return classifyReachabilityResponse({ httpStatus: response.status });
    }

    return {
      ok: true,
      graceful: true,
      detail: 'Link format verified — ensure account is Public',
    };
  } catch (error) {
    const isTimeout = error instanceof Error && error.name === 'AbortError';
    return classifyReachabilityResponse({
      httpStatus: null,
      timedOut: isTimeout,
      networkError: !isTimeout,
    });
  } finally {
    clearTimeout(timer);
  }
}
