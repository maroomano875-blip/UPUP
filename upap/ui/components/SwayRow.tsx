'use client';
// صف يتحرك ذهاباً وإياباً (يمين↔يسار حسب اتجاه الصفحة). المسافة تُقاس من المحتوى، والسرعة ثابتة تقريباً مهما طالت القائمة.
// يتوقف عند اللمس/المرور. من أطفأ الحركات في جهازه يرى الصف ثابتاً قابلاً للتمرير باليد (راجع globals.css).
import { useEffect, useRef, type ReactNode } from 'react';

export default function SwayRow({ children, speed = 45, gap = '0.75rem' }: { children: ReactNode; speed?: number; gap?: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const w = wrap.current, r = row.current;
    if (!w || !r) return;
    const measure = () => {
      const dist = Math.max(0, r.scrollWidth - w.clientWidth);
      const rtl = getComputedStyle(w).direction === 'rtl';
      r.style.setProperty('--sway', `${rtl ? dist : -dist}px`);
      r.style.animationDuration = `${Math.max(10, dist / speed)}s`;
      r.style.animationName = dist > 4 ? '' : 'none';
    };
    measure();
    const ro = new ResizeObserver(measure); ro.observe(w); ro.observe(r);
    return () => ro.disconnect();
  }, [speed, children]);

  return (
    <div ref={wrap} className="fx-sway-wrap max-w-full min-w-0">
      <div ref={row} className="fx-sway" style={{ gap }}>{children}</div>
    </div>
  );
}
