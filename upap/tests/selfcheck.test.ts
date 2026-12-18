import test from 'node:test';
import assert from 'node:assert/strict';
import { runGolden, runAndRecord } from '../lib/selfcheck';

test('الفحص الذهبي ينجح على الكود الحالي', () => {
  const r = runGolden();
  assert.equal(r.ok, true); assert.equal(r.failed, 0); assert.ok(r.passed >= 30);
});
test('runAndRecord يسجّل نتيجة ولا يرمي عند فشل القاعدة', async () => {
  const rows: unknown[] = [];
  const okDb = { from: () => ({ insert: async (r: unknown) => { rows.push(r); return { error: null }; } }) };
  const res = await runAndRecord(okDb, { ai: false });
  assert.equal(res.length, 1); assert.equal(rows.length, 1);
  const badDb = { from: () => ({ insert: async () => { throw new Error('db down'); } }) };
  await assert.doesNotReject(() => runAndRecord(badDb, { ai: false }));
});
