import test from 'node:test';
import assert from 'node:assert/strict';
import { compareSystem, sideContext, MAX_SIDE_CHARS } from '../lib/compare';

test('sideContext: يقصّ الطويل ويتحمّل الفارغ', () => {
  assert.equal(sideContext({ a: 'x'.repeat(MAX_SIDE_CHARS * 2) }).length, MAX_SIDE_CHARS);
  assert.equal(sideContext(undefined), '{}');
});

test('برومبت المقارنة: لغة مطلوبة وقواعد عدم التخمين', () => {
  const s = compareSystem('Français');
  assert.ok(s.includes('Français'));
  assert.ok(s.includes('لا تخمّن'));
  assert.ok(!s.includes('${'));
});
