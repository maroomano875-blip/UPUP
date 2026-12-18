'use client';
// صندوق «مهنتي غير موجودة؟»: يرسل اسم المهنة المطلوبة (لا مستندات) ليعدّها المشرف ويقرر الأولويات.
import { useState } from 'react';
import { useI18n } from './I18nProvider';
import { getBrowserSupabase } from '../../lib/supabaseBrowser';

export default function RequestProfession() {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function send() {
    if (name.trim().length < 2 || busy) return;
    setBusy(true); setMsg(null);
    try {
      const sb = getBrowserSupabase(); const tk = sb ? (await sb.auth.getSession()).data.session?.access_token : undefined;
      if (!tk) { setMsg({ ok: false, text: t('prof.req.auth') }); return; }
      const r = await fetch('/api/profession-requests', { method: 'POST', headers: { Authorization: `Bearer ${tk}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ profession: name, note }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { setMsg({ ok: true, text: t('prof.req.ok') }); setName(''); setNote(''); }
      else setMsg({ ok: false, text: d.error === 'rate_limited' ? t('prof.req.limit') : d.error === 'auth_required' ? t('prof.req.auth') : t('prof.req.fail') });
    } catch { setMsg({ ok: false, text: t('prof.req.fail') }); }
    finally { setBusy(false); }
  }

  return (
    <div className="mt-4 rounded-xl border border-[rgba(255,255,255,0.1)] p-4">
      <div className="text-sm font-semibold">💡 {t('prof.req.title')}</div>
      <div className="mt-1 text-xs opacity-70">{t('prof.req.sub')}</div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} dir="auto" placeholder={t('prof.req.name')}
          className="min-w-0 rounded-lg border border-[rgba(255,255,255,0.2)] bg-transparent px-3 py-2 text-sm" />
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} dir="auto" placeholder={t('prof.req.note')}
          className="min-w-0 rounded-lg border border-[rgba(255,255,255,0.2)] bg-transparent px-3 py-2 text-sm" />
      </div>
      <button type="button" onClick={send} disabled={busy || name.trim().length < 2}
        className="mt-2 rounded-lg border border-[rgba(255,255,255,0.2)] px-3 py-2 text-sm disabled:opacity-50">{busy ? '…' : t('prof.req.send')}</button>
      {msg && <div className={`mt-2 text-xs ${msg.ok ? 'text-[#86efac]' : 'text-[#fca5a5]'}`}>{msg.ok ? '✓ ' : '⚠ '}{msg.text}</div>}
    </div>
  );
}
