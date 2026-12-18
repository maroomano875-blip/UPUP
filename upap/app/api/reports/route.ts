// بلاغات الأخطاء: POST للمستخدم الموثَّق (ملخص رقمي فقط)، وGET للمشرف (ADMIN_EMAILS) يعرض ملخصاً مجمّعاً بلا هويات.
import { NextRequest, NextResponse } from 'next/server';
import { extractBearer, verifyAccessUser } from '../../../lib/authGate';
import { hit } from '../../../lib/rateLimit';
import { getDB } from '../../../core/engine/db';
import { audit } from '../../../core/engine/audit';
import { cleanAgentSlug, cleanCountry, cleanKind, cleanReportNote, isAdminEmail, sanitizeSnapshot } from '../../../lib/reports';

export const dynamic = 'force-dynamic';

async function who(req: NextRequest) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const token = extractBearer(req.headers.get('authorization'));
  return base && anon && token ? verifyAccessUser(base, anon, token) : null;
}
const notReady = (e: { code?: string; message?: string } | null) => !!e && (e.code === '42P01' || /error_reports/.test(e.message ?? ''));
const DAY_LIMIT = Number(process.env.REPORT_USER_DAY ?? 20);

export async function POST(req: NextRequest) {
  const user = await who(req);
  if (!user) return NextResponse.json({ error: 'auth_required' }, { status: 401 });
  if (!hit(`rep-day:${user.id}`, DAY_LIMIT, 86_400_000)) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
  let b: { agent?: unknown; kind?: unknown; note?: unknown; country?: unknown; snapshot?: unknown };
  try { b = await req.json(); } catch { return NextResponse.json({ error: 'bad_request' }, { status: 400 }); }
  const agent = cleanAgentSlug(b.agent), kind = cleanKind(b.kind);
  if (!agent || !kind) return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  const row = { user_id: user.id, agent_slug: agent, country: cleanCountry(b.country), kind, note: cleanReportNote(b.note), snapshot: sanitizeSnapshot(b.snapshot) };
  const { data, error } = await getDB().from('error_reports').insert(row).select('id').single();
  if (error) return NextResponse.json({ error: notReady(error) ? 'not_ready' : 'unavailable' }, { status: 503 });
  await audit({ actor_id: user.id, action: 'report.saved', resource_type: 'error_report', resource_id: String(data.id), metadata: { agent, kind }, country: row.country ?? undefined });
  return NextResponse.json({ ok: true });
}

// المشرف فقط: أعداد حسب الوكيل والنوع + آخر 30 بلاغاً (بلا user_id)
export async function GET(req: NextRequest) {
  const user = await who(req);
  if (!user) return NextResponse.json({ error: 'auth_required' }, { status: 401 });
  if (!isAdminEmail(user.email, process.env.ADMIN_EMAILS)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const { data, error } = await getDB().from('error_reports').select('id,agent_slug,country,kind,note,snapshot,status,created_at').order('created_at', { ascending: false }).limit(500);
  if (error) return NextResponse.json({ error: notReady(error) ? 'not_ready' : 'unavailable' }, { status: 503 });
  const rows = data ?? [];
  const agg: Record<string, Record<string, number>> = {};
  for (const r of rows) { agg[r.agent_slug] ??= {}; agg[r.agent_slug][r.kind] = (agg[r.agent_slug][r.kind] ?? 0) + 1; }
  return NextResponse.json({ total: rows.length, byAgent: agg, recent: rows.slice(0, 30) });
}
