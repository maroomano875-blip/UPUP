'use client';
import { toCsv, downloadCsv } from '../../lib/exportResult';
import { adjustConfidence } from '../../lib/confidence';
import { useEffect, useRef, useState } from 'react';
import type { Profession } from '../../data/catalog';
import { SAMPLES, sampleLang } from '../../data/samples';
import MedicalResult from './MedicalResult';
import EngineeringResult from './EngineeringResult';
import GenericResult from './GenericResult';
import CurrencyEquiv from './CurrencyEquiv';
import LandedCost from './LandedCost';
import { currencyAdvisories } from '../../lib/currencyChecks';
import { vatAdvisory } from '../../lib/vatCheck';
import { verifyInvoice, verifyChecks, verifyDates } from '../../lib/verify';
import { invoiceIssueText, curAdvisoryText, vatAdvisoryText } from '../../lib/i18n/format';
import { useI18n } from './I18nProvider';
import { fmtDateTime } from '@/lib/fmtDate';
import { getBrowserSupabase } from '../../lib/supabaseBrowser';
import TrialStatus from './TrialStatus';
import { quotaMessageKey } from '../../lib/quotaMessages';
import { agentName, agentDesc, plannedName, profName } from '../../lib/i18n/catalog';
import { countryName } from '../../lib/i18n/names';
import { staticText } from '../../lib/i18n/catalog';
import { COUNTRIES, LANGUAGES, VOLATILE, complianceChecks, fmtMoney, getCountry, isVerified } from '../../data/countries';

/* ---------- أنواع ونصوص ---------- */
type Tab = 'run' | 'log' | 'clients' | 'new';
interface Client { id: string; name: string; note: string }
interface Run { id: string; clientId: string; agent: string; file: string; confidence: number; at: string; summary: string }
interface Audit { at: string; event: string; detail: string }
interface Row { status: string; agent: string; country: string; confidence: number | null; created_at: string }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Out = Record<string, any>;

const sev = {
  blocker: 'border-[rgba(239,68,68,0.4)] bg-[rgba(239,68,68,0.1)] text-[#fca5a5]',
  warning: 'border-[rgba(245,158,11,0.4)] bg-[rgba(245,158,11,0.1)] text-[#fcd34d]',
  info: 'border-[rgba(14,165,233,0.3)] bg-[rgba(14,165,233,0.1)] text-[#7dd3fc]',
} as const;
const risk: Record<string, string> = {
  low: 'border-[rgba(16,185,129,0.4)] bg-[rgba(16,185,129,0.1)] text-[#6ee7b7]',
  medium: 'border-[rgba(245,158,11,0.4)] bg-[rgba(245,158,11,0.1)] text-[#fcd34d]',
  high: 'border-[rgba(239,68,68,0.4)] bg-[rgba(239,68,68,0.1)] text-[#fca5a5]',
  critical: 'border-[rgba(239,68,68,0.8)] bg-[rgba(239,68,68,0.3)] text-[#ffffff]',
};

const KEY_C = 'upap_clients_v1';
const KEY_R = 'upap_runs_v1';
function load<T>(k: string): T[] { try { return JSON.parse(localStorage.getItem(k) || '[]'); } catch { return []; } }
function save(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* التخزين غير متاح */ } }

// ضغط الصور الكبيرة قبل الرفع (حد Vercel ≈ 4.5MB)
async function shrink(f: File): Promise<File> {
  if (!f.type.startsWith('image/') || f.size < 3_000_000) return f;
  try {
    const bmp = await createImageBitmap(f);
    const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    const blob: Blob | null = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
    return blob ? new File([blob], f.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : f;
  } catch { return f; }
}

// تخزين مؤقت لنتائج الملفات المكررة (على هذا الجهاز فقط)
const KEY_CACHE = 'upap_cache_v1';
async function fileKey(f: File, extra: string): Promise<string> {
  try {
    const h = await crypto.subtle.digest('SHA-256', await f.arrayBuffer());
    return Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32) + '|' + extra;
  } catch { return ''; }
}
function cacheGet(k: string): Out | null {
  if (!k) return null;
  try { return (JSON.parse(localStorage.getItem(KEY_CACHE) || '{}') as Record<string, Out>)[k] ?? null; } catch { return null; }
}
function cacheSet(k: string, v: Out) {
  if (!k) return;
  try {
    const all = JSON.parse(localStorage.getItem(KEY_CACHE) || '{}') as Record<string, Out>;
    const keys = Object.keys(all); if (keys.length >= 12) delete all[keys[0]];
    all[k] = v; localStorage.setItem(KEY_CACHE, JSON.stringify(all));
  } catch { /* التخزين ممتلئ أو غير متاح */ }
}

function isEmptyOut(o: Out): boolean {
  if (Array.isArray(o.sections)) return o.sections.length === 0 && !o.summary;
  if (Array.isArray(o.boq_items)) return o.boq_items.length === 0 && !o.summary;
  if (Array.isArray(o.tests)) return o.tests.length === 0 && !o.summary;
  if (Array.isArray(o.clauses)) return o.clauses.length === 0 && !o.executive_summary_ar;
  return !o.vendor_name && !o.total && !o.invoice_number;
}

const fieldCls = 'w-full rounded-lg border border-[rgba(255,255,255,0.15)] bg-[#020617] px-3 py-2.5 text-[#f1f5f9] focus:outline-none focus:ring-2 focus:ring-[#818cf8]';
const card = 'rounded-xl border border-[rgba(255,255,255,0.1)] bg-[rgba(15,23,42,0.7)] p-5';

function Step({ n, title, color, children }: { n: number; title: string; color: string; children: React.ReactNode }) {
  return (
    <section className={card} style={{ borderInlineStart: `3px solid ${color}` }}>
      <h2 className="flex items-center gap-3 font-semibold">
        <span className="grid h-7 w-7 place-items-center rounded-full text-sm font-bold text-[#0f172a]" style={{ background: color }}>{n}</span>{title}
      </h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

/* ---------- أسئلة المتابعة على النتيجة ---------- */
function FollowUp({ output, ui }: { output: Out; ui: string }) {
  const { t } = useI18n();
  const [q, setQ] = useState('');
  const [turns, setTurns] = useState<{ q: string; a: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function ask() {
    const question = q.trim();
    if (question.length < 2 || busy) return;
    setBusy(true); setErr('');
    try {
      const sb = getBrowserSupabase();
      const token = sb ? (await sb.auth.getSession()).data.session?.access_token : undefined;
      if (!token) throw new Error(t('auth.required'));
      const r = await fetch('/api/followup', {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, output, history: turns, lang: ui }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(r.status === 401 ? t('auth.required') : (d.error === 'daily_limit' || d.error === 'rate_limited') ? t('hub.fu.limit') : t('hub.fu.fail'));
      setTurns((x) => [...x, { q: question, a: String(d.answer ?? '') }]); setQ('');
    } catch (e) { setErr(e instanceof Error ? e.message : t('hub.fu.fail')); }
    finally { setBusy(false); }
  }

  return (
    <div className="mt-5 rounded-xl border border-[rgba(255,255,255,0.1)] p-4 print:hidden">
      <div className="text-sm font-semibold">💬 {t('hub.fu.title')}</div>
      <div className="mt-1 text-xs opacity-70">{t('hub.fu.note')}</div>
      {turns.map((x, i) => (
        <div key={i} className="mt-3 space-y-1 text-sm leading-7" dir="auto">
          <div className="font-medium">{x.q}</div>
          <div className="whitespace-pre-wrap opacity-90">{x.a}</div>
        </div>
      ))}
      {err && <div className="mt-3 text-xs text-[#fca5a5]">⚠ {err}</div>}
      <div className="mt-3 flex gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={600} dir="auto" placeholder={t('hub.fu.ph')}
          onKeyDown={(e) => { if (e.key === 'Enter') ask(); }}
          className="min-w-0 flex-1 rounded-lg border border-[rgba(255,255,255,0.2)] bg-transparent px-3 py-2 text-sm" />
        <button type="button" onClick={ask} disabled={busy || q.trim().length < 2}
          className="rounded-lg border border-[rgba(255,255,255,0.2)] px-3 py-2 text-sm disabled:opacity-50">{busy ? '…' : t('hub.fu.ask')}</button>
      </div>
    </div>
  );
}

/* ---------- مقارنة مع مستند آخر ---------- */
function Compare({ output, slug, country, lang, notes, ui }: { output: Out; slug: string; country: string; lang: string; notes: string; ui: string }) {
  const { t } = useI18n();
  const [f2, setF2] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [text, setText] = useState('');

  async function go() {
    if (!f2 || busy) return;
    setBusy(true); setErr(''); setText('');
    try {
      const sb = getBrowserSupabase();
      const token = sb ? (await sb.auth.getSession()).data.session?.access_token : undefined;
      if (!token) throw new Error(t('auth.required'));
      const f = await shrink(f2);
      if (f.size > 4_300_000) throw new Error(t('hub.err.big'));
      // 1) تحليل المستند الثاني بالمسار المعتاد (يُخصم من الحصة كأي تحليل)
      const fd = new FormData();
      fd.append('file', f); fd.append('country', country); fd.append('language', lang); fd.append('notes', notes);
      try { fd.append('tz', Intl.DateTimeFormat().resolvedOptions().timeZone); } catch { /* UTC */ }
      const r1 = await fetch(`/api/agents/${slug}`, { method: 'POST', body: fd, headers: { Authorization: `Bearer ${token}` } });
      const d1 = await r1.json().catch(() => ({}));
      if (!r1.ok) {
        const qk = quotaMessageKey((d1 as { code?: string }).code);
        if (qk) { const nx = (d1 as { next_at?: string }).next_at; throw new Error(t(qk, { time: nx ? new Date(nx).toLocaleString(ui, { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : '' })); }
        throw new Error(r1.status === 401 ? t('auth.required') : (d1 as { error?: string }).error || t('hub.err.failed'));
      }
      window.dispatchEvent(new Event('upap:analysis-done'));
      // 2) مقارنة النتيجتين
      const r2 = await fetch('/api/compare', {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ a: output, b: (d1 as { output?: Out }).output ?? {}, lang: ui }),
      });
      const d2 = await r2.json().catch(() => ({}));
      if (!r2.ok) throw new Error((d2.error === 'daily_limit' || d2.error === 'rate_limited') ? t('hub.fu.limit') : t('hub.fu.fail'));
      setText(String(d2.answer ?? ''));
    } catch (e) { setErr(e instanceof Error ? e.message : t('hub.fu.fail')); }
    finally { setBusy(false); }
  }

  return (
    <div className="mt-5 rounded-xl border border-[rgba(255,255,255,0.1)] p-4 print:hidden">
      <div className="text-sm font-semibold">⚖️ {t('hub.cmp.title')}</div>
      <div className="mt-1 text-xs opacity-70">{t('hub.cmp.note')}</div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input type="file" accept="image/*,.pdf,.docx,.txt,.csv,.xlsx" onChange={(e) => { setF2(e.target.files?.[0] ?? null); setText(''); setErr(''); }}
          className="min-w-0 flex-1 text-xs" />
        <button type="button" onClick={go} disabled={!f2 || busy}
          className="rounded-lg border border-[rgba(255,255,255,0.2)] px-3 py-2 text-sm disabled:opacity-50">{busy ? t('hub.cmp.busy') : t('hub.cmp.go')}</button>
      </div>
      {err && <div className="mt-3 text-xs text-[#fca5a5]">⚠ {err}</div>}
      {text && <div className="mt-3 whitespace-pre-wrap text-sm leading-7" dir="auto">{text}</div>}
    </div>
  );
}

/* ---------- صياغة مسودة ---------- */
function Draft({ output, ui }: { output: Out; ui: string }) {
  const { t } = useI18n();
  const [kind, setKind] = useState<'reply' | 'amend' | 'summary'>('reply');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [text, setText] = useState('');
  const [copied, setCopied] = useState(false);

  async function go() {
    if (busy) return;
    setBusy(true); setErr(''); setText(''); setCopied(false);
    try {
      const sb = getBrowserSupabase();
      const token = sb ? (await sb.auth.getSession()).data.session?.access_token : undefined;
      if (!token) throw new Error(t('auth.required'));
      const r = await fetch('/api/draft', {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, output, note, lang: ui }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(r.status === 401 ? t('auth.required') : (d.error === 'daily_limit' || d.error === 'rate_limited') ? t('hub.fu.limit') : t('hub.fu.fail'));
      setText(String(d.draft ?? ''));
    } catch (e) { setErr(e instanceof Error ? e.message : t('hub.fu.fail')); }
    finally { setBusy(false); }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* المستخدم ينسخ يدوياً */ }
  }

  return (
    <div className="mt-5 rounded-xl border border-[rgba(255,255,255,0.1)] p-4 print:hidden">
      <div className="text-sm font-semibold">✍️ {t('hub.dr.title')}</div>
      <div className="mt-1 text-xs opacity-70">{t('hub.dr.note')}</div>
      <div className="mt-3 flex flex-wrap gap-2">
        {(['reply', 'amend', 'summary'] as const).map((k) => (
          <button key={k} type="button" onClick={() => setKind(k)} aria-pressed={kind === k}
            className={`rounded-lg border px-3 py-1.5 text-xs ${kind === k ? 'border-[rgba(165,180,252,0.8)] bg-[rgba(99,102,241,0.2)]' : 'border-[rgba(255,255,255,0.2)]'}`}>{t(`hub.dr.${k}` as 'hub.dr.reply')}</button>
        ))}
      </div>
      <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} dir="auto" placeholder={t('hub.dr.ph')}
        className="mt-3 w-full rounded-lg border border-[rgba(255,255,255,0.2)] bg-transparent px-3 py-2 text-sm" />
      <button type="button" onClick={go} disabled={busy}
        className="mt-3 rounded-lg border border-[rgba(255,255,255,0.2)] px-3 py-2 text-sm disabled:opacity-50">{busy ? '…' : t('hub.dr.go')}</button>
      {err && <div className="mt-3 text-xs text-[#fca5a5]">⚠ {err}</div>}
      {text && (
        <div className="mt-3 space-y-2">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={10} dir="auto"
            className="w-full rounded-lg border border-[rgba(255,255,255,0.2)] bg-transparent p-3 text-sm leading-7" />
          <div className="flex items-center gap-3">
            <button type="button" onClick={copy} className="rounded-lg border border-[rgba(255,255,255,0.2)] px-3 py-1.5 text-xs">{copied ? '✓' : t('hub.dr.copy')}</button>
            <span className="text-xs opacity-70">{t('hub.dr.warn')}</span>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- بلاغ خطأ: ملخص رقمي فقط يساعد على تحسين الوكيل ---------- */
function ReportError({ agent, country, output, confidence }: { agent: string; country: string; output: Out; confidence: number }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<string>('');
  const [note, setNote] = useState('');
  const [st, setSt] = useState<'idle' | 'busy' | 'done'>('idle');
  const [err, setErr] = useState('');
  async function send() {
    if (!kind || st === 'busy') return;
    setSt('busy'); setErr('');
    try {
      const sb = getBrowserSupabase(); const tk = sb ? (await sb.auth.getSession()).data.session?.access_token : undefined;
      if (!tk) throw new Error(t('auth.required'));
      const checks = verifyChecks(output.checks);
      const dates = verifyDates(output.date_checks, true);
      const issues = (Array.isArray(output.line_items) ? verifyInvoice(output).length : 0) + checks.filter((c) => c.bad).length + dates.filter((d) => d.bad).length;
      const snapshot = { conf: confidence, issues, checks: checks.map((c) => ({ label: String(c.label ?? ''), stated: c.stated, sum: c.sum, bad: c.bad })), dates: dates.map((d) => ({ label: String(d.label ?? ''), bad: d.bad })) };
      const r = await fetch('/api/reports', { method: 'POST', headers: { Authorization: `Bearer ${tk}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ agent, country, kind, note: note.trim() || undefined, snapshot }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error === 'rate_limited' ? t('hub.fu.limit') : t('hub.fu.fail'));
      setSt('done');
    } catch (e) { setErr(e instanceof Error ? e.message : t('hub.fu.fail')); setSt('idle'); }
  }
  if (st === 'done') return <div className="mt-3 text-xs text-[#86efac] print:hidden">✓ {t('hub.rep.thanks')}</div>;
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="mt-3 text-xs underline opacity-70 hover:opacity-100 print:hidden">{t('hub.rep.open')}</button>;
  return (
    <div className="mt-3 rounded-xl border border-[rgba(255,255,255,0.1)] p-4 print:hidden">
      <div className="text-sm font-semibold">🚩 {t('hub.rep.title')}</div>
      <div className="mt-1 text-xs opacity-70">{t('hub.rep.note')}</div>
      <div className="mt-3 flex flex-wrap gap-2">
        {(['wrong_number', 'missed_issue', 'false_alarm', 'other'] as const).map((k) => (
          <button key={k} type="button" onClick={() => setKind(k)} aria-pressed={kind === k}
            className={`rounded-full border px-3 py-1 text-xs ${kind === k ? 'border-[#fbbf24] bg-[rgba(251,191,36,0.15)]' : 'border-[rgba(255,255,255,0.2)]'}`}>{t(`hub.rep.k.${k}` as never)}</button>
        ))}
      </div>
      <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} dir="auto" placeholder={t('hub.rep.ph')}
        className="mt-3 w-full min-w-0 rounded-lg border border-[rgba(255,255,255,0.2)] bg-transparent px-3 py-2 text-sm" />
      {err && <div className="mt-2 text-xs text-[#fca5a5]">⚠ {err}</div>}
      <button type="button" onClick={send} disabled={!kind || st === 'busy'} className="mt-3 rounded-lg border border-[rgba(255,255,255,0.2)] px-3 py-2 text-sm disabled:opacity-50">{st === 'busy' ? '…' : t('hub.rep.send')}</button>
    </div>
  );
}

/* ---------- تصحيحاتك: يتعلّم منها النظام ---------- */
function Corrections({ agent, country }: { agent: string; country: string }) {
  const { t } = useI18n();
  const [items, setItems] = useState<{ id: string; note: string }[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [share, setShare] = useState(false); // مشاركة اختيارية مجهولة الهوية
  const [sharedOk, setSharedOk] = useState(false);

  async function tok() { const sb = getBrowserSupabase(); return sb ? (await sb.auth.getSession()).data.session?.access_token : undefined; }
  const fail = (code?: string) => code === 'not_ready' ? t('hub.cor.notready') : code === 'cap_reached' ? t('hub.cor.cap') : code === 'rate_limited' ? t('hub.fu.limit') : t('hub.fu.fail');

  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const tk = await tok(); if (!tk) return;
        const r = await fetch(`/api/corrections?agent=${encodeURIComponent(agent)}`, { headers: { Authorization: `Bearer ${tk}` } });
        const d = await r.json().catch(() => ({}));
        if (!off && r.ok) setItems(d.items ?? []);
      } catch { /* القائمة اختيارية */ }
    })();
    return () => { off = true; };
  }, [agent]);

  async function save() {
    const n = note.trim(); if (n.length < 3 || busy) return;
    setBusy(true); setErr('');
    try {
      const tk = await tok(); if (!tk) throw new Error(t('auth.required'));
      const r = await fetch('/api/corrections', { method: 'POST', headers: { Authorization: `Bearer ${tk}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ agent, note: n, country, share }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(fail(d.error));
      setItems((x) => [d.item, ...x]); setNote(''); setSharedOk(!!d.shared);
    } catch (e) { setErr(e instanceof Error ? e.message : t('hub.fu.fail')); }
    finally { setBusy(false); }
  }
  async function del(id: string) {
    try {
      const tk = await tok(); if (!tk) return;
      const r = await fetch(`/api/corrections?id=${encodeURIComponent(id)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${tk}` } });
      if (r.ok) setItems((x) => x.filter((i) => i.id !== id));
    } catch { /* يُعاد المحاولة يدوياً */ }
  }

  return (
    <div className="mt-5 rounded-xl border border-[rgba(255,255,255,0.1)] p-4 print:hidden">
      <div className="text-sm font-semibold">🎯 {t('hub.cor.title')}</div>
      <div className="mt-1 text-xs opacity-70">{t('hub.cor.note')}</div>
      <div className="mt-3 flex gap-2">
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} dir="auto" placeholder={t('hub.cor.ph')}
          onKeyDown={(e) => { if (e.key === 'Enter') save(); }}
          className="min-w-0 flex-1 rounded-lg border border-[rgba(255,255,255,0.2)] bg-transparent px-3 py-2 text-sm" />
        <button type="button" onClick={save} disabled={busy || note.trim().length < 3}
          className="rounded-lg border border-[rgba(255,255,255,0.2)] px-3 py-2 text-sm disabled:opacity-50">{busy ? '…' : t('hub.cor.save')}</button>
      </div>
      <label className="mt-2 flex items-start gap-2 text-xs opacity-80">
        <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} className="mt-0.5" />
        <span>{t('hub.cor.share')}</span>
      </label>
      {sharedOk && <div className="mt-1 text-xs text-[#86efac]">✓ {t('hub.cor.sharedok')}</div>}
      {err && <div className="mt-2 text-xs text-[#fca5a5]">⚠ {err}</div>}
      {items.length > 0 && (
        <div className="mt-3">
          <div className="text-xs opacity-70">{t('hub.cor.saved', { n: items.length })}</div>
          <ul className="mt-1 space-y-1">
            {items.map((i) => (
              <li key={i.id} className="flex items-start gap-2 text-sm" dir="auto">
                <span className="min-w-0 flex-1 break-words">• {i.note}</span>
                <button type="button" onClick={() => del(i.id)} aria-label={t('hub.cor.del')} className="shrink-0 text-xs opacity-70 hover:opacity-100">✕</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/* ---------- عرض النتيجة ---------- */
function Result({ data, color, localCur, locale, countryCode }: { data: Out; color: string; localCur: string; locale: string; countryCode: string }) {
  const { t, lang } = useI18n();
  const o: Out = data.output ?? {};
  const rawConf = Math.round((data.confidence_score ?? 0) * 100);
  const warnings: string[] = data.warnings ?? [];
  const isContract = Array.isArray(o.clauses);
  // أخطاء يكتشفها الكود (حساب/تواريخ) تخفّض الثقة المعروضة، مع بيان السبب
  const codeIssues = isContract || !Array.isArray(o.line_items) ? [] : verifyInvoice(o);
  const badChecks = verifyChecks(o.checks).filter((c: any) => c.bad).length + verifyDates(o.date_checks).filter((d: any) => d.bad).length;
  const issueCount = codeIssues.length + badChecks;
  const conf = adjustConfidence(rawConf, issueCount);
  const confNote = issueCount > 0 && conf < rawConf
    ? <div className="mt-5 rounded-lg border border-[rgba(245,158,11,0.4)] bg-[rgba(245,158,11,0.1)] px-4 py-2 text-xs leading-6 text-[#fcd34d]">{t('hub.confDown', { n: issueCount, from: rawConf, to: conf })}</div> : null;
  if (isEmptyOut(o)) {
    return <div className={`mt-5 rounded-lg border px-4 py-3 text-sm leading-7 ${sev.blocker}`}>{t('hub.empty')}</div>;
  }
  if (Array.isArray(o.sections)) return <>{confNote}<GenericResult o={o} conf={conf} warnings={warnings} color={color} review={!!data.needs_human_review} /></>;
  if (Array.isArray(o.boq_items)) return <>{confNote}<EngineeringResult o={o} conf={conf} warnings={warnings} color={color} review={!!data.needs_human_review} /></>;
  if (Array.isArray(o.tests)) return <>{confNote}<MedicalResult o={o} conf={conf} warnings={warnings} color={color} review={!!data.needs_human_review} /></>;
  const rows: [string, string][] = isContract
    ? [[t('hub.row.law'), o.governing_law], [t('hub.row.jur'), o.jurisdiction], [t('hub.row.type'), o.contract_type]]
    : [[t('hub.row.vendor'), o.vendor_name], [t('hub.row.invNo'), o.invoice_number], [t('hub.row.date'), o.invoice_date], [t('hub.row.total'), `${o.total ?? ''} ${o.currency ?? ''}`.trim()], [t('hub.row.cat'), o.category], [t('hub.row.journal'), o.suggested_journal_entry?.debit_account && t('hub.row.debit', { v: o.suggested_journal_entry.debit_account })]]
      .map(([a, b]) => [a as string, b as string]);
  return (
    <div className="mt-5 space-y-3">
      {confNote && <div className="-mb-2">{confNote}</div>}
      {data.needs_human_review && <div className="rounded-lg border border-[rgba(245,158,11,0.4)] bg-[rgba(245,158,11,0.1)] px-4 py-3 text-sm text-[#fcd34d]">{t('hub.needsReview')}</div>}
      <div className={card}>
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">{isContract ? (o.contract_type || t('hub.contract')) : t('hub.invoiceOf', { v: o.vendor_name || '' })}</h3>
          <span className="rounded-full px-3 py-0.5 text-xs font-bold text-[#0f172a]" style={{ background: color }}>{t('hub.confidence', { n: conf })}</span>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          {rows.map(([k, v]) => (<div key={k}><dt className="text-xs text-[#94a3b8]">{k}</dt><dd className="text-[#f1f5f9]" dir="auto">{v || '—'}</dd></div>))}
        </dl>
        {!isContract && <CurrencyEquiv total={o.total} docCur={o.currency} localCur={localCur} locale={locale} />}
        {!isContract && <LandedCost total={o.total} docCur={o.currency} localCur={localCur} locale={locale} />}
        {o.executive_summary_ar && <p className="mt-3 text-sm leading-7 text-[#cbd5e1]">{o.executive_summary_ar}</p>}
      </div>
      {isContract && (o.clauses as Out[]).map((c, i) => (
        <div key={c.clause_id ?? i} className={`rounded-lg border px-4 py-3 ${risk[c.risk_level] ?? risk.medium}`}>
          <div className="flex justify-between text-sm font-semibold"><span>{c.type}</span><span>{(['low', 'medium', 'high', 'critical'].includes(c.risk_level) ? t(`hub.risk.${c.risk_level}` as 'hub.risk.low') : c.risk_level)}</span></div>
          <p className="mt-1 text-xs leading-6">{c.risk_explanation}</p>
          <p className="mt-1 text-xs leading-6 opacity-90">{t('hub.recommend', { v: c.recommendation })}</p>
        </div>
      ))}
      {!isContract && currencyAdvisories(o, localCur).map((a, i) => <p key={`c${i}`} className={`rounded-lg border px-3 py-2 text-sm leading-7 ${sev.info}`}>{curAdvisoryText(a, lang)}</p>)}
      {!isContract && (() => { const v = vatAdvisory(o, countryCode, localCur); return v ? <p className={`rounded-lg border px-3 py-2 text-sm leading-7 ${sev.info}`}>{vatAdvisoryText(v, lang)}</p> : null; })()}
      {codeIssues.length > 0 && (
        <ul className="space-y-1">{codeIssues.map((w, i) => <li key={i} className={`rounded-lg border px-3 py-2 text-sm ${sev.blocker}`}>{t('hub.codeCheck', { v: invoiceIssueText(w, lang) })}</li>)}</ul>
      )}
      {warnings.length > 0 && (
        <ul className="space-y-1">{warnings.map((w, i) => <li key={i} className={`rounded-lg border px-3 py-2 text-sm ${sev.warning}`}>{w}</li>)}</ul>
      )}
    </div>
  );
}

/* ---------- الصفحة الكاملة للمهنة ---------- */
export default function ProfessionHub({ p, initialAgent }: { p: Profession; initialAgent?: string }) {
  const { lang: ui, t } = useI18n();
  const [tab, setTab] = useState<Tab>('run');
  const [code, setCode] = useState('SY');
  const country = getCountry(code);
  const [lang, setLang] = useState(country.languages[0]);
  const [agent, setAgent] = useState(p.agents.find((a) => a.slug === initialAgent)?.slug ?? p.agents[0]?.slug ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [notes, setNotes] = useState('');
  const [clientId, setClientId] = useState('');
  const [st, setSt] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [res, setRes] = useState<Out | null>(null);
  const [err, setErr] = useState('');
  const [sec, setSec] = useState(0);
  const [badge, setBadge] = useState('');
  const [clients, setClients] = useState<Client[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [connected, setConnected] = useState(true);
  const [audit, setAudit] = useState<Audit[]>([]);
  const [cName, setCName] = useState(''); const [cNote, setCNote] = useState(''); const [editing, setEditing] = useState('');
  const inp = useRef<HTMLInputElement>(null);
  // التفريغ الصوتي: الصوت يُحوَّل إلى نص يراجعه المستخدم، ثم يصير ملف نص عادياً يمرّ بنفس مسار التحليل
  const audioInp = useRef<HTMLInputElement>(null);
  const [voice, setVoice] = useState<'idle' | 'busy' | 'review'>('idle');
  const [voiceText, setVoiceText] = useState('');
  const [voiceErr, setVoiceErr] = useState('');

  useEffect(() => { setClients(load<Client>(KEY_C)); setRuns(load<Run>(KEY_R)); }, []);
  useEffect(() => {
    if (tab !== 'log') return;
    fetch(`/api/activity?agents=${p.agents.map((a) => a.slug).join(',')}&t=${Date.now()}`, { cache: 'no-store' }).then((r) => r.json()).then((d) => { setRows(d.rows); setConnected(d.connected); setAudit(d.audit ?? []); }).catch(() => setRows([]));
  }, [tab, p.agents]);

  const langs = Array.from(new Set([...country.languages, 'ar', 'en-US']));
  const checks = complianceChecks(country, p.slug, ui);
  const cur = p.agents.find((a) => a.slug === agent);
  const myRuns = runs.filter((r) => p.agents.some((a) => a.slug === r.agent));

  useEffect(() => {
    if (st !== 'loading') return;
    setSec(0); const t = setInterval(() => setSec((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [st]);

  function runSample() {
    const sl = sampleLang(lang);
    const sm = SAMPLES[agent]?.[sl]; if (!sm) return;
    setErr(''); setBadge(t('hub.sample.badge', { label: sm.label })); setRes(sm.data); setSt('done');
  }

  async function run() {
    if (!file || !cur) return;
    setSt('loading'); setErr(''); setRes(null); setBadge('');
    const ctl = new AbortController();
    const to = setTimeout(() => ctl.abort(), 85_000);
    try {
      const f = await shrink(file);
      if (f.size > 4_300_000) throw new Error(t('hub.err.big'));
      const ck = await fileKey(f, `${cur.slug}|${code}|${lang}|${notes}`);
      const hit = cacheGet(ck);
      if (hit) { setBadge(t('hub.cached')); setRes(hit); setSt('done'); return; }
      // بوابة الحساب: نرسل رمز الجلسة، ومن لا جلسة له لا يُرسَل طلبه أصلاً
      const sb = getBrowserSupabase();
      const token = sb ? (await sb.auth.getSession()).data.session?.access_token : undefined;
      if (!token) throw new Error(t('auth.required'));
      const fd = new FormData();
      fd.append('file', f); fd.append('country', code); fd.append('language', lang); fd.append('notes', notes);
      // المنطقة الزمنية لحساب «يوم» التجربة (تُثبَّت في الخادم عند أول استعمال)
      try { fd.append('tz', Intl.DateTimeFormat().resolvedOptions().timeZone); } catch { /* يستعمل الخادم UTC */ }
      const r = await fetch(`/api/agents/${cur.slug}`, { method: 'POST', body: fd, signal: ctl.signal, headers: { Authorization: `Bearer ${token}` } });
      if (r.status === 401) throw new Error(t('auth.required'));
      const txt = await r.text();
      let d: Out; try { d = JSON.parse(txt); } catch { throw new Error(r.status === 413 ? t('hub.err.large') : t('hub.err.unexpected', { n: r.status })); }
      if (!r.ok) {
        const qk = quotaMessageKey((d as { code?: string }).code);
        if (qk) {
          const nx = (d as { next_at?: string }).next_at;
          // نستعمل لغة الواجهة (ui) لا لغة الدولة المختارة، وإلا ظهرت «Mo.» بدل «الاثنين»
          const time = nx ? new Date(nx).toLocaleString(ui, { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : '';
          if ((d as { code?: string }).code === 'trial_ended') window.dispatchEvent(new Event('upap:trial-ended'));
          throw new Error(t(qk, { time }));
        }
        throw new Error(d.error || t('hub.err.failed'));
      }
      setRes(d); setSt('done');
      window.dispatchEvent(new Event('upap:analysis-done'));
      const o: Out = d.output ?? {};
      if (isEmptyOut(o)) return;
      cacheSet(ck, d);
      const run: Run = { id: String(Date.now()), clientId, agent: cur.slug, file: file.name, confidence: d.confidence_score ?? 0, at: new Date().toISOString(),
        summary: Array.isArray(o.sections) ? `${t('hub.sum.sections', { n: o.sections.length })} · ${o.document_type ?? ''}` : Array.isArray(o.boq_items) ? `${o.boq_items.length} items` : Array.isArray(o.tests) ? `${t('hub.sum.tests', { n: o.tests.length })} · ${o.document_type ?? ''}` : Array.isArray(o.clauses) ? `${t('hub.sum.clauses', { n: o.clauses.length })} · ${o.contract_type ?? ''}` : `${o.vendor_name ?? ''} · ${o.total ?? ''} ${o.currency ?? ''}` };
      const nr = [run, ...runs].slice(0, 200); setRuns(nr); save(KEY_R, nr);
    } catch (e) {
      const aborted = e instanceof Error && e.name === 'AbortError';
      setErr(aborted ? t('hub.err.timeout') : e instanceof Error ? e.message : t('hub.err.unknown'));
      setSt('error');
    } finally { clearTimeout(to); }
  }

  async function pickAudio(f: File | undefined) {
    if (!f) return;
    setVoiceErr('');
    if (f.size > 4_300_000) { setVoiceErr(t('hub.voice.err.big')); return; }
    setVoice('busy');
    try {
      const sb = getBrowserSupabase();
      const token = sb ? (await sb.auth.getSession()).data.session?.access_token : undefined;
      if (!token) throw new Error(t('auth.required'));
      const fd = new FormData(); fd.append('file', f); fd.append('language', lang);
      const r = await fetch('/api/transcribe', { method: 'POST', body: fd, headers: { Authorization: `Bearer ${token}` } });
      if (r.status === 401) throw new Error(t('auth.required'));
      let d: { text?: string; error?: string } = {};
      try { d = await r.json(); } catch { /* رد غير متوقع */ }
      if (!r.ok || !d.text) {
        const k = d.error === 'too_big' ? 'big' : d.error === 'bad_audio' ? 'bad' : d.error === 'no_speech' ? 'none' : r.status === 429 ? 'limit' : 'fail';
        throw new Error(t(`hub.voice.err.${k}`));
      }
      setVoiceText(d.text); setVoice('review');
    } catch (e) {
      setVoiceErr(e instanceof Error ? e.message : t('hub.voice.err.fail')); setVoice('idle');
    }
  }
  function useVoiceText() {
    const txt = voiceText.trim(); if (!txt) return;
    setFile(new File([txt], 'voice-transcript.txt', { type: 'text/plain' }));
    setSt('idle'); setVoice('idle'); setVoiceText('');
  }

  function saveClient() {
    if (!cName.trim()) return;
    const next = editing ? clients.map((c) => (c.id === editing ? { ...c, name: cName.trim(), note: cNote.trim() } : c))
      : [{ id: String(Date.now()), name: cName.trim(), note: cNote.trim() }, ...clients];
    setClients(next); save(KEY_C, next); setCName(''); setCNote(''); setEditing('');
  }
  function delClient(id: string) { const n = clients.filter((c) => c.id !== id); setClients(n); save(KEY_C, n); if (clientId === id) setClientId(''); }

  const tabs: [Tab, string][] = [['run', t('hub.tab.run')], ['log', t('hub.tab.log')], ['clients', t('hub.tab.clients', { n: clients.length })], ['new', t('hub.tab.new')]];

  return (
    <div>
      <div role="tablist" className="mb-5 flex gap-2 overflow-x-auto pb-1">
        {tabs.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className="whitespace-nowrap rounded-full border px-4 py-2 text-sm font-semibold transition"
            style={tab === k ? { background: p.color, borderColor: p.color, color: '#020617' } : { borderColor: 'rgba(255,255,255,0.15)', color: '#cbd5e1' }}>{label}</button>
        ))}
      </div>

      {tab === 'run' && <TrialStatus refreshKey={st} />}
      {tab === 'run' && (
        <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
          <div className="space-y-5">
            <Step n={1} title={t('hub.step.country')} color={p.color}>
              <select className={fieldCls} value={code} onChange={(e) => { setCode(e.target.value); setLang(getCountry(e.target.value).languages[0]); }}>
                {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.flag} {countryName(c.code, ui, c.name_ar)} — {c.currency}</option>)}
              </select>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {country.regs.map((r) => <span key={r} className="rounded border border-[rgba(255,255,255,0.1)] bg-[rgba(255,255,255,0.05)] px-2 py-0.5 text-xs text-[#cbd5e1]">{staticText(r, ui)}</span>)}
                {country.restricted && <span className="rounded border border-[rgba(245,158,11,0.4)] bg-[rgba(245,158,11,0.1)] px-2 py-0.5 text-xs text-[#fcd34d]">{t('hub.restricted')}</span>}
              </div>
              <p className="mt-2 text-xs text-[#94a3b8]">{staticText(country.tax, ui)}</p>
              <p className={`mt-2 text-xs ${isVerified(code) ? 'text-[#6ee7b7]' : 'text-[#fcd34d]'}`}>{isVerified(code) ? t('hub.country.verified') : t('hub.country.general')}</p>
            </Step>
            <Step n={2} title={t('hub.step.lang')} color={p.color}>
              <select className={fieldCls} value={lang} onChange={(e) => setLang(e.target.value)}>
                {langs.map((l) => <option key={l} value={l}>{LANGUAGES[l] ?? l}</option>)}
              </select>
            </Step>
            <Step n={3} title={t('hub.step.agent')} color={p.color}>
              {p.agents.length === 0 ? (
                <p className="text-sm leading-7 text-[#cbd5e1]">{t('hub.noAgent')}</p>
              ) : (
                <div className="space-y-2">
                  {p.agents.map((a) => (
                    <label key={a.slug} className="flex cursor-pointer items-start gap-3 rounded-lg border p-3"
                      style={{ borderColor: agent === a.slug ? p.color : 'rgba(255,255,255,0.1)', background: agent === a.slug ? `${p.color}1a` : 'transparent' }}>
                      <input type="radio" name="agent" checked={agent === a.slug} onChange={() => setAgent(a.slug)} className="mt-1" />
                      <span><span className="block font-semibold">{agentName(a, ui)}</span><span className="block text-sm leading-6 text-[#94a3b8]">{agentDesc(a, ui)}</span></span>
                    </label>
                  ))}
                </div>
              )}
            </Step>
            {cur && (
              <>
                <Step n={4} title={t('hub.step.file')} color={p.color}>
                  <input ref={inp} type="file" className="hidden" accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.heic,.heif" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setSt('idle'); }} />
                  <button type="button" onClick={() => inp.current?.click()}
                    className="w-full rounded-lg border-2 border-dashed border-[rgba(255,255,255,0.25)] px-4 py-7 text-center text-[#cbd5e1] hover:border-[rgba(255,255,255,0.5)]">
                    {file ? <b className="text-[#f1f5f9]" dir="auto">{file.name}</b> : t('hub.pickFile')}
                  </button>
                  <input ref={audioInp} type="file" className="hidden" accept="audio/*,.opus,.ogg,.m4a,.mp3,.wav,.webm,.flac" onChange={(e) => { pickAudio(e.target.files?.[0]); e.target.value = ''; }} />
                  {voice !== 'review' && (
                    <button type="button" onClick={() => audioInp.current?.click()} disabled={voice === 'busy'}
                      className="mt-3 w-full rounded-lg border px-4 py-2.5 text-sm font-semibold disabled:opacity-50" style={{ borderColor: p.color, color: p.color }}>
                      {voice === 'busy' ? t('hub.voice.busy') : t('hub.voice.btn')}
                    </button>
                  )}
                  {voiceErr && <div className={`mt-3 rounded-lg border px-4 py-2 text-sm ${sev.blocker}`} dir="auto">⚠ {voiceErr}</div>}
                  {voice === 'review' && (
                    <div className="mt-3">
                      <p className="mb-2 text-xs leading-6 text-[#fcd34d]">{t('hub.voice.review')}</p>
                      <textarea className={fieldCls} rows={7} dir="auto" value={voiceText} onChange={(e) => setVoiceText(e.target.value)} />
                      <div className="mt-2 flex gap-2">
                        <button type="button" onClick={useVoiceText} className="flex-1 rounded-lg py-2.5 text-sm font-bold text-[#020617]" style={{ background: p.color }}>{t('hub.voice.use')}</button>
                        <button type="button" onClick={() => { setVoice('idle'); setVoiceText(''); }} className="rounded-lg border border-[rgba(255,255,255,0.2)] px-4 py-2.5 text-sm text-[#cbd5e1]">{t('hub.voice.cancel')}</button>
                      </div>
                    </div>
                  )}
                  <textarea className={`${fieldCls} mt-3`} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t('hub.notes.ph')} />
                  <select className={`${fieldCls} mt-3`} value={clientId} onChange={(e) => setClientId(e.target.value)} aria-label={t('hub.client.label')}>
                    <option value="">{t('hub.client.none')}</option>
                    {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                  <button onClick={run} disabled={!file || st === 'loading'}
                    className="mt-4 w-full rounded-lg py-3 font-bold text-[#020617] disabled:opacity-40" style={{ background: p.color }}>
                    {st === 'loading' ? t('hub.analyzing', { n: sec }) : t('hub.start')}
                  </button>
                  {SAMPLES[agent] && (
                    <button type="button" onClick={runSample} className="mt-3 w-full rounded-lg border px-4 py-2.5 text-sm font-semibold"
                      style={{ borderColor: p.color, color: p.color }}>⚡ {t('hub.sample.btn')}: {SAMPLES[agent][sampleLang(lang)].label}</button>
                  )}
                  {st === 'done' && badge && <div className={`mt-4 rounded-lg border px-4 py-2 text-xs ${sev.info}`}>{badge}</div>}
                  {st === 'error' && <div className={`mt-4 rounded-lg border px-4 py-3 text-sm leading-7 ${sev.blocker}`} dir="auto">⚠ {err}</div>}
                  {st === 'done' && res && (
                    <div className="mt-4 flex flex-wrap gap-2 print:hidden">
                      <button type="button" onClick={() => downloadCsv(toCsv(res), `upap-${agent}-${new Date().toISOString().slice(0, 10)}.csv`)}
                        className="rounded-lg border border-[rgba(255,255,255,0.2)] px-3 py-2 text-sm">📊 {t('hub.export.xls')}</button>
                      <button type="button" onClick={() => window.print()}
                        className="rounded-lg border border-[rgba(255,255,255,0.2)] px-3 py-2 text-sm">📄 {t('hub.export.pdf')}</button>
                    </div>
                  )}
                  {st === 'done' && res && <div id="upap-print"><Result data={res} color={p.color} localCur={country.currency} locale={country.locale} countryCode={country.code} /></div>}
                  {st === 'done' && res && !isEmptyOut(res.output ?? {}) && <FollowUp key={JSON.stringify(res).length} output={res.output ?? {}} ui={ui} />}
                  {st === 'done' && res && !isEmptyOut(res.output ?? {}) && <Corrections key={'k' + agent} agent={cur?.slug ?? agent} country={code} />}
                  {st === 'done' && res && !isEmptyOut(res.output ?? {}) && <ReportError key={'r' + JSON.stringify(res).length} agent={cur?.slug ?? agent} country={code} output={res.output ?? {}} confidence={res.confidence_score ?? 0} />}
                  {st === 'done' && res && !isEmptyOut(res.output ?? {}) && <Draft key={'d' + JSON.stringify(res).length} output={res.output ?? {}} ui={ui} />}
                  {st === 'done' && res && !isEmptyOut(res.output ?? {}) && !badge && <Compare key={'c' + JSON.stringify(res).length} output={res.output ?? {}} slug={cur?.slug ?? agent} country={code} lang={lang} notes={notes} ui={ui} />}
                </Step>
              </>
            )}
            {checks.length > 0 && (
              <section className={card}>
                <h2 className="font-semibold">{t('hub.checks.title', { c: countryName(country.code, ui, country.name_ar), p: profName(p, ui) })}</h2>
                <ul className="mt-3 space-y-2">
                  {checks.map((c, i) => <li key={i} className={`rounded-lg border px-3 py-2 text-sm ${sev[c.severity]}`}><b className="me-2">{t(`hub.sev.${c.severity}` as 'hub.sev.info')}</b>{c.text}</li>)}
                </ul>
              </section>
            )}
          </div>
          <aside className="space-y-5">
            <section className={card}>
              <h3 className="font-semibold">{t('hub.money.title')}</h3>
              <div className="mt-3 text-2xl font-bold" dir="ltr">{fmtMoney(1234567.89, country)}</div>
              <div className="mt-1 text-xs text-[#94a3b8]">{country.currency} · {country.locale} · {country.tz}</div>
              {VOLATILE.includes(country.currency) && <p className="mt-3 rounded border border-[rgba(245,158,11,0.3)] bg-[rgba(245,158,11,0.1)] p-2 text-xs text-[#fcd34d]">{t('hub.money.volatile')}</p>}
            </section>
            <section className={`${card} text-sm leading-7`}>
              <h3 className="mb-2 font-semibold">{t('hub.guar.title')}</h3>
              <ul className="list-disc space-y-1 ps-5 text-[#94a3b8]">{(['1', '2', '3', '4'] as const).map((n) => <li key={n}>{t(`hub.guar.${n}` as 'hub.guar.1')}</li>)}</ul>
            </section>
          </aside>
        </div>
      )}

      {tab === 'log' && (
        <div className="space-y-5">
          <section className={card}>
            <h2 className="font-semibold">{t('hub.log.mine')}</h2>
            {myRuns.length === 0 && <p className="mt-3 text-sm text-[#94a3b8]">{t('hub.log.none')}</p>}
            <ul className="mt-3 divide-y divide-[rgba(255,255,255,0.1)]">
              {myRuns.slice(0, 30).map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                  <span><b dir="auto">{r.file}</b> <span className="text-[#94a3b8]">· {(() => { const ag = p.agents.find((a) => a.slug === r.agent); return ag ? agentName(ag, ui) : ''; })()}</span>
                    {r.clientId && <span className="ms-2 rounded bg-[rgba(255,255,255,0.08)] px-2 py-0.5 text-xs">{clients.find((c) => c.id === r.clientId)?.name ?? t('hub.log.deletedClient')}</span>}
                    <span className="block text-xs text-[#94a3b8]" dir="auto">{r.summary}</span></span>
                  <span className="text-xs text-[#94a3b8]" dir="ltr">{Math.round(r.confidence * 100)}% · {fmtDateTime(r.at, ui)}</span>
                </li>
              ))}
            </ul>
          </section>
          <section className={card}>
            <h2 className="font-semibold">{t('hub.log.audit')}</h2>
            <ul className="mt-3 divide-y divide-[rgba(255,255,255,0.1)]">
              {audit.length === 0 && <li className="py-2 text-sm text-[#94a3b8]">{t('hub.log.noEvents')}</li>}
              {audit.map((a, i) => (
                <li key={i} className="py-2 text-xs" dir="ltr"><b className="text-[#a5b4fc]">{a.event}</b> <span className="text-[#94a3b8]">{a.at.slice(5, 16).replace('T', ' ')}</span><div className="mt-0.5 break-all text-[#cbd5e1]">{a.detail}</div></li>
              ))}
            </ul>
          </section>
          <section className={card}>
            <h2 className="font-semibold">{t('hub.log.server')}</h2>
            {rows === null && <p className="mt-3 text-sm text-[#94a3b8]">{t('hub.log.loading')}</p>}
            {rows && !connected && <p className="mt-3 text-sm text-[#fcd34d]">{t('hub.log.dbOff')}</p>}
            {rows && connected && rows.length === 0 && <p className="mt-3 text-sm text-[#94a3b8]">{t('hub.log.noReq')}</p>}
            <ul className="mt-3 divide-y divide-[rgba(255,255,255,0.1)]">
              {(rows ?? []).map((r, i) => (
                <li key={`${r.created_at}-${i}`} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                  <span>{['delivered', 'needs_human', 'received', 'parsing', 'processing', 'reviewing', 'failed'].includes(r.status) ? t(`hub.status.${r.status}` as 'hub.status.failed') : r.status} <span className="text-[#94a3b8]">{r.agent}</span></span>
                  <span className="text-xs text-[#94a3b8]" dir="ltr">{r.confidence != null ? `${Math.round(r.confidence * 100)}% · ` : ''}{r.created_at.slice(0, 16).replace('T', ' ')}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      {tab === 'clients' && (
        <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
          <section className={card}>
            <h2 className="font-semibold">{t('hub.cl.title')}</h2>
            {clients.length === 0 && <p className="mt-3 text-sm text-[#94a3b8]">{t('hub.cl.empty')}</p>}
            <ul className="mt-3 space-y-3">
              {clients.map((c) => {
                const n = runs.filter((r) => r.clientId === c.id).length;
                return (
                  <li key={c.id} className="rounded-lg border border-[rgba(255,255,255,0.1)] bg-[rgba(2,6,23,0.6)] p-4">
                    <div className="flex items-center justify-between gap-2"><b>{c.name}</b><span className="text-xs text-[#94a3b8]">{t('hub.cl.count', { n })}</span></div>
                    {c.note && <p className="mt-1 text-sm text-[#94a3b8]">{c.note}</p>}
                    <div className="mt-3 flex gap-2 text-xs">
                      <button className="rounded border border-[rgba(255,255,255,0.2)] px-3 py-1" onClick={() => { setEditing(c.id); setCName(c.name); setCNote(c.note); }}>{t('hub.cl.edit')}</button>
                      <button className="rounded border border-[rgba(255,255,255,0.2)] px-3 py-1" onClick={() => { setClientId(c.id); setTab('run'); }}>{t('hub.cl.newRun')}</button>
                      <button className="rounded border border-[rgba(239,68,68,0.4)] px-3 py-1 text-[#fca5a5]" onClick={() => delClient(c.id)}>{t('hub.cl.del')}</button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
          <section className={card}>
            <h2 className="font-semibold">{editing ? t('hub.cl.formEdit') : t('hub.cl.formNew')}</h2>
            <input className={`${fieldCls} mt-3`} value={cName} onChange={(e) => setCName(e.target.value)} placeholder={t('hub.cl.name')} />
            <textarea className={`${fieldCls} mt-3`} rows={3} value={cNote} onChange={(e) => setCNote(e.target.value)} placeholder={t('hub.cl.note')} />
            <button onClick={saveClient} disabled={!cName.trim()} className="mt-3 w-full rounded-lg py-2.5 font-bold text-[#020617] disabled:opacity-40" style={{ background: p.color }}>{editing ? t('hub.cl.saveEdit') : t('hub.cl.add')}</button>
            {editing && <button onClick={() => { setEditing(''); setCName(''); setCNote(''); }} className="mt-2 w-full text-sm text-[#94a3b8]">{t('hub.cl.cancel')}</button>}
            <p className="mt-3 text-xs leading-6 text-[#94a3b8]">{t('hub.cl.local')}</p>
          </section>
        </div>
      )}

      {tab === 'new' && (
        <section className={card}>
          <h2 className="font-semibold">{t('hub.new.title', { p: profName(p, ui) })}</h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {p.planned_agents.map((x) => (
              <li key={x} className="rounded-lg border border-dashed border-[rgba(255,255,255,0.25)] p-4">
                <b>{plannedName(x, ui)}</b><span className="mt-2 block text-xs text-[#94a3b8]">{t('hub.new.soon')}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
