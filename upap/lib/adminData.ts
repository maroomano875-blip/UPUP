// تجميعات لوحة المشرف (دوال صرفة قابلة للاختبار؛ الاستعلامات في app/api/admin).
export type UsageEv = { agent_slug: string; at: string; kind: string };

const dayKey = (iso: string) => iso.slice(0, 10);

// أعداد الاستخدام: حسب الوكيل، وحسب اليوم لآخر n يوماً (الأيام الخالية تظهر بصفر)
export function aggregateUsage(events: UsageEv[], now: Date, days = 14) {
  const byAgent: Record<string, number> = {};
  const perDay: Record<string, number> = {};
  for (const e of events) {
    byAgent[e.agent_slug] = (byAgent[e.agent_slug] ?? 0) + 1;
    const k = dayKey(e.at); perDay[k] = (perDay[k] ?? 0) + 1;
  }
  const byDay: { day: string; n: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86_400_000).toISOString().slice(0, 10);
    byDay.push({ day: d, n: perDay[d] ?? 0 });
  }
  return { total: events.length, byAgent, byDay };
}

// معدّل البلاغات لكل 100 تحليل لكل وكيل (مؤشر جودة): null إن لم توجد تحاليل
export function reportRates(usage: Record<string, number>, reports: Record<string, number>) {
  const slugs = new Set([...Object.keys(usage), ...Object.keys(reports)]);
  return [...slugs].map((agent) => {
    const u = usage[agent] ?? 0, r = reports[agent] ?? 0;
    return { agent, analyses: u, reports: r, per100: u > 0 ? Math.round((r / u) * 1000) / 10 : null };
  }).sort((a, b) => b.reports - a.reports || b.analyses - a.analyses);
}

// اسم الخطة الفعّالة للمستخدم: اشتراكه الفردي ثم اشتراك مكتبه (الأبعد انتهاءً)
export function pickPlan(subs: { plan_code: string; expires_at: string }[], nowIso: string) {
  const live = subs.filter((s) => s.expires_at > nowIso).sort((a, b) => (a.expires_at < b.expires_at ? 1 : -1));
  return live[0] ?? null;
}

// اختصار معرّف طويل للعرض
export const shortId = (s: string) => (s.length > 12 ? `${s.slice(0, 8)}…` : s);
// اقتطاع metadata للعرض دون كشف نصوص طويلة
export function trimMeta(m: unknown, max = 160): string {
  let s = ''; try { s = JSON.stringify(m ?? {}); } catch { s = ''; }
  return s.length > max ? s.slice(0, max) + '…' : s;
}

// طلب منح اشتراك يدوي: تحقق صرف من المدخلات قبل أي استدعاء للقاعدة
export const GRANT_PLANS = ['individual', 'small', 'medium', 'large'] as const;
export const GRANT_PERIODS = ['weekly', 'monthly', 'yearly'] as const;
export const GRANT_REASONS = ['gift', 'manual_payment', 'compensation', 'other'] as const;
export function cleanGrant(b: { email?: unknown; plan?: unknown; period?: unknown; reason?: unknown }) {
  const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
  const ok = <T extends readonly string[]>(list: T, v: unknown): T[number] | null => (typeof v === 'string' && (list as readonly string[]).includes(v) ? v : null);
  const plan = ok(GRANT_PLANS, b.plan), period = ok(GRANT_PERIODS, b.period), reason = ok(GRANT_REASONS, b.reason);
  if (!/^[^\s@]{1,64}@[^\s@]{1,255}$/.test(email) || !plan || !period || !reason) return null;
  return { email, plan, period, reason };
}
