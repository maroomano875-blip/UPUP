import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { runAndRecord } from '../../../lib/selfcheck';
import { audit } from '../../../core/engine/audit';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

// مهمة يومية: تُبقي مشروع Supabase نشطاً وتنظّف سجلات الحد القديمة.
export async function GET(req: NextRequest) {
  // إن ضُبط CRON_SECRET فالمهمة المجدولة ترسله تلقائياً ويُرفض أي طلب بدونه (مثل /api/cleanup)
  const secret = (process.env.CRON_SECRET ?? '').trim();
  if (secret && req.headers.get('authorization') !== `Bearer ${secret}`) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return NextResponse.json({ ok: false, reason: 'env' });
  try {
    const db = createClient(url, key, {
      auth: { persistSession: false },
      global: { fetch: (u: RequestInfo | URL, i?: RequestInit) => fetch(u, { ...i, cache: 'no-store' }) },
    });
    const old = new Date(Date.now() - 2 * 86_400_000).toISOString();
    await db.from('rate_hits').delete().lt('at', old);
    const { count, error } = await db.from('audit_log').select('*', { count: 'exact', head: true });
    if (error) return NextResponse.json({ ok: false });
    // مراقبة ذاتية يومية: الفواتير الذهبية دائماً، واختبار مزوّد الذكاء الاصطناعي إن فُعّل SELFCHECK_AI=1 (نداء واحد صغير)
    const checks = await runAndRecord(db as never, { ai: process.env.SELFCHECK_AI === '1' });
    await audit({ action: 'health.checked', resource_type: 'health', resource_id: 'daily', metadata: { results: checks.map((c) => ({ k: c.kind, ok: c.ok, f: c.failed })) } }).catch(() => null);
    return NextResponse.json({ ok: true, audit_rows: count, health: checks.map((c) => ({ kind: c.kind, ok: c.ok, failed: c.failed })) });
  } catch {
    return NextResponse.json({ ok: false });
  }
}
