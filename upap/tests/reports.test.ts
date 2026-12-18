import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanKind, cleanReportNote, sanitizeSnapshot, isAdminEmail } from '../lib/reports';

test('نوع البلاغ: المسموح فقط', () => { assert.equal(cleanKind('false_alarm'), 'false_alarm'); assert.equal(cleanKind('x'), null); assert.equal(cleanKind(5), null); });
test('الملاحظة: تنظيف وطول', () => { assert.equal(cleanReportNote('  ab '), null); assert.equal(cleanReportNote('a'.repeat(500))!.length, 300); });
test('اللقطة: تُبقي المسموح فقط وتحذف أي نص حر', () => {
  const s = sanitizeSnapshot({ conf: 0.7, issues: 2, extractedText: 'secret', checks: [{ label: 'x'.repeat(100), stated: 50, sum: 27, bad: true, extra: 'z' }], dates: [{ label: 'p', bad: false, quote: 'private quote' }] }) as any;
  assert.equal(s.extractedText, undefined); assert.equal(s.checks[0].extra, undefined); assert.equal(s.checks[0].label.length, 60); assert.equal(s.dates[0].quote, undefined);
  assert.equal(s.checks[0].bad, true); assert.equal(s.conf, 0.7);
});
test('اللقطة: مدخل فاسد لا يرمي', () => { assert.deepEqual(Object.keys(sanitizeSnapshot('junk')).sort(), ['checks', 'conf', 'dates', 'issues']); });
test('المشرف: مطابقة البريد دون حساسية للحالة', () => { assert.equal(isAdminEmail('A@x.com', ' a@x.com ,b@y.com'), true); assert.equal(isAdminEmail('c@x.com', 'a@x.com'), false); assert.equal(isAdminEmail('', ''), false); assert.equal(isAdminEmail('a@x.com', undefined), false); });
