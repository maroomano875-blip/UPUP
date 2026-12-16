// يشغّل الفواتير الذهبية: النتائج يجب أن تتطابق تماماً مع المتوقع (لا اتهام خاطئ ولا إغفال).
import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyInvoice } from '../lib/verify';
import { GOLDEN } from './golden/invoices';

for (const g of GOLDEN) {
  test(`ذهبية ${g.id} (${g.country}): ${g.note}`, () => {
    const got = verifyInvoice(g.doc).map((i) => i.code).sort();
    assert.deepEqual(got, [...g.expect].sort());
  });
}

test('الذهبية تغطي 9 دول على الأقل وحالات سليمة ومعيبة', () => {
  assert.ok(new Set(GOLDEN.map((g) => g.country)).size >= 9);
  assert.ok(GOLDEN.filter((g) => g.expect.length === 0).length >= 15);
  assert.ok(GOLDEN.filter((g) => g.expect.length > 0).length >= 8);
});
