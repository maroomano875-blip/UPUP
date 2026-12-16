'use client';
// التكلفة النهائية بعملة المستخدم لفاتورة أجنبية (مثلاً من الصين): سعر صرف يدوي + شحن + جمارك + رسوم. الحساب بالكود.
import { useEffect, useState } from 'react';
import { useI18n } from './I18nProvider';
import { convert, fmtMoney, sypBoth, type Rates } from '../../lib/currency';
import { landedCost, posNum } from '../../lib/landed';

export default function LandedCost({ total, docCur, localCur, locale }: { total: unknown; docCur: unknown; localCur: string; locale: string }) {
  const { t } = useI18n();
  const from = String(docCur ?? '').trim().toUpperCase();
  const amount = posNum(total);
  const show = /^[A-Z]{3}$/.test(from) && from !== localCur && amount != null;
  const [r, setR] = useState<Rates | null>(null);
  const [rate, setRate] = useState(''); const [ship, setShip] = useState(''); const [duty, setDuty] = useState(''); const [other, setOther] = useState('');

  useEffect(() => {
    if (!show) return;
    let live = true;
    fetch(`/api/rates?codes=${from},${localCur}`).then((x) => x.json()).then((j) => { if (live && j?.ok) setR(j); }).catch(() => {});
    return () => { live = false; };
  }, [show, from, localCur]);
  if (!show) return null;

  // السعر الاسترشادي لوحدة واحدة؛ الليرة السورية بالجديدة افتراضياً
  let indicative: number | null = null;
  if (r) { const v = convert(1, from, localCur, r); if (v != null) indicative = localCur === 'SYP' ? sypBoth(v, r.usd.syp).neu : v; }
  const used = posNum(rate) ?? indicative;
  const res = landedCost(amount as number, used, [posNum(ship), posNum(duty), posNum(other)]);
  const inp = 'w-full rounded-lg border border-[rgba(255,255,255,0.2)] bg-transparent px-2 py-1.5 text-sm';

  return (
    <div className="mt-3 rounded-lg border border-[rgba(255,255,255,0.1)] px-3 py-3 text-sm" dir="auto">
      <div className="font-semibold">🚢 {t('landed.title', { cur: from })}</div>
      <div className="mt-1 text-xs opacity-70">{t('landed.note', { cur: localCur })}</div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <label className="block text-xs">{t('landed.rate', { from, to: localCur })}
          <input className={inp} inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder={indicative != null ? String(Math.round(indicative * 10000) / 10000) : ''} />
        </label>
        <label className="block text-xs">{t('landed.ship')}<input className={inp} inputMode="decimal" value={ship} onChange={(e) => setShip(e.target.value)} /></label>
        <label className="block text-xs">{t('landed.duty')}<input className={inp} inputMode="decimal" value={duty} onChange={(e) => setDuty(e.target.value)} /></label>
        <label className="block text-xs">{t('landed.other')}<input className={inp} inputMode="decimal" value={other} onChange={(e) => setOther(e.target.value)} /></label>
      </div>
      {res ? (
        <div className="mt-3 space-y-1">
          <div>{t('landed.goods')}: <bdi dir="ltr">{fmtMoney(res.goods, localCur, locale)}</bdi></div>
          <div>{t('landed.fees')}: <bdi dir="ltr">{fmtMoney(res.fees, localCur, locale)}</bdi></div>
          <div className="font-semibold">{t('landed.total')}: <bdi dir="ltr">{fmtMoney(res.landed, localCur, locale)}</bdi></div>
          <div className="text-xs opacity-70">{posNum(rate) != null ? t('landed.manual') : t('landed.indicative')}</div>
        </div>
      ) : <div className="mt-3 text-xs opacity-70">{t('landed.needRate')}</div>}
    </div>
  );
}
