-- تصحيحات المستخدم: ملاحظات قصيرة يكتبها بعد نتيجة خاطئة، تُستعمل تلميحاً في تحليلاته اللاحقة للوكيل نفسه.
-- خاصة بالمستخدم وحده (RLS)، والكتابة من الخادم فقط (service role) كبقية الجداول.
create table if not exists user_corrections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  agent_slug text not null check (agent_slug ~ '^[a-z0-9-]{2,60}$'),
  country text,
  note text not null check (char_length(note) between 3 and 300),
  created_at timestamptz not null default now()
);
create index if not exists idx_corrections_user_agent on user_corrections(user_id, agent_slug, created_at desc);

alter table user_corrections enable row level security;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='user_corrections' and policyname='corrections_read_own') then
    create policy "corrections_read_own" on user_corrections for select using (user_id = auth.uid());
  end if;
end $$;
