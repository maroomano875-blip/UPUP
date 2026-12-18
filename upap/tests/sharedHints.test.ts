import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSharedHint, SHARED_USED } from '../lib/sharedHints';

test('تلميح مشترك فارغ عند عدم وجود ملاحظات', () => {
  assert.equal(buildSharedHint([]), '');
  assert.equal(buildSharedHint(['', 'ab']), '');
});
test('يقصّ العدد ويذكر أن المستند هو المرجع ويحافظ على القواعد', () => {
  const out = buildSharedHint(['ملاحظة رقم 1', 'ملاحظة رقم 2', 'ملاحظة رقم 3', 'ملاحظة رقم 4']);
  assert.equal(out.split('\n- ').length - 1, SHARED_USED);
  assert.match(out, /المستند هو المرجع/);
  assert.match(out, /لا تتجاوز/);
});
test('ينظّف محارف التحكم', () => {
  const out = buildSharedHint(['سطر\u0000أول\nثانٍ طويل']);
  assert.ok(!/\u0000/.test(out));
});
