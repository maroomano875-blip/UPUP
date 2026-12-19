// جرس الإشعارات: يحوّل حالة المستخدم (اشتراكه، حصته، تجربته، الهدايا) إلى بنود عرض. دالة صرفة قابلة للاختبار.
export type Note = { id: string; meta: { plan?: string; expires_at?: string; gift?: boolean } | null; created_at: string };
export type BellInput = {
  sub: { plan?: string; expires_at?: string } | null;
  me: { plan?: { has_plan?: boolean; used?: number; cap?: number; resets_at?: string } | null; trial?: { has_trial?: boolean; used_total?: number; max?: number; finished?: boolean } | null; enforce?: boolean; exempt?: boolean } | null;
  notes: Note[];
  seenAt: string | null;
  now: Date;
};
// params: plan = رمز الخطة، d = تاريخ ISO (تُحوَّل للعرض في الواجهة)
export type BellItem = { id: string; icon: string; key: string; params: Record<string, string | number>; attention: boolean; href?: string };

export const SOON_DAYS = 3;
export const daysLeft = (iso: string, now: Date): number => Math.max(0, Math.ceil((new Date(iso).getTime() - now.getTime()) / 86_400_000));

export function buildBell(x: BellInput): BellItem[] {
  const out: BellItem[] = [];
  const planCode = x.sub?.plan; const ends = x.sub?.expires_at;
  if (planCode && ends) {
    const n = daysLeft(ends, x.now); const soon = n <= SOON_DAYS;
    out.push(soon
      ? { id: 'plan', icon: '⏳', key: 'bell.plan.soon', params: { plan: planCode, d: ends }, attention: true, href: '/subscribe' }
      : { id: 'plan', icon: '✅', key: 'bell.plan', params: { plan: planCode, d: ends, n }, attention: false });
    const q = x.me?.plan;
    if (q?.has_plan && typeof q.used === 'number' && typeof q.cap === 'number' && q.resets_at) {
      out.push({ id: 'quota', icon: '📊', key: 'bell.quota', params: { used: q.used, cap: q.cap, d: q.resets_at }, attention: false });
    }
  } else if (x.me?.enforce && !x.me.exempt) {
    const t = x.me.trial;
    if (t?.has_trial && !t.finished) out.push({ id: 'trial', icon: '🎟️', key: 'bell.trial', params: { used: t.used_total ?? 0, max: t.max ?? 3 }, attention: false, href: '/subscribe' });
    else if (t?.has_trial && t.finished) out.push({ id: 'trial', icon: '⌛', key: 'bell.trial.done', params: {}, attention: true, href: '/subscribe' });
    else out.push({ id: 'none', icon: '💡', key: 'bell.none', params: {}, attention: false, href: '/subscribe' });
  } else if (!planCode) {
    out.push({ id: 'none', icon: '💡', key: 'bell.none', params: {}, attention: false, href: '/subscribe' });
  }
  for (const n of x.notes.slice(0, 8)) {
    const gift = n.meta?.gift === true;
    const fresh = gift && (!x.seenAt || n.created_at > x.seenAt);
    out.push({ id: 'n' + n.id, icon: gift ? '🎁' : '🧾', key: gift ? 'bell.gift' : 'bell.bought', params: { plan: n.meta?.plan ?? '', d: n.meta?.expires_at ?? '' }, attention: fresh });
  }
  return out;
}
export const bellCount = (items: BellItem[]) => items.filter((i) => i.attention).length;
