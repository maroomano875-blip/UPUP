// المراقبة الذاتية: تشغّل الفواتير الذهبية بالكود (بلا تكلفة)، وفحصاً اختيارياً لمزوّد الذكاء الاصطناعي بنداء واحد صغير.
import { verifyInvoice } from './verify';
import { GOLDEN } from '../tests/golden/invoices';

export type CheckResult = { kind: 'golden' | 'ai'; ok: boolean; passed: number; failed: number; note: string };

// كل حالة ذهبية يجب أن تعطي الأكواد المتوقعة تماماً (لا اتهام خاطئ ولا إغفال)
export function runGolden(): CheckResult {
  const bad: string[] = [];
  for (const g of GOLDEN) {
    const got = verifyInvoice(g.doc).map((i) => i.code).sort().join(',');
    if (got !== [...g.expect].sort().join(',')) bad.push(g.id);
  }
  return { kind: 'golden', ok: bad.length === 0, passed: GOLDEN.length - bad.length, failed: bad.length, note: bad.slice(0, 10).join(' ') };
}

// اختبار الكناري: هل يرد المزوّد ويعطي JSON صالحاً؟ نداء واحد قصير فقط
export async function runAiCanary(): Promise<CheckResult> {
  try {
    const { generateResponse, extractJSON } = await import('../core/engine/ai');
    const r = await generateResponse({ systemPrompt: 'Reply with JSON only.', userText: 'Return {"answer": 5} and nothing else.', maxTokens: 30, temperature: 0 });
    const j = extractJSON(r.text) as { answer?: unknown } | null;
    const ok = !!j && Number(j.answer) === 5;
    return { kind: 'ai', ok, passed: ok ? 1 : 0, failed: ok ? 0 : 1, note: `${r.provider}/${r.model} ${r.latency_ms}ms` };
  } catch (e) {
    return { kind: 'ai', ok: false, passed: 0, failed: 1, note: (e instanceof Error ? e.message : 'error').slice(0, 160) };
  }
}

type Db = { from: (t: string) => { insert: (r: unknown) => PromiseLike<{ error: unknown }> } };

// يشغّل الفحوصات ويسجّلها؛ لا يرمي خطأً أبداً (المراقبة يجب ألا تُسقط مهمة الصيانة)
export async function runAndRecord(db: Db, opts: { ai: boolean }): Promise<CheckResult[]> {
  const results: CheckResult[] = [runGolden()];
  if (opts.ai) results.push(await runAiCanary());
  for (const r of results) {
    try { await db.from('health_checks').insert(r); } catch { /* لا تُسقط المهمة */ }
  }
  return results;
}
