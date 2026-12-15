import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_FOUNDER_PASSPHRASE,
  hashPin,
  isValidFounderPassphrase,
  verifyPin,
} from './pinAuth.ts';

test('default Founder passphrase is GOD D!PANSH and rejects legacy 2026', () => {
  const prevEnv = process.env['FOUNDER_PIN'];
  delete process.env['FOUNDER_PIN'];
  try {
    assert.equal(DEFAULT_FOUNDER_PASSPHRASE, 'GOD D!PANSH');
    assert.equal(verifyPin('GOD D!PANSH', null), true);
    assert.equal(verifyPin('2026', null), false);
    assert.equal(verifyPin('god d!pansh', null), false);
  } finally {
    if (prevEnv !== undefined) process.env['FOUNDER_PIN'] = prevEnv;
  }
});

test('hashPin and verifyPin accept 4-32 char passphrases with letters, spaces, numbers, and symbols', () => {
  const prevEnv = process.env['FOUNDER_PIN'];
  delete process.env['FOUNDER_PIN'];
  try {
    const custom = 'D!PANSH #2026 Admin!';
    const stored = hashPin(custom);
    assert.equal(verifyPin(custom, stored), true);
    assert.equal(verifyPin('GOD D!PANSH', stored), false);
    assert.equal(isValidFounderPassphrase('abc'), false);
    assert.equal(isValidFounderPassphrase('a'.repeat(33)), false);
    assert.equal(isValidFounderPassphrase('a'.repeat(32)), true);
  } finally {
    if (prevEnv !== undefined) process.env['FOUNDER_PIN'] = prevEnv;
  }
});

test('FOUNDER_PIN environment variable overrides default and stored hash', () => {
  const prevEnv = process.env['FOUNDER_PIN'];
  process.env['FOUNDER_PIN'] = 'ENV!SECRET 99';
  try {
    const stored = hashPin('Stored Pass 123');
    assert.equal(verifyPin('ENV!SECRET 99', stored), true);
    assert.equal(verifyPin('Stored Pass 123', stored), false);
    assert.equal(verifyPin('GOD D!PANSH', null), false);
  } finally {
    if (prevEnv !== undefined) {
      process.env['FOUNDER_PIN'] = prevEnv;
    } else {
      delete process.env['FOUNDER_PIN'];
    }
  }
});
