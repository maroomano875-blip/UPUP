// المرحلة 2: لقطة حساب المستخدم للبوت (قراءة فقط، لحسابه هو فقط، بلا بريد ولا معرّفات عمليات).
import { getDB } from '../core/engine/db';
import type { SupportLang } from './supportKnowledge';

export type AccountSnapshot = {
  plan?: { has_plan?: boolean; plan?: string; period?: string; used?: number; cap?: number; resets_at?: string; expires_at?: string } | null;
  trial?: { has_trial?: boolean; used_total?: number; max?: number; finished?: boolean; ends_at?: string } | null;
  orders?: { status?: string; plan_code?: string; period?: string; amount_usdt?: number | string; expires_at?: string; created_at?: string }[] | null;
  exempt?: boolean;
};

const D = (v?: string) => (v ? String(v).slice(0, 10) : '?');
const LABEL: Record<SupportLang, { head: string; none: string; plan: string; trial: string; trialEnd: string; trialNo: string; orders: string; noOrders: string; owner: string; of: string; until: string; resets: string }> = {
  ar: { head: 'حالة حساب هذا المستخدم (قراءة فقط):', none: 'لا خطة فعّالة.', plan: 'الخطة', trial: 'التجربة المجانية: مستخدم', trialEnd: 'التجربة المجانية انتهت.', trialNo: 'لم يبدأ تجربة مجانية.', orders: 'آخر الطلبات', noOrders: 'لا طلبات دفع.', owner: 'حساب معفى من الحصة.', of: 'من', until: 'حتى', resets: 'يتجدد' },
  en: { head: "This user's account status (read-only):", none: 'No active plan.', plan: 'Plan', trial: 'Free trial: used', trialEnd: 'Free trial has ended.', trialNo: 'No free trial started.', orders: 'Latest orders', noOrders: 'No payment orders.', owner: 'Account exempt from quota.', of: 'of', until: 'until', resets: 'resets' },
  fr: { head: "Statut du compte de cet utilisateur (lecture seule) :", none: 'Aucune offre active.', plan: 'Offre', trial: 'Essai gratuit : utilisé', trialEnd: "L'essai gratuit est terminé.", trialNo: "Aucun essai gratuit démarré.", orders: 'Dernières commandes', noOrders: 'Aucune commande de paiement.', owner: 'Compte exempté du quota.', of: 'sur', until: "jusqu'au", resets: 'renouvelé le' },
};

export function formatAccount(a: AccountSnapshot, lang: SupportLang): string {
  const L = LABEL[lang];
  const out: string[] = [L.head];
  if (a.exempt) out.push(L.owner);
  const p = a.plan;
  if (p?.has_plan) out.push(`${L.plan}: ${p.plan}/${p.period}, ${p.used ?? 0} ${L.of} ${p.cap ?? '?'}, ${L.resets} ${D(p.resets_at)}, ${L.until} ${D(p.expires_at)}.`);
  else out.push(L.none);
  const t = a.trial;
  if (t?.has_trial) out.push(t.finished ? L.trialEnd : `${L.trial} ${t.used_total ?? 0} ${L.of} ${t.max ?? 3}.`);
  else if (!p?.has_plan) out.push(L.trialNo);
  const o = (a.orders ?? []).slice(0, 3);
  out.push(o.length
    ? `${L.orders}: ` + o.map((x) => `${x.status} ${x.plan_code}/${x.period} ${x.amount_usdt} USDT (${D(x.created_at)})`).join('; ')
    : L.noOrders);
  return out.join('\n');
}

export async function loadAccount(userId: string, exempt: boolean): Promise<AccountSnapshot> {
  const db = getDB();
  const snap: AccountSnapshot = { exempt };
  try { snap.plan = (await db.rpc('plan_status_for', { p_user: userId })).data as AccountSnapshot['plan']; } catch { /* نتجاهل */ }
  try { snap.trial = (await db.rpc('trial_status_for', { p_user: userId })).data as AccountSnapshot['trial']; } catch { /* نتجاهل */ }
  try {
    const { data } = await db.from('payment_orders').select('status,plan_code,period,amount_usdt,expires_at,created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(3);
    snap.orders = data as AccountSnapshot['orders'];
  } catch { /* نتجاهل */ }
  return snap;
}
