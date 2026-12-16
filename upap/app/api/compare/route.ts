// مقارنة نتيجتي تحليل. للمسجَّلين فقط، بحدود يومية منفصلة (التحليل الثاني نفسه يُخصم من الحصة في مساره المعتاد).
import { NextRequest, NextResponse } from 'next/server';
import { extractBearer, verifyAccessUser } from '../../../lib/authGate';
import { hit } from '../../../lib/rateLimit';
import { generateResponse } from '../../../core/engine/ai';
import { unwrapText } from '../../../lib/unwrapText';
import { audit } from '../../../core/engine/audit';
import { compareSystem, sideContext } from '../../../lib/compare';

export const maxDuration = 60;
const LANGS: Record<string, string> = { ar: 'العربية', en: 'English', fr: 'Français' };
const isObj = (x: unknown): x is object => !!x && typeof x === 'object';

export async function POST(req: NextRequest) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const token = extractBearer(req.headers.get('authorization'));
  const user = base && anon && token ? await verifyAccessUser(base, anon, token) : null;
  if (!user) return NextResponse.json({ error: 'auth_required' }, { status: 401 });

  if (!hit(`cmp-min:${user.id}`, 3, 60_000)) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
  if (!hit(`cmp-day:${user.id}`, Number(process.env.COMPARE_USER_DAY) || 10, 24 * 3600 * 1000)) return NextResponse.json({ error: 'daily_limit' }, { status: 429 });

  let body: { a?: unknown; b?: unknown; lang?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'bad_request' }, { status: 400 }); }
  if (!isObj(body.a) || !isObj(body.b)) return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  const langName = LANGS[String(body.lang)] ?? LANGS.ar;

  const userText = `المستند أ — نتيجة التحليل:\n${sideContext(body.a)}\n\nالمستند ب — نتيجة التحليل:\n${sideContext(body.b)}`;
  try {
    const r = await generateResponse({ systemPrompt: compareSystem(langName), userText, temperature: 0.2, plainText: true, maxTokens: 1100 });
    const answer = unwrapText(r.text).slice(0, 5000);
    if (!answer) return NextResponse.json({ error: 'unavailable' }, { status: 503 });
    await audit({ actor_id: user.id, action: 'documents.compared', resource_type: 'analysis', resource_id: 'transient', metadata: { a_chars: sideContext(body.a).length, b_chars: sideContext(body.b).length, out_chars: answer.length, provider: r.provider } });
    return NextResponse.json({ answer });
  } catch (e) {
    console.error('[compare route]', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  }
}
