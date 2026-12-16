// أسئلة متابعة على نتيجة تحليل. للمسجَّلين فقط، بحدود يومية منفصلة عن حصة التحليلات.
import { NextRequest, NextResponse } from 'next/server';
import { extractBearer, verifyAccessUser } from '../../../lib/authGate';
import { hit } from '../../../lib/rateLimit';
import { generateResponse } from '../../../core/engine/ai';
import { unwrapText } from '../../../lib/unwrapText';
import { audit } from '../../../core/engine/audit';
import { buildContext, cleanTurns, followupSystem, MAX_Q_CHARS } from '../../../lib/followup';

export const maxDuration = 60;
const LANGS: Record<string, string> = { ar: 'العربية', en: 'English', fr: 'Français' };

export async function POST(req: NextRequest) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const token = extractBearer(req.headers.get('authorization'));
  const user = base && anon && token ? await verifyAccessUser(base, anon, token) : null;
  if (!user) return NextResponse.json({ error: 'auth_required' }, { status: 401 });

  if (!hit(`fu-min:${user.id}`, 5, 60_000)) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
  if (!hit(`fu-day:${user.id}`, Number(process.env.FOLLOWUP_USER_DAY) || 15, 24 * 3600 * 1000)) return NextResponse.json({ error: 'daily_limit' }, { status: 429 });

  let body: { question?: unknown; output?: unknown; history?: unknown; lang?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'bad_request' }, { status: 400 }); }
  const question = typeof body.question === 'string' ? body.question.trim().slice(0, MAX_Q_CHARS) : '';
  if (question.length < 2 || !body.output || typeof body.output !== 'object') return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  const langName = LANGS[String(body.lang)] ?? LANGS.ar;

  const history = cleanTurns(body.history).map((h) => `س: ${h.q}\nج: ${h.a}`).join('\n\n');
  const userText = `نتيجة التحليل (JSON):\n${buildContext(body.output)}\n\n${history ? `الحوار السابق:\n${history}\n\n` : ''}سؤال المستخدم: ${question}`;
  try {
    const r = await generateResponse({ systemPrompt: followupSystem(langName), userText, temperature: 0.2, plainText: true, maxTokens: 700 });
    const answer = unwrapText(r.text).slice(0, 3000);
    if (!answer) return NextResponse.json({ error: 'unavailable' }, { status: 503 });
    await audit({ actor_id: user.id, action: 'followup.asked', resource_type: 'analysis', resource_id: 'transient', metadata: { q_chars: question.length, a_chars: answer.length, provider: r.provider } });
    return NextResponse.json({ answer });
  } catch (e) {
    console.error('[followup route]', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  }
}
