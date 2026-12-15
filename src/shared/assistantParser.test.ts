import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFounderPraiseReply,
  extractPrefillCards,
  isFounderQuestion,
  isPureFounderQuestion,
  stripPrefillTags,
} from './assistantParser.ts';

test('extractPrefillCards strips [PREFILL] directives and builds exact VIP-discounted cards', () => {
  const raw = [
    'For ₹50 on Instagram, grab 5,000 Reel Views (#4588) for just ₹43.65 with your Bronze 3% off!',
    '[PREFILL:4588:5000:Best value under ₹50]',
    '[PREFILL:6965:1000:Fast Indian Likes]',
  ].join('\n');

  const { cleanText, actionCards } = extractPrefillCards({
    rawText: raw,
    vipDiscountPct: 3,
    globalMarkupPct: 75,
  });

  assert.equal(cleanText.includes('[PREFILL'), false);
  assert.equal(actionCards.length, 2);
  assert.equal(actionCards[0].serviceId, 4588);
  assert.equal(actionCards[0].quantity, 5000);
  assert.equal(actionCards[0].estimatedPaise, 4365); // ₹45.00 - 3% = ₹43.65 (non-stacking best-rate rule)
  assert.equal(actionCards[0].reason, 'Best value under ₹50');
  assert.equal(actionCards[1].serviceId, 6965);
  assert.equal(actionCards[1].platform, 'Instagram');
});

test('extractPrefillCards uses live effectiveRatesByServiceId so Assistant matches Place Order 100%', () => {
  const raw = 'Try 1,000 YouTube Native Views!\n[PREFILL:7870:1000:Live catalog match]';
  const liveRates = new Map<number, number>([[7870, 14500]]); // ₹145/1K live rate
  const { actionCards } = extractPrefillCards({
    rawText: raw,
    vipDiscountPct: 0,
    globalMarkupPct: 75,
    effectiveRatesByServiceId: liveRates,
  });
  assert.equal(actionCards.length, 1);
  assert.equal(actionCards[0].estimatedPaise, 14500);
});

test('stripPrefillTags hides partial streaming [PREFILL fragments and strips raw markdown backticks cleanly', () => {
  const partial = 'Pay via UPI to `dipanshjhally@ptaxis` for instant top-up!\n[PREFILL:7870:10';
  assert.equal(stripPrefillTags(partial), 'Pay via UPI to dipanshjhally@ptaxis for instant top-up!');
});

test('isFounderQuestion detects all D!PANSH / Dipansh / owner / founder queries without false positives', () => {
  const positives = [
    'Who is Dipansh?',
    'Tell me about D!PANSH',
    'who made you?',
    'who coded this website',
    'who is the owner of GOD PANEL?',
    'Who is the founder?',
  ];
  for (const q of positives) {
    assert.equal(isFounderQuestion(q), true, `Expected founder match for: ${q}`);
    assert.equal(isPureFounderQuestion(q), true, `Expected pure founder match for: ${q}`);
  }

  // Mixed founder + order query should match isFounderQuestion but let Gemini handle both parts
  assert.equal(isFounderQuestion('Who is Dipansh and best Instagram views under ₹50?'), true);
  assert.equal(isPureFounderQuestion('Who is Dipansh and best Instagram views under ₹50?'), false);

  // Regular order/VIP queries must NOT match founder praise
  const negatives = [
    'Best Instagram boost under ₹50',
    'I have ₹100 for YouTube views & likes',
    'Check my VIP Club tier & savings',
    'How do I add UPI funds?',
  ];
  for (const q of negatives) {
    assert.equal(isFounderQuestion(q), false, `Did not expect founder match for: ${q}`);
  }
});

test('buildFounderPraiseReply celebrates D!PANSH warmly in 2-4 crisp white-label sentences', () => {
  const reply = buildFounderPraiseReply();
  assert.match(reply, /D!PANSH/);
  assert.match(reply, /Dipansh/);
  assert.match(reply, /luxury design/i);
  assert.match(reply, /full-stack engineering/i);
  assert.match(reply, /transparent/i);
  // Strictly white-label and zero secret leaks
  assert.equal(/dipanshjhally@gmail\.com/i.test(reply), false);
  assert.equal(/dipanshjhally456@gmail\.com/i.test(reply), false);
  assert.equal(/Ctrl\+Shift\+A|Founder Console|Gemini|Google/i.test(reply), false);
});

