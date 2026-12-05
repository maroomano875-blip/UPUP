'use client';
// نافذة بوت الدعم: تُفتح من القائمة الجانبية. إجابات من قاعدة معرفة ثابتة، والمحادثة تبقى في الذاكرة فقط.
import { useRef, useState } from 'react';
import { useI18n } from './I18nProvider';
import { getBrowserSupabase } from '../../lib/supabaseBrowser';
import type { ChatMsg } from '../../lib/supportChat';

export default function SupportChat({ onClose }: { onClose: () => void }) {
  const { t, lang } = useI18n();
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const send = async () => {
    const q = text.trim().slice(0, 500);
    if (!q || busy) return;
    const next: ChatMsg[] = [...msgs, { role: 'user', content: q }];
    setMsgs(next); setText(''); setBusy(true);
    let reply = t('support.error');
    try {
      const sb = getBrowserSupabase();
      const token = sb ? (await sb.auth.getSession()).data.session?.access_token : undefined;
      const r = await fetch('/api/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ messages: next, lang }),
      });
      const j = await r.json().catch(() => ({}));
      if (r.status === 429) reply = t(j.error === 'daily_limit' ? 'support.daily' : 'support.slow');
      else if (typeof j.answer === 'string') reply = j.answer;
    } catch { /* يبقى نص الخطأ العام */ }
    setMsgs([...next, { role: 'assistant', content: reply }]);
    setBusy(false);
    setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
  };

  // المرحلة 3: تحويل المحادثة إلى الدعم البشري بالبريد (للمسجَّلين)
  const human = async () => {
    if (busy || !msgs.length || sent) return;
    setBusy(true);
    let note = t('support.human_fail');
    try {
      const sb = getBrowserSupabase();
      const token = sb ? (await sb.auth.getSession()).data.session?.access_token : undefined;
      if (!token) note = t('support.human_login');
      else {
        const r = await fetch('/api/support/escalate', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ messages: msgs, lang }) });
        if (r.ok) { note = t('support.human_sent'); setSent(true); }
        else if (r.status === 429) note = t('support.human_limit');
      }
    } catch { /* يبقى نص الفشل */ }
    setMsgs((m) => [...m, { role: 'assistant', content: note }]);
    setBusy(false);
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={t('support.title')}>
      <button type="button" aria-label={t('menu.close')} onClick={onClose} className="absolute inset-0 bg-[rgba(2,6,23,0.75)]" />
      <div className="relative flex h-[80vh] w-full max-w-md flex-col rounded-t-2xl border border-[rgba(255,255,255,0.15)] bg-[#0f172a] text-[#e2e8f0] sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-[rgba(255,255,255,0.1)] px-4 py-3">
          <div className="font-bold">{t('support.title')}</div>
          <button type="button" onClick={onClose} aria-label={t('menu.close')} className="grid h-8 w-8 place-items-center rounded-full border border-[rgba(255,255,255,0.2)]">×</button>
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3 text-sm">
          <div className="rounded-xl bg-[rgba(255,255,255,0.06)] p-3" dir="auto">{t('support.hello')}</div>
          {msgs.map((m, i) => (
            <div key={i} dir="auto" className={'whitespace-pre-wrap rounded-xl p-3 ' + (m.role === 'user' ? 'ms-8 bg-[rgba(224,180,90,0.18)]' : 'me-8 bg-[rgba(255,255,255,0.06)]')}>{m.content}</div>
          ))}
          {busy && <div className="text-xs text-[#94a3b8]">{t('support.typing')}</div>}
          <div ref={endRef} />
        </div>
        {msgs.length > 0 && !sent && (
          <button type="button" onClick={human} disabled={busy} className="mx-3 mb-1 rounded-lg border border-[rgba(224,180,90,0.5)] py-1.5 text-xs font-semibold text-[#e0b45a] disabled:opacity-50">✉ {t('support.human')}</button>
        )}
        <form onSubmit={(e) => { e.preventDefault(); send(); }} className="flex gap-2 border-t border-[rgba(255,255,255,0.1)] p-3">
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} dir="auto" placeholder={t('support.placeholder')}
            className="min-w-0 flex-1 rounded-lg border border-[rgba(255,255,255,0.2)] bg-transparent px-3 py-2 text-sm outline-none" />
          <button type="submit" disabled={busy || !text.trim()} className="rounded-lg bg-[#e0b45a] px-4 text-sm font-bold text-[#0f172a] disabled:opacity-50">{t('support.send')}</button>
        </form>
      </div>
    </div>
  );
}
