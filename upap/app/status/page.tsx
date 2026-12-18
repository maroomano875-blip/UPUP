// صفحة حالة عامة: آخر الفحوصات الذاتية (أعداد ونتائج فقط، لا بيانات مستخدمين).
import { getDB } from '../../core/engine/db';
import { fmtDateTime } from '../../lib/fmtDate';

export const dynamic = 'force-dynamic';

type Row = { at: string; kind: string; ok: boolean; passed: number; failed: number };

export default async function Page() {
  let rows: Row[] = []; let err = false;
  try {
    const { data, error } = await getDB().from('health_checks').select('at,kind,ok,passed,failed').order('at', { ascending: false }).limit(14);
    if (error) err = true; else rows = (data ?? []) as Row[];
  } catch { err = true; }
  const last = rows[0];
  const allOk = rows.length > 0 && rows.slice(0, 2).every((r) => r.ok);
  return (
    <main dir="rtl" style={{ maxWidth: 640, margin: '0 auto', padding: '24px 16px', color: '#e2e8f0', background: '#0b1020', minHeight: '100vh', fontFamily: 'system-ui, sans-serif' }}>
      <h1 style={{ fontSize: 22, marginBottom: 8 }}>حالة النظام / System status</h1>
      <p style={{ color: allOk ? '#34d399' : '#f87171', marginBottom: 16 }}>
        {err ? 'تعذّر قراءة الفحوصات.' : !last ? 'لا فحوصات بعد (تعمل يومياً).' : allOk ? 'كل الفحوصات الأخيرة ناجحة ✓' : 'يوجد فحص فاشل — راجع التفاصيل ✗'}
      </p>
      <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 8 }}>
        {rows.map((r, i) => (
          <li key={i} style={{ padding: '10px 12px', border: '1px solid #1e293b', borderRadius: 10, background: '#0f172a' }}>
            <span style={{ color: r.ok ? '#34d399' : '#f87171' }}>{r.ok ? '✓' : '✗'}</span>{' '}
            {r.kind === 'golden' ? 'الفواتير الذهبية' : 'مزوّد الذكاء الاصطناعي'} — {r.passed} ناجح / {r.failed} فاشل —{' '}
            <span dir="ltr">{fmtDateTime(r.at, 'en')}</span>
          </li>
        ))}
      </ul>
    </main>
  );
}
