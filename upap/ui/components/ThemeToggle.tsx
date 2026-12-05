'use client';
// زر تبديل الوضع الداكن/الفاتح: يحفظ الاختيار في المتصفح (إن أمكن) ويطبّقه على html قبل الرسم عبر سكربت في layout.
import { useEffect, useState } from 'react';
import { useI18n } from './I18nProvider';

export default function ThemeToggle() {
  const { t } = useI18n();
  const [light, setLight] = useState(false);
  useEffect(() => { setLight(document.documentElement.dataset.theme === 'gray'); }, []);

  const flip = () => {
    const next = !light;
    const root = document.documentElement;
    root.classList.add('theme-anim');
    if (next) root.dataset.theme = 'gray'; else delete root.dataset.theme;
    setLight(next);
    try { window.localStorage.setItem('upap_theme', next ? 'gray' : 'dark'); } catch { /* التخزين غير متاح */ }
    window.setTimeout(() => root.classList.remove('theme-anim'), 600);
  };

  return (
    <button type="button" onClick={flip} aria-label={t(light ? 'theme.to_dark' : 'theme.to_light')} title={t(light ? 'theme.to_dark' : 'theme.to_light')}
      className="fx-pin fx-theme-btn fixed top-3 end-16 z-50 grid h-11 w-11 place-items-center rounded-full border border-[rgba(255,255,255,0.25)] bg-[#0f172a] text-[#f1f5f9] shadow-lg">
      <span key={light ? 'm' : 's'} aria-hidden className="fx-theme-ico fx-spin-in text-lg leading-none">{light ? '🌗' : '🌓'}</span>
    </button>
  );
}
