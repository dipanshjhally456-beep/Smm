import test from 'node:test';
import assert from 'node:assert/strict';
import type { DecodedIdToken } from 'firebase-admin/auth';
import {
  FOUNDER_EMAILS,
  isFounderUser,
  requireFounderAdmin,
  requireFounderEmail,
  type AuthRequest,
} from './auth.ts';
import { createFounderSessionToken } from '../server/pinAuth.ts';

function makeDecodedToken(overrides: Partial<DecodedIdToken>): DecodedIdToken {
  return {
    aud: 'imagined-voltage-z6t0w',
    auth_time: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
    firebase: { identities: {}, sign_in_provider: 'google.com' },
    iat: Math.floor(Date.now() / 1000),
    iss: 'https://securetoken.google.com/imagined-voltage-z6t0w',
    sub: 'uid-test',
    uid: 'uid-test',
    email: 'random.user@gmail.com',
    email_verified: true,
    ...overrides,
  };
}

function makeMockRes() {
  let statusCode = 200;
  let body: unknown = null;
  const res = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(payload: unknown) {
      body = payload;
      return this;
    },
  };
  return {
    res: res as unknown as import('express').Response,
    getStatus: () => statusCode,
    getBody: () => body,
  };
}

test('FOUNDER_EMAILS contains strictly the two approved Founder emails', () => {
  assert.deepEqual([...FOUNDER_EMAILS], [
    'dipanshjhally@gmail.com',
    'dipanshjhally456@gmail.com',
  ]);
});

test('isFounderUser allows both verified Founder emails (case-insensitive) and rejects all others', () => {
  assert.equal(isFounderUser(makeDecodedToken({ email: 'dipanshjhally@gmail.com', email_verified: true })), true);
  assert.equal(isFounderUser(makeDecodedToken({ email: 'DIPANSHJHALLY456@GMAIL.COM', email_verified: true })), true);
  assert.equal(isFounderUser(makeDecodedToken({ email: 'dipanshjhally@gmail.com', email_verified: false })), false);
  assert.equal(isFounderUser(makeDecodedToken({ email: 'attacker@gmail.com', email_verified: true })), false);
  assert.equal(isFounderUser(undefined), false);
});

test('requireFounderEmail and requireFounderAdmin return HTTP 403 for non-founder even with valid PIN/session', () => {
  const attackerToken = makeDecodedToken({ uid: 'attacker-uid', email: 'attacker@gmail.com', email_verified: true });
  const forgedSession = createFounderSessionToken('attacker-uid');

  // 1) First lock blocks even when body has correct PIN
  const mock1 = makeMockRes();
  let calledNext1 = false;
  requireFounderEmail(
    { user: attackerToken, body: { pin: '2026' }, headers: {} } as unknown as AuthRequest,
    mock1.res,
    () => {
      calledNext1 = true;
    },
  );
  assert.equal(calledNext1, false);
  assert.equal(mock1.getStatus(), 403);

  // 2) Second lock blocks non-founder even if they somehow held a session token
  const mock2 = makeMockRes();
  let calledNext2 = false;
  requireFounderAdmin(
    {
      user: attackerToken,
      headers: { 'x-founder-session': forgedSession },
    } as unknown as AuthRequest,
    mock2.res,
    () => {
      calledNext2 = true;
    },
  );
  assert.equal(calledNext2, false);
  assert.equal(mock2.getStatus(), 403);
});

test('requireFounderAdmin allows verified Founder email ONLY when paired with valid PIN session', () => {
  const founderToken = makeDecodedToken({
    uid: 'founder-uid-1',
    email: 'dipanshjhally@gmail.com',
    email_verified: true,
  });

  // Missing PIN session -> 403
  const mockNoPin = makeMockRes();
  let calledNoPin = false;
  requireFounderAdmin(
    { user: founderToken, headers: {} } as unknown as AuthRequest,
    mockNoPin.res,
    () => {
      calledNoPin = true;
    },
  );
  assert.equal(calledNoPin, false);
  assert.equal(mockNoPin.getStatus(), 403);

  // Valid Founder email + valid PIN session -> passes
  const validSession = createFounderSessionToken('founder-uid-1');
  const mockOk = makeMockRes();
  let calledOk = false;
  requireFounderAdmin(
    {
      user: founderToken,
      headers: { 'x-founder-session': validSession },
    } as unknown as AuthRequest,
    mockOk.res,
    () => {
      calledOk = true;
    },
  );
  assert.equal(calledOk, true);
  assert.equal(mockOk.getStatus(), 200);
});
