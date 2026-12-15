import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifyFounderSessionToken } from '../server/pinAuth.ts';

/**
 * Authoritative server-side Founder allowlist.
 * Only verified Firebase Auth accounts matching one of these exact emails
 * may access any /api/admin/* endpoint—even with a valid Founder PIN.
 */
export const FOUNDER_EMAILS: readonly string[] = [
  'dipanshjhally@gmail.com',
  'dipanshjhally456@gmail.com',
];

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing authentication token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty authentication token' });
    return;
  }

  try {
    req.user = await adminAuth.verifyIdToken(token);
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired session' });
  }
};

export function isFounderUser(user?: DecodedIdToken): boolean {
  if (!user || typeof user.email !== 'string') return false;
  return (
    user.email_verified === true &&
    FOUNDER_EMAILS.includes(user.email.trim().toLowerCase())
  );
}

/**
 * First lock on EVERY /api/admin/* route (including /api/admin/unlock):
 * Immediately returns HTTP 403 Forbidden if decoded Firebase ID token email
 * is not verified or not in FOUNDER_EMAILS.
 */
export const requireFounderEmail = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void => {
  if (!isFounderUser(req.user)) {
    res.status(403).json({ error: 'Forbidden: Founder access required' });
    return;
  }
  next();
};

/**
 * Second lock on privileged /api/admin/* operations:
 * Enforces BOTH verified FOUNDER_EMAILS membership AND a valid server-signed Founder PIN session.
 */
export const requireFounderAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void => {
  if (!isFounderUser(req.user)) {
    res.status(403).json({ error: 'Forbidden: Founder access required' });
    return;
  }
  const sessionToken = String(req.headers['x-founder-session'] ?? '').trim();
  if (!sessionToken || !verifyFounderSessionToken(sessionToken, req.user!.uid)) {
    res.status(403).json({ error: 'Founder PIN verification required' });
    return;
  }
  next();
};
