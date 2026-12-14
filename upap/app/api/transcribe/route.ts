// تفريغ صوتي إلى نص. للمسجَّلين فقط، بحدود يومية. لا نخزّن الصوت؛ يُسجَّل في audit الحجم والمزوّد فقط.
import { NextRequest, NextResponse } from 'next/server';
import { extractBearer, verifyAccessUser } from '../../../lib/authGate';
import { hit } from '../../../lib/rateLimit';
import { transcribe, TranscribeError, cleanSttLang, MAX_AUDIO_BYTES } from '../../../lib/transcribe';
import { audit } from '../../../core/engine/audit';

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const token = extractBearer(req.headers.get('authorization'));
  const user = base && anon && token ? await verifyAccessUser(base, anon, token) : null;
  if (!user) return NextResponse.json({ error: 'auth_required' }, { status: 401 });

  if (!hit(`stt-min:${user.id}`, 4, 60_000)) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
  if (!hit(`stt-day:${user.id}`, Number(process.env.STT_USER_DAY) || 20, 24 * 3600 * 1000)) return NextResponse.json({ error: 'daily_limit' }, { status: 429 });

  let form: FormData;
  try { form = await req.formData(); } catch { return NextResponse.json({ error: 'bad_request' }, { status: 400 }); }
  const file = form.get('file');
  if (!file || typeof file === 'string') return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  if (file.size > MAX_AUDIO_BYTES) return NextResponse.json({ error: 'too_big' }, { status: 413 });

  try {
    const buf = Buffer.from(await file.arrayBuffer());
    const r = await transcribe(buf, cleanSttLang(form.get('language')));
    await audit({ actor_id: user.id, action: 'audio.transcribed', resource_type: 'audio', resource_id: 'transient', metadata: { bytes: buf.length, chars: r.text.length, provider: r.provider } });
    return NextResponse.json({ text: r.text });
  } catch (e) {
    if (e instanceof TranscribeError) {
      const status = e.code === 'unavailable' ? 503 : e.code === 'too_big' ? 413 : 422;
      return NextResponse.json({ error: e.code }, { status });
    }
    console.error('[transcribe route]', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  }
}
