-- فحوصات المراقبة الذاتية اليومية (الفواتير الذهبية + اختبار مزوّد الذكاء الاصطناعي).
-- لا بيانات مستخدمين هنا إطلاقاً: أعداد ونتائج فقط. الكتابة والقراءة من الخادم (service role).
create table if not exists health_checks (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  kind text not null check (kind in ('golden','ai')),
  ok boolean not null,
  passed int not null default 0,
  failed int not null default 0,
  note text
);
create index if not exists idx_health_checks_at on health_checks(at desc);
alter table health_checks enable row level security;
-- لا سياسات: لا وصول للعملاء المباشرين، الخادم فقط.
