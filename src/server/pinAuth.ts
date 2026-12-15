import crypto from 'node:crypto';

const SESSION_SECRET = crypto.randomBytes(32);
const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

export const DEFAULT_FOUNDER_PASSPHRASE = 'GOD D!PANSH';

export function isValidFounderPassphrase(value: string): boolean {
  const clean = value.trim();
  return clean.length >= 4 && clean.length <= 32;
}

export function hashPin(passphrase: string): string {
  const clean = passphrase.trim();
  if (!isValidFounderPassphrase(clean)) {
    throw new Error('Founder Admin Password must be 4 to 32 characters.');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(clean, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPin(passphrase: string, storedHash: string | null | undefined): boolean {
  const cleanPass = passphrase.trim();
  if (!isValidFounderPassphrase(cleanPass)) return false;

  // Configured env override takes precedence if set
  const envPass = process.env['FOUNDER_PIN']?.trim();
  if (envPass && isValidFounderPassphrase(envPass)) {
    const a = Buffer.from(cleanPass, 'utf8');
    const b = Buffer.from(envPass, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  if (storedHash && storedHash.includes(':')) {
    const [salt, expectedHex] = storedHash.split(':');
    if (!salt || !expectedHex) return false;
    const derived = crypto.scryptSync(cleanPass, salt, 32);
    const expected = Buffer.from(expectedHex, 'hex');
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  }

  // Default Founder passphrase before custom update in Settings or FOUNDER_PIN env override
  const a = Buffer.from(cleanPass, 'utf8');
  const b = Buffer.from(DEFAULT_FOUNDER_PASSPHRASE, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function createFounderSessionToken(uid: string): string {
  const exp = Date.now() + SESSION_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ uid, exp })).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyFounderSessionToken(token: string, expectedUid: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid?: string;
      exp?: number;
    };
    if (!decoded.uid || !decoded.exp) return false;
    if (decoded.uid !== expectedUid) return false;
    if (Date.now() > decoded.exp) return false;
    return true;
  } catch {
    return false;
  }
}
