// تعقيم ملفات Office (docx/xlsx) قبل تسليمها لأي مفسِّر: «نزع السلاح وإعادة البناء».
// لا نثق بأي رقم في رؤوس الأرشيف (المهاجم يكذب فيها). نفكّ الضغط بأنفسنا بسقف صارم على البايتات الفعلية،
// ونتحقق من تطابق الحجم والـCRC والأسماء بين الرأس المحلي والدليل المركزي، ثم نبني أرشيفاً نظيفاً جديداً
// (بلا ضغط) من المحتوى المتحقَّق منه فقط. المفسِّر لاحقاً لا يرى إلا أرشيفنا، فلا اختلاف في التفسير ولا قنابل.
import { inflateRawSync } from 'zlib';

export class UnsafeUploadError extends Error {
  constructor(public code: 'too_large' | 'malformed' | 'macro' | 'unsupported', message: string) { super(message); }
}

export const ZIP_LIMITS = { maxEntries: 1000, maxEntryBytes: 40 * 1024 * 1024, maxTotalBytes: 60 * 1024 * 1024 };

const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(b: Uint8Array): number { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

const bad = (m: string) => new UnsafeUploadError('malformed', m);
const DROP_EXT = /\.(exe|dll|js|vbs|bat|cmd|ps1|scr|jar|zip|7z|rar|gz|msi|com|lnk)$/i;
const DROP_DIR = /(^|\/)(embeddings|activex|ole)\//i;

export type CleanEntry = { name: string; data: Buffer };

export function sanitizeOoxml(buf: Buffer, lim = ZIP_LIMITS): { buffer: Buffer; kind: 'docx' | 'xlsx'; dropped: number } {
  if (buf.length < 22) throw bad('zip_short');
  // نهاية الدليل المركزي (EOCD)
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw bad('no_eocd');
  const total = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOff = buf.readUInt32LE(eocd + 16);
  if (total === 0xffff || cdOff === 0xffffffff || cdSize === 0xffffffff) throw new UnsafeUploadError('unsupported', 'zip64');
  if (total === 0 || total > lim.maxEntries) throw new UnsafeUploadError('too_large', 'entries');
  if (cdOff + cdSize > eocd) throw bad('cd_range');

  const seen = new Set<string>();
  const ranges: [number, number][] = [];
  const out: CleanEntry[] = [];
  let sum = 0, dropped = 0, pos = cdOff;
  for (let n = 0; n < total; n++) {
    if (pos + 46 > cdOff + cdSize || buf.readUInt32LE(pos) !== 0x02014b50) throw bad('cd_entry');
    const flags = buf.readUInt16LE(pos + 8), method = buf.readUInt16LE(pos + 10);
    const crc = buf.readUInt32LE(pos + 16), cSize = buf.readUInt32LE(pos + 20), uSize = buf.readUInt32LE(pos + 24);
    const nl = buf.readUInt16LE(pos + 28), el = buf.readUInt16LE(pos + 30), cl = buf.readUInt16LE(pos + 32);
    const lOff = buf.readUInt32LE(pos + 42);
    if (pos + 46 + nl + el + cl > cdOff + cdSize) throw bad('cd_len');
    const name = buf.toString('utf8', pos + 46, pos + 46 + nl);
    pos += 46 + nl + el + cl;

    if (flags & 1) throw new UnsafeUploadError('unsupported', 'encrypted');
    if (method !== 0 && method !== 8) throw new UnsafeUploadError('unsupported', 'method');
    if (!name || name.includes('\0') || name.includes('\\') || name.startsWith('/') || /(^|\/)\.\.(\/|$)/.test(name) || /^[a-z]:/i.test(name)) throw bad('bad_name');
    const key = name.toLowerCase();
    if (seen.has(key)) throw bad('dup_name'); // أسماء مكررة = هجوم اختلاف التفسير
    seen.add(key);
    if (name.endsWith('/')) continue; // مجلد

    if (/(^|\/)vbaproject\.bin$/i.test(name)) throw new UnsafeUploadError('macro', 'macro');
    // رأس محلي متسق مع الدليل
    if (lOff + 30 > buf.length || buf.readUInt32LE(lOff) !== 0x04034b50) throw bad('local_sig');
    const lnl = buf.readUInt16LE(lOff + 26), lel = buf.readUInt16LE(lOff + 28);
    if (buf.toString('utf8', lOff + 30, lOff + 30 + lnl) !== name) throw bad('name_mismatch');
    const start = lOff + 30 + lnl + lel, end = start + cSize;
    if (end > buf.length || end > eocd) throw bad('data_range');
    ranges.push([lOff, end]);

    if (DROP_EXT.test(name) || DROP_DIR.test(name)) { dropped++; continue; }
    // فكّ بسقف صارم على الناتج الفعلي (لا على الأرقام المُعلنة)
    const room = Math.min(lim.maxEntryBytes, lim.maxTotalBytes - sum);
    const raw = buf.subarray(start, end);
    let data: Buffer;
    if (method === 0) { if (raw.length > room) throw new UnsafeUploadError('too_large', 'entry'); data = Buffer.from(raw); }
    else {
      try { data = inflateRawSync(raw, { maxOutputLength: room + 1 }); }
      catch (e) { throw (e as { code?: string }).code === 'ERR_BUFFER_TOO_LARGE' || e instanceof RangeError ? new UnsafeUploadError('too_large', 'inflate') : bad('inflate'); }
      if (data.length > room) throw new UnsafeUploadError('too_large', 'entry');
    }
    if (data.length !== uSize) throw bad('size_lie');
    if (crc32(data) !== crc) throw bad('crc_lie');
    sum += data.length;
    if (sum > lim.maxTotalBytes) throw new UnsafeUploadError('too_large', 'total');
    out.push({ name, data });
  }
  // تداخل نطاقات البيانات (قنابل التداخل)
  ranges.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < ranges.length; i++) if (ranges[i][0] < ranges[i - 1][1]) throw bad('overlap');

  const names = new Set(out.map((e) => e.name));
  const kind = names.has('xl/workbook.xml') ? 'xlsx' : names.has('word/document.xml') ? 'docx' : null;
  if (!kind) throw new UnsafeUploadError('unsupported', 'not_ooxml');
  return { buffer: writeStoredZip(out), kind, dropped };
}

// أرشيف نظيف بلا ضغط: أحجام وCRC حقيقية، بلا حقول إضافية
export function writeStoredZip(entries: CleanEntry[]): Buffer {
  const parts: Buffer[] = [], cd: Buffer[] = [];
  let off = 0;
  for (const e of entries) {
    const nm = Buffer.from(e.name, 'utf8'), crc = crc32(e.data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(e.data.length, 18); lh.writeUInt32LE(e.data.length, 22); lh.writeUInt16LE(nm.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(e.data.length, 20); ch.writeUInt32LE(e.data.length, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt32LE(off, 42);
    parts.push(lh, nm, e.data); cd.push(Buffer.concat([ch, nm]));
    off += 30 + nm.length + e.data.length;
  }
  const cdBuf = Buffer.concat(cd);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cdBuf.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cdBuf, end]);
}
