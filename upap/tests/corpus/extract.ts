// يختبر قراءة الملفات (PDF/DOCX/TXT/صورة) حتمياً: هل تظهر الرموز المطلوبة في النص المستخرج؟
// الاستعمال: npx tsx tests/corpus/extract.ts <مجلد_الوثائق>
import { readFileSync } from "node:fs";
import { readUpload } from "../../lib/readUpload";

type M = { file: string; profession: string; lang: string; kind: string; level: string; variant: string; must: string[]; flaw_text: string | null };
const dir = process.argv[2];
const manifest: M[] = JSON.parse(readFileSync(`${dir}/manifest.json`, "utf8"));
const norm = (s: string) => s.replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x660)).replace(/[\s,.\u066C\u066B]/g, "");

(async () => {
  const dateFlips: string[] = []; let ok = 0; const bad: string[] = [];
  for (const m of manifest) {
    try {
      const r = await readUpload(readFileSync(`${dir}/${m.file}`), m.file);
      if (r.imageBase64 && m.kind === "image") { ok++; continue; } // الصور تُقرأ بالنموذج لا نصياً
      const t = norm(r.text);
      // في النسخ المعيبة يُستبدل سطر عمداً، فنتحقق من أرقام السطر المعيب نفسه بدل الرموز المطلوبة
      const need = m.variant === "flawed" && m.flaw_text ? (m.flaw_text.match(/\d+/g) ?? []) : m.must;
      const rev = (x: string) => /^\d{4}-\d{2}-\d{2}$/.test(x) ? x.split("-").reverse().join("-") : x;
      const miss = need.filter((x) => { const n = norm(x.replace(/%/g, "")); return !t.includes(n) && !t.includes(norm(rev(x))); });
      if (m.lang === "ar" && m.must.some((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)) && !t.includes(norm(m.must.find((x) => /^\d{4}-/.test(x))!))) dateFlips.push(m.file);
      if (miss.length) bad.push(`${m.file}: ناقص ${miss.join(",")} (kind=${r.kind}, len=${r.text.length})`); else ok++;
    } catch (e) { bad.push(`${m.file}: خطأ ${(e as Error).message}`); }
  }
  if (dateFlips.length) console.log("تنبيه: ترتيب التاريخ ينعكس في استخراج PDF العربي:", dateFlips.join(", "));
  console.log(`OK ${ok}/${manifest.length}`); bad.forEach((b) => console.log("FAIL", b));
  process.exit(bad.length ? 1 : 0);
})();
