'use client';
// زر تبديل الوضع الداكن/الرمادي. نسختان: «pin» أعلى الصفحة (يبقى في مكانه ويتحرك مع الصفحة)، و«row» داخل القائمة الجانبية.
// الاختيار يُحفظ في المتصفح (إن أمكن) ويُطبَّق على html قبل الرسم عبر سكربت في layout؛ حدث upap-theme يزامن النسختين.
import { useEffect, useState } from 'react';
import { useI18n } from './I18nProvider';

export default function ThemeToggle({ variant = 'pin' }: { variant?: 'pin' | 'row' }) {
  const { t } = useI18n();
  const [gray, setGray] = useState(false);
  useEffect(() => {
    const read = () => setGray(document.documentElement.dataset.theme === 'gray');
    read();
    window.addEventListener('upap-theme', read);
    return () => window.removeEventListener('upap-theme', read);
  }, []);

  const flip = () => {
    const next = !gray;
    const root = document.documentElement;
    root.classList.add('theme-anim');
    if (next) root.dataset.theme = 'gray'; else delete root.dataset.theme;
    try { window.localStorage.setItem('upap_theme', next ? 'gray' : 'dark'); } catch { /* التخزين غير متاح */ }
    window.dispatchEvent(new Event('upap-theme'));
    window.setTimeout(() => root.classList.remove('theme-anim'), 600);
  };

  const label = t(gray ? 'theme.to_dark' : 'theme.to_light');
  const icon = <span key={gray ? 'g' : 'd'} aria-hidden className="fx-theme-ico fx-spin-in text-lg leading-none">{gray ? '🌗' : '🌓'}</span>;

  if (variant === 'row') {
    return (
      <button type="button" onClick={flip} className="fx-theme-btn flex w-full items-center gap-3 rounded-lg border border-[rgba(255,255,255,0.15)] px-3 py-2.5 text-start text-sm font-semibold text-[#e2e8f0]">
        {icon}<span>{label}</span>
      </button>
    );
  }
  return (
    <button type="button" onClick={flip} aria-label={label} title={label}
      className="fx-pin fx-theme-btn absolute top-3 end-16 z-50 grid h-11 w-11 place-items-center rounded-full border border-[rgba(255,255,255,0.25)] bg-[#0f172a] text-[#f1f5f9] shadow-lg">
      {icon}
    </button>
  );
}
