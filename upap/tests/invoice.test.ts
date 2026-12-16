import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyInvoice } from '../lib/verify';

test('فاتورة T4: أربعة أخطاء تُكتشف بالكود', () => {
  const r = verifyInvoice({
    line_items: [{ quantity: 4, unit_price: 18.5, total: 84 }, { quantity: 2, unit_price: 50, total: 100 }, { quantity: 1, unit_price: 50, total: 50 }],
    subtotal: 244, tax: 19.52, total: 270, invoice_date: '2026-03-10', due_date: '2026-03-01',
  });
  assert.equal(r.length, 4);
});

test('فاتورة سليمة لا تعطي ملاحظات', () => {
  const r = verifyInvoice({
    line_items: [{ quantity: 2, unit_price: 10, total: 20 }, { quantity: 1, unit_price: 5, total: 5 }],
    subtotal: 25, tax: 2.5, total: 27.5, invoice_date: '2026-03-01', due_date: '2026-03-30',
  });
  assert.deepEqual(r, []);
});

test('حقول ناقصة أو أصفار افتراضية لا تعطي ملاحظات', () => {
  assert.deepEqual(verifyInvoice({}), []);
  assert.deepEqual(verifyInvoice(null), []);
  assert.deepEqual(verifyInvoice({ subtotal: 0, tax: 0, total: 0, line_items: [] }), []);
});

// ── الخصم والشحن والرسوم: لا اتهام خاطئ، وعملات ودول مختلفة (SY/CN/US/SA) ──
const mk = (o: Record<string, unknown>) => ({ invoice_date: '2026-03-01', due_date: '2026-03-30', ...o });

test('خصم على الفاتورة: 1000 − 50 = 950 لا يُعدّ خطأً (دولار، سوريا)', () => {
  assert.deepEqual(verifyInvoice(mk({ currency: 'USD', line_items: [{ quantity: 1, unit_price: 1000, total: 1000 }], subtotal: 1000, discount: 50, tax: 0, total: 950 })), []);
});

test('المجموع الفرعي صافٍ أصلاً والخصم معروض للعلم فقط: لا خطأ (ليرة جديدة)', () => {
  assert.deepEqual(verifyInvoice(mk({ currency: 'SYP', subtotal: 95000, discount: 5000, tax: 0, total: 95000 })), []);
});

test('شحن وجمارك: فاتورة صينية بـ CNY', () => {
  assert.deepEqual(verifyInvoice(mk({ currency: 'CNY', subtotal: 2000, tax: 0, shipping: 150, other_charges: 50, total: 2200 })), []);
  const bad = verifyInvoice(mk({ currency: 'CNY', subtotal: 2000, tax: 0, shipping: 150, other_charges: 50, total: 2500 }));
  assert.equal(bad.length, 1);
  assert.equal(bad[0].code, 'total');
});

test('ضريبة مشمولة في المجموع الفرعي (السعودية): لا خطأ', () => {
  assert.deepEqual(verifyInvoice(mk({ currency: 'SAR', subtotal: 1150, tax: 150, total: 1150 })), []);
});

test('خطأ حقيقي يبقى مكتشفاً رغم وجود خصم', () => {
  const r = verifyInvoice(mk({ currency: 'USD', subtotal: 1000, discount: 50, tax: 100, total: 2000 }));
  assert.equal(r.length, 1);
  assert.equal((r[0] as { disc?: number }).disc, 50);
});

test('خصم على البند: صافٍ أو إجمالي كلاهما مقبول، والخطأ الحقيقي يُكتشف', () => {
  assert.deepEqual(verifyInvoice(mk({ line_items: [{ quantity: 2, unit_price: 100, discount: 20, total: 180 }] })), []);
  assert.deepEqual(verifyInvoice(mk({ line_items: [{ quantity: 2, unit_price: 100, discount: 20, total: 200 }] })), []);
  assert.equal(verifyInvoice(mk({ line_items: [{ quantity: 2, unit_price: 100, discount: 20, total: 150 }] })).length, 1);
});

test('الفاتورة السورية الأصلية (إجمالي 2,200,000 بدل 2,100,000) ما زالت تُكتشف', () => {
  const r = verifyInvoice(mk({ currency: 'SYP', subtotal: 2000000, tax: 100000, total: 2200000 }));
  assert.equal(r.length, 1);
});
