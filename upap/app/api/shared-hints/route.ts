// قائمة التلميحات المشتركة للمشرف: عرض المعلّقة والموافقة/الرفض. للمشرف فقط (ADMIN_EMAILS) والهوية من رمز موثَّق.
import { NextRequest, NextResponse } from 'next/server';
import { extractBearer, verifyAccessUser } from '../../../lib/authGate';
import { getDB } from '../../../core/engine/db';
import { audit } from '../../../core/engine/audit';
import { cleanId } from '../../../lib/corrections';
import { isAdminEmail } from '../../../lib/reports';

async function admin(req: NextRequest) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const token = extractBearer(req.headers.get('authorization'));
  const u = base && anon && token ? await verifyAccessUser(base, anon, token) : null;
  if (!u) return { err: NextResponse.json({ error: 'auth_required' }, { status: 401 }) };
  if (!isAdminEmail(u.email, process.env.ADMIN_EMAILS)) return { err: NextResponse.json({ error: 'forbidden' }, { status: 403 }) };
  return { user: u };
}
const notReady = (e: { code?: string; message?: string } | null) => !!e && (e.code === '42P01' || /shared_hints/.test(e.message ?? ''));

export async function GET(req: NextRequest) {
  const a = await admin(req); if (a.err) return a.err;
  const { data, error } = await getDB().from('shared_hints').select('id,agent_slug,note,votes,status,created_at')
    .in('status', ['pending', 'approved']).order('status', { ascending: true }).order('votes', { ascending: false }).limit(100);
  if (error) return NextResponse.json({ error: notReady(error) ? 'not_ready' : 'unavailable' }, { status: 503 });
  return NextResponse.json({ items: data ?? [] });
}

export async function PATCH(req: NextRequest) {
  const a = await admin(req); if (a.err) return a.err;
  let body: { id?: unknown; status?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'bad_request' }, { status: 400 }); }
  const id = cleanId(body.id);
  const status = body.status === 'approved' || body.status === 'rejected' ? body.status : null;
  if (!id || !status) return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  const { error } = await getDB().from('shared_hints').update({ status }).eq('id', id);
  if (error) return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  await audit({ actor_id: a.user!.id, action: 'hint.reviewed', resource_type: 'shared_hint', resource_id: id, metadata: { status } });
  return NextResponse.json({ ok: true });
}
