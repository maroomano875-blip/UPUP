// تصدير نتيجة التحليل إلى جدول (CSV يفتحه Excel) — يعمل كلياً في المتصفح، بلا خادم ولا تكلفة.
// يحوّل أي مخرجات JSON إلى صفوف (المسار | القيمة) فيصلح لكل الوكلاء دون تخصيص.

export type Row = [string, string];

// تسطيح المخرجات: كائن/مصفوفة متداخلة → مسارات مقروءة مثل sections[2].title
export function flattenOutput(v: unknown, path = '', out: Row[] = []): Row[] {
  if (v === null || v === undefined || v === '') return out;
  if (Array.isArray(v)) {
    v.forEach((x, i) => flattenOutput(x, `${path}[${i + 1}]`, out));
  } else if (typeof v === 'object') {
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) flattenOutput(x, path ? `${path}.${k}` : k, out);
  } else {
    out.push([path, String(v)]);
  }
  return out;
}

// حماية من حقن الصيغ في Excel: خلية تبدأ بـ = + - @ تُسبق بفاصلة عليا
const cell = (s: string): string => {
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};

export function toCsv(data: { output?: unknown; confidence_score?: number; warnings?: string[] }): string {
  const rows: Row[] = [];
  if (typeof data.confidence_score === 'number') rows.push(['confidence', `${Math.round(data.confidence_score * 100)}%`]);
  (data.warnings ?? []).forEach((w, i) => rows.push([`warnings[${i + 1}]`, w]));
  flattenOutput(data.output, '', rows);
  // BOM ليعرض Excel العربية صحيحة
  return '﻿' + rows.map(([k, v]) => `${cell(k)},${cell(v)}`).join('\r\n');
}

export function downloadCsv(csv: string, name: string): void {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
