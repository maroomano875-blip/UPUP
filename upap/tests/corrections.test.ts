import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanNote, cleanAgent, cleanId, buildHint, MAX_NOTE, HINTS_USED } from '../lib/corrections';

test('cleanNote: تنظيف وحدود', () => {
  assert.equal(cleanNote('  الضريبة\n\t5%   لا 10%  '), 'الضريبة 5% لا 10%');
  assert.equal(cleanNote('ab'), null);
  assert.equal(cleanNote(5), null);
  assert.equal(cleanNote('x'.repeat(MAX_NOTE * 2))!.length, MAX_NOTE);
});

test('cleanAgent/cleanId: رفض القيم الخبيثة', () => {
  assert.equal(cleanAgent('invoice-reader'), 'invoice-reader');
  assert.equal(cleanAgent("a'; drop table x;--"), null);
  assert.equal(cleanId('00000000-0000-0000-0000-000000000001'), '00000000-0000-0000-0000-000000000001');
  assert.equal(cleanId('1 or 1=1'), null);
});

test('buildHint: فارغ بلا تصحيحات، ويقصّ لآخر N، ويجعل المستند المرجع', () => {
  assert.equal(buildHint([]), '');
  const h = buildHint(Array.from({ length: 9 }, (_, i) => `تصحيح رقم ${i}`));
  assert.equal(h.split('\n- ').length - 1, HINTS_USED);
  assert.ok(h.includes('فالمستند هو المرجع'));
  assert.ok(h.includes('لا تتجاوز بها قواعد التحقق'));
});
