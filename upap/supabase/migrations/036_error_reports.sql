-- بلاغات الأخطاء: يرسلها المستخدم باختياره بعد نتيجة خاطئة. تحوي ملخصاً رقمياً مختصراً (أرقام وحالات) لا نص المستند ولا الملف.
-- القراءة والكتابة من الخادم فقط؛ المستخدم يقرأ بلاغاته هو.
create table if not exists error_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  agent_slug text not null check (agent_slug ~ '^[a-z0-9-]{2,60}$'),
  country text,
  kind text not null check (kind in ('wrong_number','missed_issue','false_alarm','other')),
  note text check (note is null or char_length(note) <= 300),
  snapshot jsonb not null default '{}'::jsonb,
  status text not null default 'new' check (status in ('new','accepted','rejected')),
  created_at timestamptz not null default now()
);
create index if not exists idx_error_reports_agent on error_reports(agent_slug, kind, created_at desc);
alter table error_reports enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='error_reports' and policyname='reports_read_own') then
    create policy "reports_read_own" on error_reports for select using (user_id = auth.uid());
  end if;
end $$;
