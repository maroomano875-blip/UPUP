// بيانات لوحة المشرف حسب التبويب: ?tab=overview|users|usage|audit. للمشرف فقط (ADMIN_EMAILS). قراءة فقط.
import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin, isAdminRequest } from '../../../lib/adminGate';
import { getDB } from '../../../core/engine/db';
import { aggregateUsage, reportRates, pickPlan, shortId, trimMeta, type UsageEv } from '../../../lib/adminData';

export const dynamic = 'force-dynamic';

const iso = (ms: number) => new Date(ms).toISOString();
// أي فشل (جدول غير منشأ مثلاً) يعني قيمة null ولا يُسقط اللوحة كلها
async function safe<T>(p: PromiseLike<{ data: T | null; count?: number | null; error: unknown }>): Promise<{ data: T | null; count: number | null }> {
  try { const r = await p; return r.error ? { data: null, count: null } : { data: r.data, count: r.count ?? null }; } catch { return { data: null, count: null }; }
}

type AuthUser = { id: string; email?: string | null; created_at: string; last_sign_in_at?: string | null; app_metadata?: { provider?: string } };
async function listUsers(): Promise<{ users: AuthUser[]; capped: boolean }> {
  const { data } = await getDB().auth.admin.listUsers({ page: 1, perPage: 1000 });
  const users = ((data?.users ?? []) as AuthUser[]).sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  return { users, capped: users.length >= 1000 };
}

export async function GET(req: NextRequest) {
  // فحص خفيف: هل أنا مشرف؟ (للزر فقط) — الجواب منطقي ولا يكشف شيئاً
  if (req.nextUrl.searchParams.get('tab') === 'ping') return NextResponse.json({ admin: await isAdminRequest(req) }, { headers: { 'Cache-Control': 'no-store' } });
  const a = await requireAdmin(req); if ('err' in a) return a.err;
  const tab = req.nextUrl.searchParams.get('tab') ?? 'overview';
  const db = getDB(); const now = Date.now(); const nowIso = iso(now);

  if (tab === 'overview') {
    const [{ users, capped }, u1, u7, offS, usrS, trials, pend, paid, newRep, pendHints, reqs, health] = await Promise.all([
      listUsers().catch(() => ({ users: [] as AuthUser[], capped: false })),
      safe(db.from('usage_events').select('id', { count: 'exact', head: true }).gte('at', iso(now - 86_400_000))),
      safe(db.from('usage_events').select('id', { count: 'exact', head: true }).gte('at', iso(now - 7 * 86_400_000))),
      safe(db.from('office_subscriptions').select('id', { count: 'exact', head: true }).eq('status', 'active').gt('expires_at', nowIso)),
      safe(db.from('user_subscriptions').select('id', { count: 'exact', head: true }).eq('status', 'active').gt('expires_at', nowIso)),
      safe(db.from('trials').select('user_id', { count: 'exact', head: true }).gt('ends_at', nowIso)),
      safe(db.from('payment_orders').select('id', { count: 'exact', head: true }).eq('status', 'pending').gt('expires_at', nowIso)),
      safe(db.from('payment_orders').select('amount_usdt').eq('status', 'paid').gte('paid_at', iso(now - 30 * 86_400_000))),
      safe(db.from('error_reports').select('id', { count: 'exact', head: true }).eq('status', 'new')),
      safe(db.from('shared_hints').select('id', { count: 'exact', head: true }).eq('status', 'pending')),
      safe(db.from('profession_requests').select('id', { count: 'exact', head: true })),
      safe(db.from('health_checks').select('at,kind,ok,passed,failed,note').order('at', { ascending: false }).limit(6)),
    ]);
    const revenue = ((paid.data ?? []) as { amount_usdt: number }[]).reduce((s, r) => s + Number(r.amount_usdt || 0), 0);
    return NextResponse.json({
      users: users.length, usersCapped: capped, newUsers7: users.filter((u) => u.created_at > iso(now - 7 * 86_400_000)).length,
      analyses24h: u1.count, analyses7d: u7.count,
      activeSubs: (offS.count ?? 0) + (usrS.count ?? 0), activeTrials: trials.count,
      pendingOrders: pend.count, revenue30: Math.round(revenue * 100) / 100,
      newReports: newRep.count, pendingHints: pendHints.count, professionRequests: reqs.count,
      health: health.data ?? [],
    });
  }

  if (tab === 'users') {
    const { users } = await listUsers();
    const top = users.slice(0, 100); const ids = top.map((u) => u.id);
    const emailOf = new Map(users.map((u) => [u.id, u.email ?? '']));
    const [tr, us, mem, ev, pend, paid] = await Promise.all([
      safe(db.from('trials').select('user_id,ends_at').in('user_id', ids)),
      safe(db.from('user_subscriptions').select('user_id,plan_code,expires_at').eq('status', 'active').in('user_id', ids)),
      safe(db.from('office_members').select('user_id,office_id').in('user_id', ids)),
      safe(db.from('usage_events').select('user_id').gte('at', iso(now - 30 * 86_400_000)).in('user_id', ids).limit(20000)),
      safe(db.from('payment_orders').select('id,user_id,office_id,plan_code,period,amount_usdt,expires_at,created_at').eq('status', 'pending').gt('expires_at', nowIso).order('created_at', { ascending: false }).limit(30)),
      safe(db.from('payment_orders').select('id,user_id,plan_code,period,amount_usdt,paid_at').eq('status', 'paid').order('paid_at', { ascending: false }).limit(20)),
    ]);
    const officeIds = [...new Set(((mem.data ?? []) as { office_id: string }[]).map((m) => m.office_id))];
    const os = officeIds.length ? await safe(db.from('office_subscriptions').select('office_id,plan_code,expires_at').eq('status', 'active').in('office_id', officeIds)) : { data: [] as { office_id: string; plan_code: string; expires_at: string }[] };
    const trialEnd = new Map(((tr.data ?? []) as { user_id: string; ends_at: string }[]).map((t) => [t.user_id, t.ends_at]));
    const used = new Map<string, number>(); for (const e of (ev.data ?? []) as { user_id: string }[]) used.set(e.user_id, (used.get(e.user_id) ?? 0) + 1);
    const officeOf = new Map(((mem.data ?? []) as { user_id: string; office_id: string }[]).map((m) => [m.user_id, m.office_id]));
    const rows = top.map((u) => {
      const own = ((us.data ?? []) as { user_id: string; plan_code: string; expires_at: string }[]).filter((s) => s.user_id === u.id);
      const off = ((os.data ?? []) as { office_id: string; plan_code: string; expires_at: string }[]).filter((s) => s.office_id === officeOf.get(u.id));
      const plan = pickPlan([...own, ...off], nowIso);
      return { id: shortId(u.id), email: u.email ?? '', provider: u.app_metadata?.provider ?? '', created: u.created_at, lastSignIn: u.last_sign_in_at ?? null,
        trialEnds: trialEnd.get(u.id) ?? null, plan: plan?.plan_code ?? null, planEnds: plan?.expires_at ?? null, used30: used.get(u.id) ?? 0 };
    });
    const mapOrder = (o: Record<string, unknown>) => ({ ...o, email: emailOf.get(String(o.user_id ?? '')) ?? '', user_id: undefined, office_id: undefined });
    return NextResponse.json({ total: users.length, rows,
      pending: ((pend.data ?? []) as Record<string, unknown>[]).map(mapOrder), paid: ((paid.data ?? []) as Record<string, unknown>[]).map(mapOrder) });
  }

  if (tab === 'usage') {
    const [ev, rep] = await Promise.all([
      safe(db.from('usage_events').select('agent_slug,at,kind').gte('at', iso(now - 30 * 86_400_000)).order('at', { ascending: false }).limit(20000)),
      safe(db.from('error_reports').select('agent_slug').gte('created_at', iso(now - 30 * 86_400_000)).limit(5000)),
    ]);
    const agg = aggregateUsage((ev.data ?? []) as UsageEv[], new Date(now));
    const repBy: Record<string, number> = {}; for (const r of (rep.data ?? []) as { agent_slug: string }[]) repBy[r.agent_slug] = (repBy[r.agent_slug] ?? 0) + 1;
    return NextResponse.json({ ...agg, quality: reportRates(agg.byAgent, repBy) });
  }

  if (tab === 'audit') {
    const action = (req.nextUrl.searchParams.get('action') ?? '').replace(/[^a-z._]/g, '').slice(0, 40);
    let q = db.from('audit_log').select('id,created_at,actor_id,action,resource_type,resource_id,metadata,country').order('created_at', { ascending: false }).limit(100);
    if (action) q = q.eq('action', action);
    const r = await safe(q);
    if (r.data === null) return NextResponse.json({ error: 'unavailable' }, { status: 503 });
    return NextResponse.json({ rows: (r.data as Record<string, unknown>[]).map((x) => ({ ...x, actor_id: shortId(String(x.actor_id ?? '')), resource_id: shortId(String(x.resource_id ?? '')), metadata: trimMeta(x.metadata) })) });
  }

  if (tab === 'grants') {
    const r = await safe(db.from('billing_audit').select('user_id,meta,created_at').eq('action', 'admin_grant').order('created_at', { ascending: false }).limit(30));
    const { users } = await listUsers().catch(() => ({ users: [] as AuthUser[] }));
    const email = new Map(users.map((u) => [u.id, u.email ?? '']));
    return NextResponse.json({ rows: ((r.data ?? []) as { user_id: string; meta: Record<string, unknown>; created_at: string }[]).map((x) => ({ email: email.get(x.user_id) ?? '', created_at: x.created_at, ...x.meta })) });
  }

  return NextResponse.json({ error: 'bad_request' }, { status: 400 });
}
