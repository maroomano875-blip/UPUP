// طلبات المهن الجديدة: POST للمستخدم الموثَّق، وGET للمشرف (ADMIN_EMAILS) بعدّ الطلبات المتشابهة وبلا هويات.
import { NextRequest, NextResponse } from 'next/server';
import { extractBearer, verifyAccessUser } from '../../../lib/authGate';
import { hit } from '../../../lib/rateLimit';
import { getDB } from '../../../core/engine/db';
import { audit } from '../../../core/engine/audit';
import { cleanCountry, cleanProfession, cleanReportNote, isAdminEmail, professionKey } from '../../../lib/reports';

export const dynamic = 'force-dynamic';

async function who(req: NextRequest) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const token = extractBearer(req.headers.get('authorization'));
  return base && anon && token ? verifyAccessUser(base, anon, token) : null;
}
const notReady = (e: { code?: string; message?: string } | null) => !!e && (e.code === '42P01' || /profession_requests/.test(e.message ?? ''));

export async function POST(req: NextRequest) {
  const user = await who(req);
  if (!user) return NextResponse.json({ error: 'auth_required' }, { status: 401 });
  if (!hit(`prof-day:${user.id}`, 5, 86_400_000)) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
  let b: { profession?: unknown; note?: unknown; country?: unknown };
  try { b = await req.json(); } catch { return NextResponse.json({ error: 'bad_request' }, { status: 400 }); }
  const profession = cleanProfession(b.profession);
  if (!profession) return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  const row = { user_id: user.id, profession, country: cleanCountry(b.country), note: cleanReportNote(b.note) };
  const { data, error } = await getDB().from('profession_requests').insert(row).select('id').single();
  if (error) return NextResponse.json({ error: notReady(error) ? 'not_ready' : 'unavailable' }, { status: 503 });
  await audit({ actor_id: user.id, action: 'profession.requested', resource_type: 'profession_request', resource_id: String(data.id), metadata: { profession }, country: row.country ?? undefined });
  return NextResponse.json({ ok: true });
}

export async function GET(req: NextRequest) {
  const user = await who(req);
  if (!user) return NextResponse.json({ error: 'auth_required' }, { status: 401 });
  if (!isAdminEmail(user.email, process.env.ADMIN_EMAILS)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const { data, error } = await getDB().from('profession_requests').select('profession,country,note,created_at').order('created_at', { ascending: false }).limit(500);
  if (error) return NextResponse.json({ error: notReady(error) ? 'not_ready' : 'unavailable' }, { status: 503 });
  const g = new Map<string, { name: string; count: number; countries: Record<string, number> }>();
  for (const r of (data ?? []) as { profession: string; country: string | null }[]) {
    const k = professionKey(r.profession); const e = g.get(k) ?? { name: r.profession, count: 0, countries: {} as Record<string, number> };
    e.count++; if (r.country) e.countries[r.country] = (e.countries[r.country] ?? 0) + 1; g.set(k, e);
  }
  return NextResponse.json({ total: (data ?? []).length, top: [...g.values()].sort((a, b) => b.count - a.count).slice(0, 30) });
}
