import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanKind, draftContext, draftSystem, DRAFT_KINDS, MAX_CTX } from '../lib/draft';

test('cleanKind: قيمة غير معروفة ترجع reply', () => {
  assert.equal(cleanKind('amend'), 'amend');
  assert.equal(cleanKind('<script>'), 'reply');
  assert.equal(cleanKind(undefined), 'reply');
});

test('draftContext يقصّ الطويل', () => {
  assert.equal(draftContext({ a: 'x'.repeat(MAX_CTX * 2) }).length, MAX_CTX);
});

test('كل نوع له برومبت يمنع الاختلاق ويحترم اللغة', () => {
  for (const k of DRAFT_KINDS) {
    const s = draftSystem(k, 'English');
    assert.ok(s.includes('لا تخترع'));
    assert.ok(s.includes('English'));
    assert.ok(!s.includes('undefined'));
  }
});
