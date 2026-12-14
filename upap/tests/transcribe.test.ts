import test from 'node:test';
import assert from 'node:assert/strict';
import { detectAudio, cleanSttLang, keepSegments, transcribe, TranscribeError, MAX_AUDIO_BYTES } from '../lib/transcribe';

const pad = (head: number[] | string, total = 64) => {
  const h = typeof head === 'string' ? Buffer.from(head, 'latin1') : Buffer.from(head);
  return Buffer.concat([h, Buffer.alloc(Math.max(0, total - h.length))]);
};

test('كشف نوع الصوت من المحتوى', () => {
  assert.equal(detectAudio(pad('OggS')), 'ogg');
  assert.equal(detectAudio(pad('fLaC')), 'flac');
  assert.equal(detectAudio(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVE'), Buffer.alloc(20)])), 'wav');
  assert.equal(detectAudio(pad('ID3')), 'mp3');
  assert.equal(detectAudio(pad([0xff, 0xfb, 0x90])), 'mp3');
  assert.equal(detectAudio(Buffer.concat([Buffer.alloc(4), Buffer.from('ftypM4A '), Buffer.alloc(20)])), 'm4a');
  assert.equal(detectAudio(pad([0x1a, 0x45, 0xdf, 0xa3])), 'webm');
});

test('يرفض ما ليس صوتاً (PDF، نص، exe، فارغ)', () => {
  assert.equal(detectAudio(pad('%PDF-1.7')), null);
  assert.equal(detectAudio(pad('MZ')), null);
  assert.equal(detectAudio(Buffer.from('hello world, plain text file')), null);
  assert.equal(detectAudio(Buffer.alloc(3)), null);
});

test('رمز اللغة', () => {
  assert.equal(cleanSttLang('ar-SY'), 'ar');
  assert.equal(cleanSttLang('en'), 'en');
  assert.equal(cleanSttLang('xx; DROP'), undefined);
  assert.equal(cleanSttLang(null), undefined);
});

test('تنظيف المقاطع: يُسقط الهلوسة والتكرار المرضي ويُبقي الكلام', () => {
  const t = keepSegments([
    { text: ' مرحبا بكم ', no_speech_prob: 0.01, avg_logprob: -0.2 },
    { text: 'شكراً للمشاهدة', no_speech_prob: 0.9, avg_logprob: -1.2 },
    { text: 'لا لا لا لا لا لا لا لا', compression_ratio: 3.5 },
    { text: '   ' },
    { text: 'الفاتورة رقم 12', no_speech_prob: 0.1 },
  ]);
  assert.equal(t, 'مرحبا بكم الفاتورة رقم 12');
  assert.equal(keepSegments([{ text: 'x', no_speech_prob: 0.99, avg_logprob: -2 }]), '');
});

test('transcribe: يرفض الكبير وغير الصوتي قبل أي استدعاء شبكة', async () => {
  await assert.rejects(transcribe(Buffer.alloc(MAX_AUDIO_BYTES + 1)), (e: unknown) => e instanceof TranscribeError && e.code === 'too_big');
  await assert.rejects(transcribe(pad('%PDF-1.7')), (e: unknown) => e instanceof TranscribeError && e.code === 'bad_audio');
});

test('transcribe: بلا مفاتيح مزوّدين → unavailable', async () => {
  const k = [process.env.GROQ_API_KEY, process.env.CLOUDFLARE_ACCOUNT_ID, process.env.CLOUDFLARE_API_TOKEN];
  delete process.env.GROQ_API_KEY; delete process.env.CLOUDFLARE_ACCOUNT_ID; delete process.env.CLOUDFLARE_API_TOKEN;
  try {
    await assert.rejects(transcribe(pad('OggS')), (e: unknown) => e instanceof TranscribeError && e.code === 'unavailable');
  } finally {
    if (k[0]) process.env.GROQ_API_KEY = k[0];
    if (k[1]) process.env.CLOUDFLARE_ACCOUNT_ID = k[1];
    if (k[2]) process.env.CLOUDFLARE_API_TOKEN = k[2];
  }
});

test('هلوسة Whisper: مقاطع لاتينية مع لغة عربية، وتكرار، وثقة ضعيفة', () => {
  assert.equal(keepSegments([
    { text: '50 Languages', avg_logprob: -0.3 },
    { text: 'Você é da Europa?', avg_logprob: -0.4 },
  ], 'ar'), '');
  assert.equal(keepSegments([
    { text: 'هل أنت من أمريكا؟', avg_logprob: -0.3 },
    { text: 'هل أنت من أمريكا؟', avg_logprob: -0.3 },
    { text: 'هل أنت من أمريكا؟', avg_logprob: -0.3 },
  ], 'ar'), 'هل أنت من أمريكا؟');
  assert.equal(keepSegments([{ text: 'كلام عربي طويل بما يكفي', avg_logprob: -1.4 }], 'ar'), '');
  // اسم علامة لاتيني داخل جملة عربية يبقى
  assert.equal(keepSegments([{ text: 'اشترى العميل جهاز iPhone بسعر مئة دولار', avg_logprob: -0.3 }], 'ar'), 'اشترى العميل جهاز iPhone بسعر مئة دولار');
  // بلا لغة محددة: لا نسقط اللاتيني
  assert.equal(keepSegments([{ text: 'Invoice number 125', avg_logprob: -0.2 }]), 'Invoice number 125');
});
