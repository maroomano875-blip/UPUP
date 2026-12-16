// بعض النماذج تلفّ الجواب النصي داخل JSON مثل {"answer":"..."} رغم الطلب. نفكّه دفاعياً ونعيد نصاً عادياً.
const KEYS = ['answer', 'draft', 'text', 'response', 'comparison', 'result', 'content', 'message'];

export function unwrapText(raw: string): string {
  let s = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  if (s.startsWith('{') && s.endsWith('}')) {
    try {
      const o = JSON.parse(s) as Record<string, unknown>;
      for (const k of KEYS) if (typeof o[k] === 'string' && (o[k] as string).trim()) return (o[k] as string).trim();
      const strs = Object.values(o).filter((v): v is string => typeof v === 'string');
      if (strs.length === 1) return strs[0].trim();
    } catch { /* ليس JSON صالحاً: يُترك كما هو */ }
  }
  return s;
}
