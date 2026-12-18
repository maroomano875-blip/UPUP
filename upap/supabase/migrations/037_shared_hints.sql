-- تلميحات مشتركة: تصحيحات يشاركها المستخدم طوعاً ومجهولة الهوية (بلا user_id).
-- لا تدخل في تعليمات أي وكيل إلا بعد موافقة المشرف (status = approved).
create table if not exists shared_hints (
  id uuid primary key default gen_random_uuid(),
  agent_slug text not null check (agent_slug ~ '^[a-z0-9-]{2,60}$'),
  note text not null check (char_length(note) between 3 and 300),
  votes int not null default 1,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now()
);
create index if not exists idx_shared_hints_agent on shared_hints(agent_slug, status);
-- RLS مفعّل بلا سياسات: لا وصول إلا من الخادم (service role)
alter table shared_hints enable row level security;
