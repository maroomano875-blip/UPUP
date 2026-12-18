// تنسيق التواريخ للعرض: أرقام لاتينية واتجاه LTR معزول، فلا تنقلب داخل واجهة إنجليزية أو فرنسية (كانت تظهر «232027/12/»)
const isolate = (s: string) => `\u2066${s}\u2069`;
function toDate(v: unknown): Date | null {
  const d = v instanceof Date ? v : new Date(String(v ?? ''));
  return Number.isNaN(d.getTime()) ? null : d;
}
// يوم بصيغة YYYY-MM-DD (لا لبس فيها بين يوم/شهر)
export function fmtDate(v: unknown): string {
  const d = toDate(v);
  return d ? isolate(new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)) : '';
}
// تاريخ ووقت بلغة الواجهة لكن بأرقام لاتينية
export function fmtDateTime(v: unknown, lang = 'en'): string {
  const d = toDate(v);
  if (!d) return '';
  let s: string;
  try { s = new Intl.DateTimeFormat(`${lang}-u-nu-latn`, { dateStyle: 'medium', timeStyle: 'short' }).format(d); }
  catch { s = new Intl.DateTimeFormat('en-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' }).format(d); }
  return isolate(s);
}
