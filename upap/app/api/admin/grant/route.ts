// منح اشتراك يدوي (هدية/دفع خارجي/تعويض): للمشرف فقط، والعملية كلها في دالة SQL ذرّية. تُسجَّل في التدقيق.
import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '../../../../lib/adminGate';
import { hit } from '../../../../lib/rateLimit';
import { getDB } from '../../../../core/engine/db';
import { audit } from '../../../../core/engine/audit';
import { cleanGrant } from '../../../../lib/adminData';

export const dynamic = 'force-dynamic';
const KNOWN = ['invalid_plan', 'invalid_period', 'invalid_reason', 'user_in_office', 'no_office'];

export async function POST(req: NextRequest) {
  const a = await requireAdmin(req); if ('err' in a) return a.err;
  if (!hit(`grant:${a.user.id}`, 30, 3_600_000)) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return NextResponse.json({ error: 'bad_request' }, { status: 400 }); }
  const g = cleanGrant(b);
  if (!g) return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  const db = getDB();
  // البحث عن المستخدم بالبريد (قاعدة صغيرة: قراءة حتى 1000)
  const { data: list } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const target = (list?.users ?? []).find((u) => (u.email ?? '').toLowerCase() === g.email);
  if (!target) return NextResponse.json({ error: 'user_not_found' }, { status: 404 });
  const { data, error } = await db.rpc('admin_grant_plan', { p_user: target.id, p_plan: g.plan, p_period: g.period, p_reason: g.reason });
  if (error) {
    const m = KNOWN.find((k) => (error.message ?? '').includes(k));
    if (m) return NextResponse.json({ error: m }, { status: 409 });
    return NextResponse.json({ error: /admin_grant_plan/.test(error.message ?? '') ? 'not_ready' : 'unavailable' }, { status: 503 });
  }
  const row = (Array.isArray(data) ? data[0] : data) as { expires_at?: string; scope?: string } | null;
  await audit({ actor_id: a.user.id, action: 'subscription.activated', resource_type: 'user', resource_id: target.id, metadata: { manual: true, plan: g.plan, period: g.period, reason: g.reason, scope: row?.scope } });
  return NextResponse.json({ ok: true, expires_at: row?.expires_at ?? null, scope: row?.scope ?? null });
}
