// صياغة مسودة بناءً على نتيجة تحليل. للمسجَّلين فقط، بحد يومي منفصل. لا نخزّن نص المسودة؛ يُسجَّل في التدقيق النوع والأحجام فقط.
import { NextRequest, NextResponse } from 'next/server';
import { extractBearer, verifyAccessUser } from '../../../lib/authGate';
import { hit } from '../../../lib/rateLimit';
import { generateResponse } from '../../../core/engine/ai';
import { unwrapText } from '../../../lib/unwrapText';
import { audit } from '../../../core/engine/audit';
import { cleanKind, draftContext, draftSystem, MAX_NOTE } from '../../../lib/draft';

export const maxDuration = 60;
const LANGS: Record<string, string> = { ar: 'العربية', en: 'English', fr: 'Français' };

export async function POST(req: NextRequest) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const token = extractBearer(req.headers.get('authorization'));
  const user = base && anon && token ? await verifyAccessUser(base, anon, token) : null;
  if (!user) return NextResponse.json({ error: 'auth_required' }, { status: 401 });

  if (!hit(`dr-min:${user.id}`, 3, 60_000)) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
  if (!hit(`dr-day:${user.id}`, Number(process.env.DRAFT_USER_DAY) || 10, 24 * 3600 * 1000)) return NextResponse.json({ error: 'daily_limit' }, { status: 429 });

  let body: { kind?: unknown; output?: unknown; note?: unknown; lang?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'bad_request' }, { status: 400 }); }
  if (!body.output || typeof body.output !== 'object') return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  const kind = cleanKind(body.kind);
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, MAX_NOTE) : '';
  const langName = LANGS[String(body.lang)] ?? LANGS.ar;

  const ctx = draftContext(body.output);
  const userText = `نتيجة التحليل (JSON):\n${ctx}${note ? `\n\nتوجيه إضافي من المستخدم: ${note}` : ''}`;
  try {
    const r = await generateResponse({ systemPrompt: draftSystem(kind, langName), userText, temperature: 0.4, plainText: true, maxTokens: 1200 });
    const draft = unwrapText(r.text).slice(0, 6000);
    if (!draft) return NextResponse.json({ error: 'unavailable' }, { status: 503 });
    await audit({ actor_id: user.id, action: 'draft.generated', resource_type: 'analysis', resource_id: 'transient', metadata: { kind, in_chars: ctx.length, out_chars: draft.length, provider: r.provider } });
    return NextResponse.json({ draft });
  } catch (e) {
    console.error('[draft route]', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  }
}
