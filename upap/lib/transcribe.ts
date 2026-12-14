// التفريغ الصوتي: Groq Whisper أولاً ثم Cloudflare Whisper احتياطاً (كلاهما مجاني). لا نخزّن الصوت أبداً.
// الدوال النقية (كشف النوع، تنظيف المقاطع) مفصولة لتُختبر بدون شبكة.

export class TranscribeError extends Error {
  constructor(public code: 'bad_audio' | 'too_big' | 'no_speech' | 'unavailable', msg: string) { super(msg); }
}

// سقف الحجم يطابق حد جسم الطلب في Vercel (4.5MB) مع هامش
export const MAX_AUDIO_BYTES = 4_300_000;
export const MAX_TRANSCRIPT_CHARS = 20_000;

export type AudioKind = 'ogg' | 'mp3' | 'wav' | 'flac' | 'm4a' | 'webm';

// كشف النوع من محتوى الملف لا من امتداده (نفس مبدأ readUpload)
export function detectAudio(b: Buffer): AudioKind | null {
  if (b.length < 12) return null;
  const s4 = b.slice(0, 4).toString('latin1');
  if (s4 === 'OggS') return 'ogg';
  if (s4 === 'fLaC') return 'flac';
  if (s4 === 'RIFF' && b.slice(8, 12).toString('latin1') === 'WAVE') return 'wav';
  if (s4.startsWith('ID3') || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return 'mp3';
  if (b.slice(4, 8).toString('latin1') === 'ftyp') return 'm4a';
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'webm';
  return null;
}

const MIME: Record<AudioKind, string> = {
  ogg: 'audio/ogg', mp3: 'audio/mpeg', wav: 'audio/wav', flac: 'audio/flac', m4a: 'audio/mp4', webm: 'audio/webm',
};

// لغة Whisper: رمز من حرفين فقط (ar-SY → ar)، وإلا نتركه للكشف التلقائي
export function cleanSttLang(v: unknown): string | undefined {
  const m = /^([a-z]{2})(?:-[A-Za-z0-9]{2,4})?$/.exec(String(v ?? ''));
  return m ? m[1] : undefined;
}

export interface Segment { text?: string; no_speech_prob?: number; compression_ratio?: number; avg_logprob?: number }

// نسبة الحروف اللاتينية إلى (لاتينية + عربية) في نص
function latinShare(t: string): number {
  const lat = (t.match(/[A-Za-z\u00C0-\u024F]/g) || []).length;
  const ar = (t.match(/[\u0600-\u06FF]/g) || []).length;
  return lat + ar ? lat / (lat + ar) : 0;
}

// Whisper يهلوس عند الصمت/الضجيج (جمل من لغات أخرى أو تكرار): نُسقط المقاطع المشكوك فيها
// بمؤشرات النموذج نفسه، وبمخالفة اللغة المطلوبة، وبالتكرار، ثم نرفض النتيجة كلها إن كانت الثقة العامة ضعيفة.
export function keepSegments(segs: Segment[], lang?: string): string {
  const seen = new Set<string>();
  const kept: Segment[] = [];
  for (const s of segs) {
    const t = (s.text ?? '').trim();
    if (!t) continue;
    if ((s.no_speech_prob ?? 0) > 0.6 && (s.avg_logprob ?? 0) < -0.5) continue;
    if ((s.compression_ratio ?? 0) > 2.4) continue; // تكرار مرضي
    if (lang === 'ar' && latinShare(t) > 0.5) continue; // المطلوب عربية فجاء مقطع لاتيني = هلوسة غالباً
    const norm = t.replace(/[\s.,!?؟،]+/g, ' ').trim();
    if (norm.length >= 8) { if (seen.has(norm)) continue; seen.add(norm); }
    kept.push(s);
  }
  const lp = kept.map((s) => s.avg_logprob).filter((x): x is number => typeof x === 'number');
  if (lp.length && lp.reduce((a, b) => a + b, 0) / lp.length < -1.0) return ''; // عتبة Whisper نفسها للفشل
  return kept.map((s) => s.text!.trim()).join(' ').replace(/\s+/g, ' ').trim().slice(0, MAX_TRANSCRIPT_CHARS);
}

async function viaGroq(buf: Buffer, kind: AudioKind, lang?: string): Promise<string> {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error('no groq key');
  const fd = new FormData();
  fd.append('file', new Blob([new Uint8Array(buf)], { type: MIME[kind] }), `voice.${kind}`);
  fd.append('model', process.env.GROQ_STT_MODEL ?? 'whisper-large-v3-turbo');
  fd.append('response_format', 'verbose_json');
  fd.append('temperature', '0');
  if (lang) fd.append('language', lang);
  const r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: fd, signal: AbortSignal.timeout(60_000),
  });
  if (!r.ok) throw new Error('groq ' + r.status);
  const d = (await r.json()) as { text?: string; segments?: Segment[] };
  return Array.isArray(d.segments) ? keepSegments(d.segments, lang) : String(d.text ?? '').trim().slice(0, MAX_TRANSCRIPT_CHARS);
}

async function viaCloudflare(buf: Buffer, lang?: string): Promise<string> {
  const acc = process.env.CLOUDFLARE_ACCOUNT_ID, tok = process.env.CLOUDFLARE_API_TOKEN;
  if (!acc || !tok) throw new Error('no cf key');
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${acc}/ai/run/@cf/openai/whisper-large-v3-turbo`, {
    method: 'POST', headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ audio: buf.toString('base64'), ...(lang ? { language: lang } : {}) }), signal: AbortSignal.timeout(60_000),
  });
  if (!r.ok) throw new Error('cf ' + r.status);
  const d = (await r.json()) as { result?: { text?: string } };
  return String(d.result?.text ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_TRANSCRIPT_CHARS);
}

export async function transcribe(buf: Buffer, lang?: string): Promise<{ text: string; provider: string }> {
  if (buf.length > MAX_AUDIO_BYTES) throw new TranscribeError('too_big', 'too_big');
  const kind = detectAudio(buf);
  if (!kind) throw new TranscribeError('bad_audio', 'bad_audio');
  const tries: [string, () => Promise<string>][] = [['groq', () => viaGroq(buf, kind, lang)], ['cloudflare', () => viaCloudflare(buf, lang)]];
  let reached = false;
  for (const [name, fn] of tries) {
    try {
      const text = await fn();
      reached = true;
      if (text) return { text, provider: name };
    } catch (e) { console.error('[transcribe]', name, e instanceof Error ? e.message : e); }
  }
  throw reached ? new TranscribeError('no_speech', 'no_speech') : new TranscribeError('unavailable', 'unavailable');
}
