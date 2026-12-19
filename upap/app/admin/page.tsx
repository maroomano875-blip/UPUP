'use client';
// لوحة المشرف: تبويبات في صفحة واحدة. لإضافة قسم جديد: أضف عنصراً إلى TABS ومكوّناً له (والخادم يتحقق من المشرف في كل طلب).
import { useCallback, useEffect, useState } from 'react';
import { getBrowserSupabase } from '../../lib/supabaseBrowser';
import Learning from './Learning';

type Row = Record<string, unknown>;
const card = { padding: '10px 12px', border: '1px solid #1e293b', borderRadius: 10, background: '#0f172a' } as const;
const fmt = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v) ? v.slice(0, 16).replace('T', ' ') : v == null || v === '' ? '—' : String(v));

async function api(tab: string, extra = ''): Promise<{ ok: boolean; status: number; data: Row }> {
  const sb = getBrowserSupabase(); const tk = sb ? (await sb.auth.getSession()).data.session?.access_token : undefined;
  if (!tk) return { ok: false, status: 401, data: {} };
  const r = await fetch(`/api/admin?tab=${tab}${extra}`, { headers: { Authorization: `Bearer ${tk}` } });
  return { ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) };
}

function useTab(tab: string, extra = '') {
  const [d, setD] = useState<Row | null>(null); const [msg, setMsg] = useState('جارٍ التحميل…');
  const load = useCallback(async () => {
    setMsg('جارٍ التحميل…');
    try {
      const r = await api(tab, extra);
      if (r.status === 401) setMsg('سجّل الدخول أولاً.'); else if (r.status === 403) setMsg('هذه الصفحة للمشرف فقط.');
      else if (!r.ok) setMsg('تعذّر التحميل.'); else setD(r.data);
    } catch { setMsg('تعذّر التحميل.'); }
  }, [tab, extra]);
  useEffect(() => { load(); }, [load]);
  return { d, msg, load };
}

const Stat = ({ k, v, warn }: { k: string; v: unknown; warn?: boolean }) => (
  <div style={{ ...card, borderColor: warn ? '#b45309' : '#1e293b' }}><div style={{ fontSize: 12, opacity: 0.7 }}>{k}</div><div style={{ fontSize: 22, fontWeight: 700 }}>{v == null ? '—' : String(v)}</div></div>
);

function Overview() {
  const { d, msg } = useTab('overview');
  if (!d) return <p>{msg}</p>;
  const h = (d.health as Row[]) ?? [];
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,1fr)', gap: 8 }}>
        <Stat k="المستخدمون" v={d.users} /><Stat k="جدد (7 أيام)" v={d.newUsers7} />
        <Stat k="تحاليل (24 ساعة)" v={d.analyses24h} /><Stat k="تحاليل (7 أيام)" v={d.analyses7d} />
        <Stat k="اشتراكات فعّالة" v={d.activeSubs} /><Stat k="تجارب فعّالة" v={d.activeTrials} />
        <Stat k="طلبات دفع معلّقة" v={d.pendingOrders} warn={Number(d.pendingOrders) > 0} /><Stat k="إيراد 30 يوماً (USDT)" v={d.revenue30} />
        <Stat k="بلاغات جديدة" v={d.newReports} warn={Number(d.newReports) > 0} /><Stat k="تلميحات تنتظر" v={d.pendingHints} warn={Number(d.pendingHints) > 0} />
        <Stat k="طلبات مهن" v={d.professionRequests} />
      </div>
      {d.usersCapped ? <p style={{ fontSize: 12, opacity: 0.7, marginTop: 8 }}>تنبيه: العدد مقصوص عند 1000.</p> : null}
      <h2 style={{ fontSize: 16, margin: '20px 0 8px' }}>الفحص الذاتي</h2>
      {h.length === 0 ? <p style={{ opacity: 0.7 }}>لا فحوصات بعد. افتح /api/keepalive مرة.</p> : (
        <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 6 }}>
          {h.map((x, i) => <li key={i} style={card}>{x.ok ? '✅' : '❌'} {String(x.kind)} · {fmt(x.at)} · نجح {String(x.passed)} / فشل {String(x.failed)}{x.note ? ` · ${String(x.note)}` : ''}</li>)}
        </ul>
      )}
    </>
  );
}

function Users() {
  const { d, msg } = useTab('users');
  const [q, setQ] = useState('');
  if (!d) return <p>{msg}</p>;
  const rows = ((d.rows as Row[]) ?? []).filter((r) => !q || String(r.email).toLowerCase().includes(q.toLowerCase()));
  const order = (o: Row) => `${String(o.plan_code)} / ${String(o.period)} · ${String(o.amount_usdt)} USDT`;
  return (
    <>
      <p style={{ marginBottom: 8 }}>إجمالي المستخدمين: {String(d.total)} (يُعرض آخر 100)</p>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالبريد" dir="ltr" style={{ width: '100%', padding: '8px 10px', marginBottom: 10, background: 'transparent', border: '1px solid #334155', borderRadius: 8, color: 'inherit' }} />
      <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 8 }}>
        {rows.map((r) => (
          <li key={String(r.id)} style={card}>
            <div dir="ltr" style={{ fontWeight: 600, wordBreak: 'break-all' }}>{String(r.email) || String(r.id)}</div>
            <div style={{ fontSize: 13, opacity: 0.85, marginTop: 4 }}>
              {r.plan ? `خطة ${String(r.plan)} حتى ${fmt(r.planEnds)}` : r.trialEnds ? `تجربة حتى ${fmt(r.trialEnds)}` : 'بلا خطة'} · تحاليل 30 يوماً: {String(r.used30)}
            </div>
            <div style={{ fontSize: 12, opacity: 0.6, marginTop: 2 }}>سجّل {fmt(r.created)} · آخر دخول {fmt(r.lastSignIn)} · {String(r.provider)}</div>
          </li>
        ))}
      </ul>
      <h2 style={{ fontSize: 16, margin: '20px 0 8px' }}>طلبات دفع معلّقة</h2>
      {((d.pending as Row[]) ?? []).length === 0 ? <p style={{ opacity: 0.7 }}>لا شيء.</p> : (
        <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 8 }}>{(d.pending as Row[]).map((o) => <li key={String(o.id)} style={card}><span dir="ltr">{String(o.email) || '—'}</span> · {order(o)} · ينتهي {fmt(o.expires_at)}</li>)}</ul>
      )}
      <h2 style={{ fontSize: 16, margin: '20px 0 8px' }}>آخر مدفوعات مكتملة</h2>
      {((d.paid as Row[]) ?? []).length === 0 ? <p style={{ opacity: 0.7 }}>لا شيء.</p> : (
        <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 8 }}>{(d.paid as Row[]).map((o) => <li key={String(o.id)} style={card}><span dir="ltr">{String(o.email) || '—'}</span> · {order(o)} · {fmt(o.paid_at)}</li>)}</ul>
      )}
    </>
  );
}

function Usage() {
  const { d, msg } = useTab('usage');
  if (!d) return <p>{msg}</p>;
  const days = (d.byDay as { day: string; n: number }[]) ?? []; const max = Math.max(1, ...days.map((x) => x.n));
  const quality = (d.quality as { agent: string; analyses: number; reports: number; per100: number | null }[]) ?? [];
  return (
    <>
      <p style={{ marginBottom: 8 }}>تحاليل آخر 30 يوماً: {String(d.total)}</p>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 90, marginBottom: 4 }} dir="ltr">
        {days.map((x) => <div key={x.day} title={`${x.day}: ${x.n}`} style={{ flex: 1, height: `${Math.max(3, (x.n / max) * 100)}%`, background: '#6366f1', borderRadius: 3 }} />)}
      </div>
      <p style={{ fontSize: 12, opacity: 0.6, marginBottom: 16 }}>آخر 14 يوماً</p>
      <h2 style={{ fontSize: 16, marginBottom: 8 }}>الجودة حسب الوكيل (بلاغات لكل 100 تحليل)</h2>
      <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 8 }}>
        {quality.map((q) => <li key={q.agent} style={card}><b dir="ltr">{q.agent}</b> · تحاليل {q.analyses} · بلاغات {q.reports} · {q.per100 == null ? '—' : `${q.per100} لكل 100`}</li>)}
      </ul>
    </>
  );
}

const ACTIONS = ['', 'request.created', 'agent.called', 'analysis.saved', 'payment.received', 'subscription.activated', 'correction.saved', 'report.saved', 'hint.shared', 'hint.reviewed', 'profession.requested', 'health.checked'];
function Audit() {
  const [action, setAction] = useState('');
  const { d, msg } = useTab('audit', action ? `&action=${action}` : '');
  return (
    <>
      <select value={action} onChange={(e) => setAction(e.target.value)} dir="ltr" style={{ width: '100%', padding: '8px 10px', marginBottom: 10, background: '#0f172a', border: '1px solid #334155', borderRadius: 8, color: 'inherit' }}>
        {ACTIONS.map((a) => <option key={a} value={a}>{a || 'كل العمليات'}</option>)}
      </select>
      {!d ? <p>{msg}</p> : (
        <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 6 }}>
          {((d.rows as Row[]) ?? []).map((r) => (
            <li key={String(r.id)} style={{ ...card, fontSize: 13 }}>
              <div dir="ltr"><b>{String(r.action)}</b> · {fmt(r.created_at)}</div>
              <div dir="ltr" style={{ opacity: 0.7 }}>{String(r.actor_id)} → {String(r.resource_type)}:{String(r.resource_id)}{r.country ? ` · ${String(r.country)}` : ''}</div>
              <div dir="ltr" style={{ opacity: 0.5, wordBreak: 'break-all' }}>{String(r.metadata)}</div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

const PLAN_AR: Record<string, string> = { individual: 'فردي', small: 'صغيرة', medium: 'متوسطة', large: 'كبيرة' };
const PERIOD_AR: Record<string, string> = { weekly: 'أسبوع', monthly: 'شهر', yearly: 'سنة' };
const REASON_AR: Record<string, string> = { gift: 'هدية', manual_payment: 'دفع خارجي', compensation: 'تعويض', other: 'أخرى' };
const ERR_AR: Record<string, string> = { user_not_found: 'لا يوجد مستخدم بهذا البريد.', user_in_office: 'المستخدم عضو في مكتب؛ الخطة الفردية لا تناسبه.', no_office: 'خطط المكاتب تحتاج أن يكون المستخدم عضواً في مكتب.', not_ready: 'شغّل SQL الدالة (039) أولاً.', rate_limited: 'عدد كبير من المحاولات، انتظر قليلاً.', bad_request: 'تحقق من الحقول.' };
const sel = { width: '100%', padding: '8px 10px', marginBottom: 8, background: '#0f172a', border: '1px solid #334155', borderRadius: 8, color: 'inherit' } as const;

function Grant() {
  const [email, setEmail] = useState(''); const [plan, setPlan] = useState('individual'); const [period, setPeriod] = useState('monthly'); const [reason, setReason] = useState('gift');
  const [busy, setBusy] = useState(false); const [res, setRes] = useState<{ ok: boolean; text: string } | null>(null);
  const [rev, setRev] = useState(0);
  const { d } = useTab('grants', `&r=${rev}`);
  async function go() {
    if (!email.trim() || busy) return;
    if (!window.confirm(`منح خطة ${PLAN_AR[plan]} لمدة ${PERIOD_AR[period]} إلى ${email.trim()} (${REASON_AR[reason]})؟`)) return;
    setBusy(true); setRes(null);
    try {
      const sb = getBrowserSupabase(); const tk = sb ? (await sb.auth.getSession()).data.session?.access_token : undefined;
      if (!tk) { setRes({ ok: false, text: 'سجّل الدخول أولاً.' }); return; }
      const r = await fetch('/api/admin/grant', { method: 'POST', headers: { Authorization: `Bearer ${tk}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, plan, period, reason }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok) { setRes({ ok: true, text: `تم. تنتهي الخطة ${fmt(j.expires_at)}` }); setEmail(''); setRev((x) => x + 1); }
      else setRes({ ok: false, text: ERR_AR[j.error] ?? 'تعذّر التنفيذ.' });
    } catch { setRes({ ok: false, text: 'تعذّر التنفيذ.' }); } finally { setBusy(false); }
  }
  return (
    <>
      <p style={{ fontSize: 13, opacity: 0.75, marginBottom: 10 }}>تُضاف الخطة فوراً (وتمتد إن كانت لديه نفس الخطة فعّالة) ويصله إشعار، وتُسجَّل العملية.</p>
      <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="بريد المستخدم" dir="ltr" style={sel} />
      <select value={plan} onChange={(e) => setPlan(e.target.value)} style={sel}>{Object.entries(PLAN_AR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      <select value={period} onChange={(e) => setPeriod(e.target.value)} style={sel}>{Object.entries(PERIOD_AR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      <select value={reason} onChange={(e) => setReason(e.target.value)} style={sel}>{Object.entries(REASON_AR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      <button type="button" onClick={go} disabled={busy || !email.trim()} style={{ padding: '10px 16px', borderRadius: 8, border: '1px solid #4f46e5', background: '#4f46e5', color: '#fff', opacity: busy || !email.trim() ? 0.5 : 1 }}>{busy ? '…' : 'منح الاشتراك'}</button>
      {res && <p style={{ marginTop: 10, color: res.ok ? '#86efac' : '#fca5a5' }}>{res.ok ? '✓ ' : '⚠ '}{res.text}</p>}
      <h2 style={{ fontSize: 16, margin: '20px 0 8px' }}>آخر المنح</h2>
      {!d || ((d.rows as Row[]) ?? []).length === 0 ? <p style={{ opacity: 0.7 }}>لا منح بعد.</p> : (
        <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 6 }}>
          {(d.rows as Row[]).map((x, i) => <li key={i} style={card}><span dir="ltr">{String(x.email) || '—'}</span> · {PLAN_AR[String(x.plan)] ?? String(x.plan)} / {PERIOD_AR[String(x.period)] ?? String(x.period)} · {REASON_AR[String(x.reason)] ?? String(x.reason)} · {fmt(x.created_at)}</li>)}
        </ul>
      )}
    </>
  );
}

// سجل التبويبات: قسم جديد = سطر هنا
const TABS: { id: string; label: string; View: () => React.ReactElement }[] = [
  { id: 'overview', label: 'نظرة عامة', View: Overview },
  { id: 'users', label: 'المستخدمون', View: Users },
  { id: 'usage', label: 'الاستخدام والجودة', View: Usage },
  { id: 'grant', label: 'منح اشتراك', View: Grant },
  { id: 'audit', label: 'التدقيق', View: Audit },
  { id: 'learning', label: 'التعلّم', View: Learning },
];

export default function Page() {
  const [tab, setTab] = useState('overview');
  const T = TABS.find((x) => x.id === tab) ?? TABS[0];
  return (
    <main dir="rtl" style={{ maxWidth: 720, margin: '0 auto', padding: '20px 16px 40px', color: '#e2e8f0', background: '#0b1020', minHeight: '100vh', fontFamily: 'system-ui, sans-serif' }}>
      <h1 style={{ fontSize: 22, marginBottom: 12 }}>لوحة الإشراف</h1>
      <nav style={{ display: 'flex', gap: 6, overflowX: 'auto', marginBottom: 16, paddingBottom: 4 }}>
        {TABS.map((x) => (
          <button key={x.id} type="button" onClick={() => setTab(x.id)}
            style={{ whiteSpace: 'nowrap', padding: '8px 12px', borderRadius: 999, border: '1px solid #334155', background: x.id === tab ? '#4f46e5' : 'transparent', color: 'inherit', fontSize: 14 }}>{x.label}</button>
        ))}
      </nav>
      <T.View key={T.id} />
    </main>
  );
}
