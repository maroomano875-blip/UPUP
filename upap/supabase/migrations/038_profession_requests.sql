-- طلبات المهن: ما يكتبه المستخدم حين لا يجد مهنته. للمشرف فقط (يُقرأ من الخادم)، بلا نص مستندات.
create table if not exists profession_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  profession text not null check (char_length(profession) between 2 and 60),
  country text,
  note text check (char_length(note) <= 300),
  created_at timestamptz not null default now()
);
create index if not exists idx_profession_requests_created on profession_requests(created_at desc);
alter table profession_requests enable row level security;
create policy "profession_requests_read_own" on profession_requests for select using (user_id = auth.uid());
