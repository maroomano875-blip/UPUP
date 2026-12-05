import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'zlib';
import { sanitizeOoxml, crc32, UnsafeUploadError, writeStoredZip } from '../lib/safeZip';
import { readUpload, UnreadableFileError } from '../lib/readUpload';

type Raw = { name: string; comp: Buffer; method?: number; crc: number; cSize?: number; uSize: number; flags?: number; localName?: string };
// بناء أرشيف خام يسمح بالكذب في الرؤوس (يحاكي المهاجم)
function rawZip(es: Raw[]): Buffer {
  const parts: Buffer[] = [], cd: Buffer[] = []; let off = 0;
  for (const e of es) {
    const ln = Buffer.from(e.localName ?? e.name), nm = Buffer.from(e.name), cs = e.cSize ?? e.comp.length;
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(e.method ?? 8, 8); lh.writeUInt32LE(e.crc, 14); lh.writeUInt32LE(cs, 18); lh.writeUInt32LE(e.uSize, 22); lh.writeUInt16LE(ln.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(e.flags ?? 0, 8); ch.writeUInt16LE(e.method ?? 8, 10); ch.writeUInt32LE(e.crc, 16); ch.writeUInt32LE(cs, 20); ch.writeUInt32LE(e.uSize, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt32LE(off, 42);
    parts.push(lh, ln, e.comp); cd.push(Buffer.concat([ch, nm])); off += 30 + ln.length + e.comp.length;
  }
  const cdb = Buffer.concat(cd), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(es.length, 8); end.writeUInt16LE(es.length, 10); end.writeUInt32LE(cdb.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cdb, end]);
}
const ent = (name: string, text: string | Buffer): Raw => { const d = Buffer.from(text); return { name, comp: deflateRawSync(d), crc: crc32(d), uSize: d.length }; };
const docx = () => rawZip([ent('[Content_Types].xml', '<Types/>'), ent('word/document.xml', '<w:document/>')]);
const code = (f: () => unknown) => { try { f(); } catch (e) { return (e as UnsafeUploadError).code; } return 'ok'; };

test('docx سليم يمر ويُعاد بناؤه', () => {
  const r = sanitizeOoxml(docx());
  assert.equal(r.kind, 'docx');
  assert.ok(r.buffer.length > 0);
  assert.equal(sanitizeOoxml(r.buffer).kind, 'docx'); // الأرشيف النظيف يمر بدوره
});
test('قنبلة zip: ملف صغير يتضخم لمئات الميغابايت يُرفض بسقف الناتج الفعلي', () => {
  const big = Buffer.alloc(200 * 1024 * 1024); // أصفار تُضغط لحجم صغير جداً
  const c = deflateRawSync(big);
  assert.ok(c.length < 1_000_000);
  const z = rawZip([ent('word/document.xml', '<x/>'), { name: 'word/media/bomb.bin2', comp: c, crc: 0, uSize: 10 }]);
  assert.equal(code(() => sanitizeOoxml(z)), 'too_large');
});
test('كذب الحجم في الرأس يُرفض (حتى لو الرأس يدّعي حجماً صغيراً)', () => {
  const d = Buffer.alloc(5000, 65);
  const z = rawZip([ent('word/document.xml', '<x/>'), { name: 'a.xml', comp: deflateRawSync(d), crc: crc32(d), uSize: 10 }]);
  assert.equal(code(() => sanitizeOoxml(z)), 'malformed');
});
test('CRC مزيّف يُرفض', () => {
  const d = Buffer.from('hello');
  const z = rawZip([ent('word/document.xml', '<x/>'), { name: 'a.xml', comp: deflateRawSync(d), crc: 123, uSize: d.length }]);
  assert.equal(code(() => sanitizeOoxml(z)), 'malformed');
});
test('اختلاف الاسم بين الرأس المحلي والمركزي يُرفض', () => {
  const e = ent('word/document.xml', '<x/>');
  assert.equal(code(() => sanitizeOoxml(rawZip([{ ...e, localName: 'word/other.xml' }]))), 'malformed');
});
test('أسماء مكررة ومسارات خطرة تُرفض', () => {
  assert.equal(code(() => sanitizeOoxml(rawZip([ent('word/document.xml', 'a'), ent('WORD/document.xml', 'b')]))), 'malformed');
  assert.equal(code(() => sanitizeOoxml(rawZip([ent('word/document.xml', 'a'), ent('../evil.xml', 'b')]))), 'malformed');
  assert.equal(code(() => sanitizeOoxml(rawZip([ent('word/document.xml', 'a'), ent('/abs.xml', 'b')]))), 'malformed');
});
test('تشفير وماكرو وغير OOXML', () => {
  assert.equal(code(() => sanitizeOoxml(rawZip([{ ...ent('word/document.xml', 'a'), flags: 1 }]))), 'unsupported');
  assert.equal(code(() => sanitizeOoxml(rawZip([ent('word/document.xml', 'a'), ent('word/vbaProject.bin', 'x')]))), 'macro');
  assert.equal(code(() => sanitizeOoxml(rawZip([ent('readme.txt', 'a')]))), 'unsupported');
});
test('تداخل بيانات الإدخالات يُرفض', () => {
  const a = ent('word/document.xml', '<x/>');
  const z = rawZip([a, ent('b.xml', 'bbbbbbbbbb')]);
  // نجعل الإدخال الثاني يشير لبداية الأول عبر تعديل إزاحته المحلية في الدليل المركزي
  const cdOff = z.readUInt32LE(z.length - 6);
  const second = cdOff + 46 + 'word/document.xml'.length;
  z.writeUInt32LE(0, second + 42);
  assert.equal(code(() => sanitizeOoxml(z)), 'malformed');
});
test('الملفات المنفِّذة والمضمَّنة تُسقَط بصمت', () => {
  const r = sanitizeOoxml(rawZip([ent('word/document.xml', 'a'), ent('word/embeddings/o.bin', 'zzz'), ent('x.exe', 'MZ')]));
  assert.equal(r.dropped, 2);
});
test('readUpload: xlsm بالاسم مرفوض، وقنبلة docx برسالة واضحة', async () => {
  await assert.rejects(readUpload(docx(), 'a.xlsm'), UnreadableFileError);
  const c = deflateRawSync(Buffer.alloc(120 * 1024 * 1024));
  const bomb = rawZip([ent('word/document.xml', '<x/>'), { name: 'big.xml', comp: c, crc: 0, uSize: 1 }]);
  await assert.rejects(readUpload(bomb, 'a.docx'), /كبير جداً بعد فك/);
});
test('writeStoredZip يعيد نفس المحتوى', () => {
  const z = writeStoredZip([{ name: 'word/document.xml', data: Buffer.from('<d/>') }]);
  assert.equal(sanitizeOoxml(z).kind, 'docx');
});
