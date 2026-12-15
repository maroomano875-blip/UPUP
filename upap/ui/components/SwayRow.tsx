'use client';
// صف يتحرك من تلقاء نفسه ذهاباً وإياباً، ويتبع إصبع المستخدم عند اللمس/السحب (يمين أو يسار).
// عند رفع الإصبع يكمل الحركة التلقائية من مكانه بعد لحظة. من أوقف الحركات في جهازه يتحول لتمرير يدوي عادي.
import { useEffect, useRef, type ReactNode } from 'react';

export default function SwayRow({ children, speed = 45, gap = '0.75rem' }: { children: ReactNode; speed?: number; gap?: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const w = wrap.current, r = row.current;
    if (!w || !r) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return; // تمرير يدوي أصلي

    let min = 0, max = 0, t = 0, dir = 1;
    let dragging = false, moved = 0, lastX = 0, resumeAt = 0, raf = 0, last = performance.now();
    const clamp = (v: number) => Math.min(max, Math.max(min, v));
    const apply = () => { r.style.transform = `translateX(${t}px)`; };

    const measure = () => {
      const dist = Math.max(0, r.scrollWidth - w.clientWidth);
      const rtl = getComputedStyle(w).direction === 'rtl';
      min = rtl ? 0 : -dist; max = rtl ? dist : 0;
      dir = rtl ? 1 : -1; // يبدأ نحو الطرف البعيد
      t = clamp(t); apply();
    };
    measure();
    const ro = new ResizeObserver(measure); ro.observe(w); ro.observe(r);

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (!dragging && now >= resumeAt && max > min) {
        t += dir * speed * dt;
        if (t >= max) { t = max; dir = -1; } else if (t <= min) { t = min; dir = 1; }
        apply();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    const down = (e: PointerEvent) => { dragging = true; moved = 0; lastX = e.clientX; };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX; lastX = e.clientX; moved += Math.abs(dx);
      if (moved > 6 && !w.hasPointerCapture(e.pointerId)) w.setPointerCapture(e.pointerId);
      t = clamp(t + dx); if (dx !== 0) dir = dx > 0 ? 1 : -1; apply();
    };
    const up = () => { if (!dragging) return; dragging = false; resumeAt = performance.now() + 1200; };
    // منع فتح الرابط إن كان اللمس سحباً
    const click = (e: MouseEvent) => { if (moved > 6) { e.preventDefault(); e.stopPropagation(); moved = 0; } };

    w.addEventListener('pointerdown', down); w.addEventListener('pointermove', move);
    w.addEventListener('pointerup', up); w.addEventListener('pointercancel', up);
    w.addEventListener('click', click, true);
    return () => {
      cancelAnimationFrame(raf); ro.disconnect();
      w.removeEventListener('pointerdown', down); w.removeEventListener('pointermove', move);
      w.removeEventListener('pointerup', up); w.removeEventListener('pointercancel', up);
      w.removeEventListener('click', click, true);
    };
  }, [speed, children]);

  return (
    <div ref={wrap} className="fx-sway-wrap max-w-full min-w-0" style={{ touchAction: 'pan-y' }}>
      <div ref={row} className="fx-sway" style={{ gap, animation: 'none' }}>{children}</div>
    </div>
  );
}
