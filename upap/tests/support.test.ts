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
