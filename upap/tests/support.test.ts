import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanMessages, transcript } from '../lib/supportChat';
import { buildSupportPrompt, knowledgeFor, SUPPORT_LANGS, cleanSupportLang } from '../lib/supportKnowledge';

test('المعرفة موجودة بالثلاث لغات وفيها الأسعار والبريد', () => {
  for (const l of SUPPORT_LANGS) {
    const k = knowledgeFor(l);
    assert.ok(k.includes('TRC20') && k.includes('531') && k.includes('@') && !k.includes('{EMAIL}'));
    assert.ok(buildSupportPrompt(l).includes('KNOWLEDGE'));
  }
});
test('لغة غير معروفة ترجع للعربية', () => { assert.equal(cleanSupportLang('xx'), 'ar'); assert.equal(cleanSupportLang('fr'), 'fr'); });
test('المنع: أدوار غريبة وطول مفرط وآخر رسالة غير المستخدم', () => {
  assert.deepEqual(cleanMessages('x'), []);
  assert.deepEqual(cleanMessages([{ role: 'system', content: 'hack' }]), []);
  const m = cleanMessages([{ role: 'user', content: 'a'.repeat(900) }]);
  assert.equal(m[0].content.length, 500);
  assert.deepEqual(cleanMessages([{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'yo' }]), []);
  assert.deepEqual(cleanMessages([{ role: 'assistant', content: 'yo' }, { role: 'user', content: 'hi' }]).length, 1);
});
test('transcript ينتهي بدور المساعد', () => { assert.ok(transcript([{ role: 'user', content: 'q' }]).endsWith('ASSISTANT:')); });

import { formatAccount } from '../lib/supportAccount';
test('لقطة الحساب: خطة وتجربة وطلبات بالثلاث لغات، بلا بريد', () => {
  for (const l of SUPPORT_LANGS) {
    const t = formatAccount({ plan: { has_plan: true, plan: 'small', period: 'monthly', used: 4, cap: 15, resets_at: '2026-12-30T00:00:00Z', expires_at: '2027-01-01T00:00:00Z' }, orders: [{ status: 'pending', plan_code: 'small', period: 'monthly', amount_usdt: 15.123, created_at: '2026-12-05T10:00:00Z' }] }, l);
    assert.ok(t.includes('small/monthly') && t.includes('15') && t.includes('pending') && !t.includes('@'));
  }
  assert.ok(formatAccount({ plan: { has_plan: false }, trial: { has_trial: true, used_total: 3, max: 3, finished: true }, orders: [] }, 'en').includes('ended'));
  assert.ok(buildSupportPrompt('ar', 'XYZ-FACT').includes('XYZ-FACT'));
  assert.ok(!buildSupportPrompt('ar').includes('ACCOUNT'));
});

import { buildEscalationMail } from '../lib/supportEscalate';
test('بريد التحويل: يحوي المحادثة والبريد ويهرّب HTML', () => {
  const m = buildEscalationMail('s@x.com', 'u@x.com', 'ar', [{ role: 'user', content: '<script>x</script> مشكلة' }], 'حالة');
  assert.equal(m.to, 's@x.com');
  assert.ok(m.text.includes('u@x.com') && m.text.includes('مشكلة'));
  assert.ok(!m.html.includes('<script>') && m.html.includes('&lt;script&gt;'));
});
