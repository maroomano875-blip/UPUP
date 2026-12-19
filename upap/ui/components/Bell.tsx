'use client';
// جرس الإشعارات داخل القائمة: اشتراكك وحصتك وتجربتك والهدايا في مكان واحد. القراءة فقط (RLS: ما يخصك وحدك).
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useI18n } from './I18nProvider';
import { fmtDate } from '@/lib/fmtDate';
import { getBrowserSupabase } from '../../lib/supabaseBrowser';
import { buildBell, bellCount, type BellItem, type Note } from '../../lib/bell';

const SEEN_KEY = 'upap_bell_seen';
const readSeen = () => { try { return window.localStorage.getItem(SEEN_KEY); } catch { return null; } };

export function useBell(email: string | null, active: boolean) {
  const [items, setItems] = useState<BellItem[]>([]);
  const [seenAt, setSeenAt] = useState<string | null>(null);

  const load = useCallback(async () => {
    const sb = getBrowserSupabase(); if (!sb || !email) { setItems([]); return; }
    try {
      const { data: s } = await sb.auth.getSession(); const tk = s.session?.access_token; if (!tk) return;
      const seen = readSeen(); setSeenAt(seen);
      const [subR, meR, nR] = await Promise.all([
        sb.rpc('my_subscription'),
        fetch('/api/me', { headers: { Authorization: `Bearer ${tk}` }, cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        sb.from('notifications').select('id,meta,created_at').eq('kind', 'subscribed').order('created_at', { ascending: false }).limit(8),
      ]);
      setItems(buildBell({ sub: (subR.data as { plan?: string; expires_at?: string } | null) ?? null, me: meR, notes: ((nR.data as Note[] | null) ?? []), seenAt: seen, now: new Date() }));
    } catch { /* الجرس اختياري ولا يوقف القائمة */ }
  }, [email]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (active) void load(); }, [active, load]);
  useEffect(() => { const f = () => void load(); window.addEventListener('upap:subscribed', f); return () => window.removeEventListener('upap:subscribed', f); }, [load]);

  const markSeen = useCallback(() => {
    const now = new Date().toISOString();
    try { window.localStorage.setItem(SEEN_KEY, now); } catch { /* تجاهل */ }
    setSeenAt(now);
    setItems((cur) => cur.map((i) => (i.icon === '🎁' ? { ...i, attention: false } : i)));
  }, []);
  void seenAt;
  return { items, count: bellCount(items), markSeen };
}

export function BellPanel({ items, count, onOpen }: { items: BellItem[]; count: number; onOpen: () => void }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const names: Record<string, string> = { individual: t('plans.individual'), small: t('plans.small'), medium: t('plans.medium'), large: t('plans.large') };
  const text = (i: BellItem) => t(i.key as Parameters<typeof t>[0], Object.fromEntries(Object.entries(i.params).map(([k, v]) => [k, k === 'plan' ? names[String(v)] ?? String(v) : k === 'd' && v ? fmtDate(String(v)) : v])));
  return (
    <div className="rounded-xl border border-[rgba(255,255,255,0.12)] bg-[#0f172a]">
      <button type="button" onClick={() => { const n = !open; setOpen(n); if (n) onOpen(); }} aria-expanded={open}
        className="flex w-full items-center justify-between px-3 py-2.5 text-start text-sm font-semibold">
        <span>🔔 {t('bell.title')}</span>
        {count > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[#e0b45a] px-1 text-[11px] font-bold text-[#0b1224]">{count}</span>}
      </button>
      {open && (
        <ul className="space-y-2 px-3 pb-3 text-xs leading-6">
          {items.length === 0 && <li className="opacity-70">{t('bell.empty')}</li>}
          {items.map((i) => (
            <li key={i.id} className={`flex gap-2 rounded-lg p-2 ${i.attention ? 'border border-[rgba(224,180,90,0.5)]' : 'border border-[rgba(255,255,255,0.08)]'}`}>
              <span aria-hidden>{i.icon}</span>
              <span className="min-w-0 flex-1" dir="auto">{text(i)}{i.href && <> <Link href={i.href} className="font-semibold text-[#e0b45a]">{t('bell.cta')}</Link></>}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
