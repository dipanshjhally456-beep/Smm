import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');

test('firestore.rules enforces global default-deny, PII isolation, ₹29 floor, and 12-digit UTR', () => {
  assert.equal(fs.existsSync(rulesPath), true, 'firestore.rules must exist');
  const content = fs.readFileSync(rulesPath, 'utf8');

  assert.match(content, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
  assert.match(content, /function isValidUserProfile/);
  assert.match(content, /\^\[0-9\]\{12\}\$/);
  assert.match(content, /request\.resource\.data\.walletBalancePaise == 0/);
  assert.match(content, /affectedKeys\(\)\.hasOnly\(\['displayName', 'updatedAt'\]\)/);
  assert.match(content, /request\.auth\.token\.email_verified == true/);
  assert.match(content, /dipanshjhally@gmail\.com/);
  assert.match(content, /dipanshjhally456@gmail\.com/);
  assert.doesNotMatch(content, /allow list:\s*if request\.auth != null;/);
  assert.doesNotMatch(content, /allow read:\s*if request\.auth != null;/);
  assert.match(content, /request\.resource\.data\.createdAt == request\.time/);
  assert.match(content, /request\.resource\.data\.amountPaise >= 2900/);
});
