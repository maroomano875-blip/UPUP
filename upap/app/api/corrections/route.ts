// تصحيحات المستخدم: عرض/إضافة/حذف (ملكه وحده). الكتابة بالخادم، والهوية من رمز الجلسة الموثَّق.
import { NextRequest, NextResponse } from 'next/server';
import { extractBearer, verifyAccessUser } from '../../../lib/authGate';
import { hit } from '../../../lib/rateLimit';
import { getDB } from '../../../core/engine/db';
import { audit } from '../../../core/engine/audit';
import { shareHint } from '../../../lib/sharedHints';
import { cleanAgent, cleanId, cleanNote, MAX_PER_AGENT } from '../../../lib/corrections';

async function who(req: NextRequest) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const token = extractBearer(req.headers.get('authorization'));
  return base && anon && token ? verifyAccessUser(base, anon, token) : null;
}
// الجدول غير منشأ بعد (لم يُشغَّل SQL)
const notReady = (e: { code?: string; message?: string } | null) => !!e && (e.code === '42P01' || /user_corrections/.test(e.message ?? ''));

export async function GET(req: NextRequest) {
  const user = await who(req);
  if (!user) return NextResponse.json({ error: 'auth_required' }, { status: 401 });
  const agent = cleanAgent(req.nextUrl.searchParams.get('agent'));
  if (!agent) return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  const { data, error } = await getDB().from('user_corrections').select('id,note,created_at')
    .eq('user_id', user.id).eq('agent_slug', agent).order('created_at', { ascending: false }).limit(MAX_PER_AGENT);
  if (error) return NextResponse.json({ error: notReady(error) ? 'not_ready' : 'unavailable' }, { status: 503 });
  return NextResponse.json({ items: data ?? [] });
}

export async function POST(req: NextRequest) {
  const user = await who(req);
  if (!user) return NextResponse.json({ error: 'auth_required' }, { status: 401 });
  if (!hit(`cor-min:${user.id}`, 10, 60_000)) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
  let body: { agent?: unknown; note?: unknown; country?: unknown; share?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'bad_request' }, { status: 400 }); }
  const agent = cleanAgent(body.agent); const note = cleanNote(body.note);
  const country = typeof body.country === 'string' && /^[A-Z]{2}$/.test(body.country) ? body.country : null;
  if (!agent || !note) return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  const db = getDB();
  const { count, error: ce } = await db.from('user_corrections').select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('agent_slug', agent);
  if (ce) return NextResponse.json({ error: notReady(ce) ? 'not_ready' : 'unavailable' }, { status: 503 });
  if ((count ?? 0) >= MAX_PER_AGENT) return NextResponse.json({ error: 'cap_reached' }, { status: 409 });
  const { data, error } = await db.from('user_corrections').insert({ user_id: user.id, agent_slug: agent, country, note }).select('id,note,created_at').single();
  if (error) return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  await audit({ actor_id: user.id, action: 'correction.saved', resource_type: 'user_correction', resource_id: String(data.id), metadata: { agent, chars: note.length }, country: country ?? undefined });
  // مشاركة اختيارية مجهولة الهوية (بلا user_id) — تنتظر موافقة المشرف
  let shared = false;
  if (body.share === true) {
    shared = await shareHint(agent, note);
    if (shared) await audit({ actor_id: user.id, action: 'hint.shared', resource_type: 'shared_hint', resource_id: agent, metadata: { agent, chars: note.length }, country: country ?? undefined });
  }
  return NextResponse.json({ item: data, shared });
}

export async function DELETE(req: NextRequest) {
  const user = await who(req);
  if (!user) return NextResponse.json({ error: 'auth_required' }, { status: 401 });
  const id = cleanId(req.nextUrl.searchParams.get('id'));
  if (!id) return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  const { error } = await getDB().from('user_corrections').delete().eq('id', id).eq('user_id', user.id);
  if (error) return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  await audit({ actor_id: user.id, action: 'correction.deleted', resource_type: 'user_correction', resource_id: id, metadata: {} });
  return NextResponse.json({ ok: true });
}
