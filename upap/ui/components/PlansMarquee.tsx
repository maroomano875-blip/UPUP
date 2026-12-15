'use client';
// شريط الاشتراكات المتحرك: يظهر للزائر غير المسجَّل فقط (من لا جلسة له)، ويتحرك ذهاباً وإياباً.
// الأسعار من جدول plans نفسه (قراءة عامة) فلا تكرار لأي رقم في الكود.
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useI18n } from './I18nProvider';
import { getBrowserSupabase } from '../../lib/supabaseBrowser';

type Plan = { code: string; name: string; max_members: number; monthly_analyses: number; price_monthly_usdt: number | null };

export default function PlansMarquee({ compact = false }: { compact?: boolean }) {
  const { t } = useI18n();
  const [visitor, setVisitor] = useState(false);
  const [plans, setPlans] = useState<Plan[]>([]);
  const wrap = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sb = getBrowserSupabase();
    if (!sb) return;
    let alive = true;
    (async () => {
      const { data: s } = await sb.auth.getSession();
      if (!alive || s.session) return; // مسجَّل: لا نعرض الشريط
      const { data } = await sb.from('plans').select('code,name,max_members,monthly_analyses,price_monthly_usdt').eq('is_active', true).order('price_monthly_usdt');
      if (!alive || !data?.length) return;
      setPlans(data as Plan[]); setVisitor(true);
    })().catch(() => { /* الشريط تحسين فقط، فلا نكسر الصفحة */ });
    return () => { alive = false; };
  }, []);

  // مسافة الحركة = ما يفيض من الشريط عن إطاره، والاتجاه حسب اللغة (يمين↔يسار)
  useEffect(() => {
    const w = wrap.current, r = row.current;
    if (!visitor || !w || !r) return;
    const measure = () => {
      const dist = Math.max(0, r.scrollWidth - w.clientWidth);
      const rtl = getComputedStyle(w).direction === 'rtl';
      r.style.setProperty('--sway', `${rtl ? dist : -dist}px`);
      r.style.animationName = dist > 4 ? '' : 'none';
    };
    measure();
    const ro = new ResizeObserver(measure); ro.observe(w);
    return () => ro.disconnect();
  }, [visitor, plans]);

  if (!visitor) return null;
  const nameOf = (p: Plan) => (['individual', 'small', 'medium', 'large'].includes(p.code) ? t(`plans.${p.code}` as never) : p.name);

  return (
    <section aria-label={t('plans.title')} className={compact ? 'space-y-2' : 'space-y-3 py-2'}>
      <div className="flex items-center justify-between gap-2">
        <h2 className={compact ? 'text-sm font-bold text-[#e0b45a]' : 'text-xl font-bold'}>{t('plans.title')}</h2>
        <Link href="/subscribe" className="text-xs font-semibold text-[#e0b45a] underline">{t('plans.viewAll')}</Link>
      </div>
      <p className="text-xs text-[#94a3b8]">{t('plans.trialNote')}</p>
      <div ref={wrap} className="fx-sway-wrap">
        <div ref={row} className="fx-sway">
          {plans.map((p) => (
            <Link key={p.code} href="/subscribe" className={`block shrink-0 rounded-xl border border-[rgba(224,180,90,0.45)] bg-[#0f172a] p-3 ${compact ? 'w-40' : 'w-52'}`}>
              <div className="font-bold text-[#e0b45a]">{nameOf(p)}</div>
              <div className="mt-1 text-lg font-bold text-[#f1f5f9]">
                {p.price_monthly_usdt != null ? <>{p.price_monthly_usdt} <span className="text-xs font-normal text-[#cbd5e1]">USDT · {t('plans.period.monthly')}</span></> : <span className="text-xs font-normal">{t('plans.priceSoon')}</span>}
              </div>
              <div className="mt-1 text-xs leading-5 text-[#94a3b8]">{p.code === 'individual' ? t('plans.solo') : t('plans.members', { n: p.max_members })}<br />{t('plans.analyses', { n: p.monthly_analyses })}</div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
