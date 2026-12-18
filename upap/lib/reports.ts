// بلاغات الأخطاء: ملخص رقمي مختصر فقط (لا نص مستند). منطق صرف قابل للاختبار.
export const KINDS = ['wrong_number', 'missed_issue', 'false_alarm', 'other'] as const;
export type ReportKind = (typeof KINDS)[number];
export const MAX_SNAPSHOT_BYTES = 4000;

export const cleanKind = (x: unknown): ReportKind | null => (typeof x === 'string' && (KINDS as readonly string[]).includes(x) ? (x as ReportKind) : null);
export const cleanCountry = (x: unknown): string | null => (typeof x === 'string' && /^[A-Z]{2}$/.test(x) ? x : null);
export const cleanAgentSlug = (x: unknown): string | null => (typeof x === 'string' && /^[a-z0-9-]{2,60}$/.test(x) ? x : null);

export function cleanReportNote(x: unknown): string | null {
  if (typeof x !== 'string') return null;
  const s = x.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
  return s.length >= 3 ? s : null;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const lbl = (v: unknown): string => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 60);

// يُبقي فقط الحقول المسموحة: الثقة، صفوف فحص الأرقام (تسمية قصيرة + المعلن + المحسوب + هل تطابق)، حالة صفوف التواريخ، وعدد الملاحظات
export function sanitizeSnapshot(raw: unknown): Record<string, unknown> {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const checks = (Array.isArray(o.checks) ? o.checks : []).slice(0, 12).map((c) => {
    const r = (c ?? {}) as Record<string, unknown>;
    return { label: lbl(r.label), stated: num(r.stated), sum: num(r.sum), bad: r.bad === true };
  });
  const dates = (Array.isArray(o.dates) ? o.dates : []).slice(0, 8).map((d) => ({ label: lbl((d as Record<string, unknown>)?.label), bad: (d as Record<string, unknown>)?.bad === true }));
  const out = { conf: num(o.conf), issues: Math.max(0, Math.min(999, Math.round(num(o.issues) ?? 0))), checks, dates };
  return JSON.stringify(out).length > MAX_SNAPSHOT_BYTES ? { conf: out.conf, issues: out.issues, checks: [], dates: [] } : out;
}

export const isAdminEmail = (email: string, list: string | undefined): boolean =>
  !!email && (list ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean).includes(email.trim().toLowerCase());

// طلبات المهن: اسم المهنة (2-60) وملاحظة اختيارية. تنظيف صرف قابل للاختبار.
const strip = (x: string) => x.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
export function cleanProfession(x: unknown): string | null {
  if (typeof x !== 'string') return null;
  const s = strip(x).slice(0, 60);
  return s.length >= 2 ? s : null;
}
// مفتاح تجميع الطلبات المتشابهة (حروف صغيرة بلا مسافات زائدة)
export const professionKey = (s: string): string => strip(s).toLowerCase();
