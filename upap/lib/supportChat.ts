// منطق صرف لبوت الدعم: تنظيف الرسائل (قابل للاختبار بلا شبكة).
export type ChatMsg = { role: 'user' | 'assistant'; content: string };
const MAX_MSGS = 6;
const MAX_LEN = 500;

export function cleanMessages(raw: unknown): ChatMsg[] {
  if (!Array.isArray(raw)) return [];
  const out: ChatMsg[] = [];
  for (const m of raw.slice(-MAX_MSGS)) {
    const r = (m as { role?: unknown })?.role;
    const c = (m as { content?: unknown })?.content;
    if ((r !== 'user' && r !== 'assistant') || typeof c !== 'string') continue;
    const content = c.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, MAX_LEN);
    if (content) out.push({ role: r, content });
  }
  while (out.length && out[0].role !== 'user') out.shift();
  return out.length && out[out.length - 1].role === 'user' ? out : [];
}

export function transcript(msgs: ChatMsg[]): string {
  return msgs.map((m) => (m.role === 'user' ? 'USER: ' : 'ASSISTANT: ') + m.content).join('\n') + '\nASSISTANT:';
}
