import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanTurns, buildContext, followupSystem, MAX_CTX_CHARS } from '../lib/followup';

test('cleanTurns: يبقي آخر 4 ويرفض الأشكال الفاسدة', () => {
  const t = cleanTurns([1, { q: 'a', a: 'b' }, { q: 2, a: 'x' }, { q: 'c', a: 'd' }, { q: 'e', a: 'f' }, { q: 'g', a: 'h' }, { q: 'i', a: 'j' }]);
  assert.equal(t.length, 4);
  assert.equal(t[3].q, 'i');
  assert.deepEqual(cleanTurns('x'), []);
});

test('buildContext: يقصّ السياق الطويل', () => {
  assert.equal(buildContext({ a: 'x'.repeat(MAX_CTX_CHARS * 2) }).length, MAX_CTX_CHARS);
  assert.equal(buildContext(undefined), '{}');
});

test('البرومبت يلزم الإجابة من النتيجة فقط وباللغة المطلوبة', () => {
  const s = followupSystem('English');
  assert.ok(s.includes('غير موجود في نتيجة التحليل'));
  assert.ok(s.includes('English'));
});
