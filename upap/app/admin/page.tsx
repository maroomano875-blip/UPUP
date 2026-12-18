'use client';
// لوحة المشرف: ملخص بلاغات الأخطاء حسب الوكيل (للمشرف فقط عبر ADMIN_EMAILS؛ الخادم يتحقق).
import { useEffect, useState } from 'react';
import { getBrowserSupabase } from '../../lib/supabaseBrowser';

type Recent = { id: string; agent_slug: string; country: string | null; kind: string; note: string | null; created_at: string };
type Hint = { id: string; agent_slug: string; note: string; votes: number; status: string };
type Data = { total: number; byAgent: Record<string, Record<string, number>>; recent: Recent[] };

export default function Page() {
  const [d, setD] = useState<Data | null>(null);
  const [msg, setMsg] = useState('جارٍ التحميل…');
  const [wanted, setWanted] = useState<{ name: string; count: number; countries: Record<string, number> }[]>([]);
  const [hints, setHints] = useState<Hint[]>([]);
  async function review(id: string, status: 'approved' | 'rejected') {
    const sb = getBrowserSupabase(); const tk = sb ? (await sb.auth.getSession()).data.session?.access_token : undefined; if (!tk) return;
    const r = await fetch('/api/shared-hints', { method: 'PATCH', headers: { Authorization: `Bearer ${tk}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ id, status }) });
    if (r.ok) setHints((h) => status === 'rejected' ? h.filter((x) => x.id !== id) : h.map((x) => x.id === id ? { ...x, status } : x));
  }
  useEffect(() => {
    (async () => {
      try {
        const sb = getBrowserSupabase(); const tk = sb ? (await sb.auth.getSession()).data.session?.access_token : undefined;
        if (!tk) { setMsg('سجّل الدخول أولاً.'); return; }
        const r = await fetch('/api/reports', { headers: { Authorization: `Bearer ${tk}` } });
        const j = await r.json().catch(() => ({}));
        if (r.status === 403) { setMsg('هذه الصفحة للمشرف فقط.'); return; }
        if (!r.ok) { setMsg(j.error === 'not_ready' ? 'شغّل SQL الجدول (036) أولاً.' : 'تعذّر التحميل.'); return; }
        setD(j as Data);
        const wr = await fetch('/api/profession-requests', { headers: { Authorization: `Bearer ${tk}` } });
        if (wr.ok) setWanted(((await wr.json().catch(() => ({}))).top ?? []));
        const hr = await fetch('/api/shared-hints', { headers: { Authorization: `Bearer ${tk}` } });
        if (hr.ok) setHints(((await hr.json().catch(() => ({}))).items ?? []) as Hint[]);
      } catch { setMsg('تعذّر التحميل.'); }
    })();
  }, []);
  const kinds = ['wrong_number', 'missed_issue', 'false_alarm', 'other'];
  const kn: Record<string, string> = { wrong_number: 'رقم خاطئ', missed_issue: 'خطأ فاتَه', false_alarm: 'اتهام كاذب', other: 'آخر' };
  return (
    <main dir="rtl" style={{ maxWidth: 720, margin: '0 auto', padding: '24px 16px', color: '#e2e8f0', background: '#0b1020', minHeight: '100vh', fontFamily: 'system-ui, sans-serif' }}>
      <h1 style={{ fontSize: 22, marginBottom: 12 }}>بلاغات الأخطاء</h1>
      {!d ? <p>{msg}</p> : (
        <>
          <p style={{ marginBottom: 12 }}>المجموع: {d.total}</p>
          <div style={{ display: 'grid', gap: 8, marginBottom: 20 }}>
            {Object.entries(d.byAgent).sort((a, b) => Object.values(b[1]).reduce((x, y) => x + y, 0) - Object.values(a[1]).reduce((x, y) => x + y, 0)).map(([a, k]) => (
              <div key={a} style={{ padding: '10px 12px', border: '1px solid #1e293b', borderRadius: 10, background: '#0f172a' }}>
                <b dir="ltr">{a}</b>: {kinds.filter((x) => k[x]).map((x) => `${kn[x]} ${k[x]}`).join(' · ')}
              </div>
            ))}
          </div>
          <h2 style={{ fontSize: 16, marginBottom: 8 }}>آخر البلاغات</h2>
          <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 8 }}>
            {d.recent.map((r) => (
              <li key={r.id} style={{ padding: '10px 12px', border: '1px solid #1e293b', borderRadius: 10 }}>
                <span dir="ltr">{r.agent_slug}</span> · {r.country ?? '—'} · {kn[r.kind] ?? r.kind}{r.note ? <div dir="auto" style={{ opacity: 0.8, marginTop: 4 }}>{r.note}</div> : null}
              </li>
            ))}
          </ul>
          <h2 style={{ fontSize: 16, margin: '20px 0 8px' }}>مهن يطلبها المستخدمون</h2>
          {wanted.length === 0 ? <p style={{ opacity: 0.7 }}>لا طلبات بعد.</p> : (
            <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 8 }}>
              {wanted.map((w) => (
                <li key={w.name} style={{ padding: '10px 12px', border: '1px solid #1e293b', borderRadius: 10 }}>
                  <b dir="auto">{w.name}</b> · {w.count} طلب{Object.keys(w.countries).length ? <span dir="ltr" style={{ opacity: 0.7 }}> · {Object.entries(w.countries).map(([c, n]) => `${c}:${n}`).join(' ')}</span> : null}
                </li>
              ))}
            </ul>
          )}
          <h2 style={{ fontSize: 16, margin: '20px 0 8px' }}>تلميحات مشتركة تنتظر المراجعة</h2>
          {hints.length === 0 ? <p style={{ opacity: 0.7 }}>لا شيء حالياً.</p> : (
            <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 8 }}>
              {hints.map((h) => (
                <li key={h.id} style={{ padding: '10px 12px', border: '1px solid #1e293b', borderRadius: 10 }}>
                  <span dir="ltr">{h.agent_slug}</span> · أصوات {h.votes} · {h.status === 'approved' ? 'معتمد ✓' : 'معلّق'}
                  <div dir="auto" style={{ marginTop: 4 }}>{h.note}</div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                    {h.status !== 'approved' && <button type="button" onClick={() => review(h.id, 'approved')} style={{ padding: '6px 12px', border: '1px solid #334155', borderRadius: 8, color: '#86efac' }}>اعتماد</button>}
                    <button type="button" onClick={() => review(h.id, 'rejected')} style={{ padding: '6px 12px', border: '1px solid #334155', borderRadius: 8, color: '#fca5a5' }}>{h.status === 'approved' ? 'إلغاء الاعتماد' : 'رفض'}</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </main>
  );
}
