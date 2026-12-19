-- 039 admin grant: manual plan activation by the owner (gift, outside payment, compensation)
-- service_role only. Extends the current plan expiry like activate_payment. Writes billing_audit + notification.
create or replace function admin_grant_plan(p_user uuid, p_plan text, p_period text, p_reason text)
returns table (plan_code text, period text, expires_at timestamptz, scope text)
language plpgsql security definer set search_path = public as $$
declare
  pl plans%rowtype;
  v_office uuid;
  v_cur timestamptz;
  v_start timestamptz;
  v_end timestamptz;
  v_span interval;
begin
  if p_user is null then raise exception 'auth_required'; end if;
  if p_period not in ('weekly','monthly','yearly') then raise exception 'invalid_period'; end if;
  if p_reason not in ('gift','manual_payment','compensation','other') then raise exception 'invalid_reason'; end if;
  select * into pl from plans where code = p_plan and is_active;
  if not found then raise exception 'invalid_plan'; end if;
  v_span := case p_period when 'weekly' then interval '7 days' when 'monthly' then interval '1 month' else interval '1 year' end;
  select m.office_id into v_office from office_members m where m.user_id = p_user limit 1;

  if pl.kind = 'individual' then
    if v_office is not null then raise exception 'user_in_office'; end if;
    select max(s.expires_at) into v_cur from user_subscriptions s
      where s.user_id = p_user and s.plan_code = p_plan and s.status = 'active' and s.expires_at > now();
    v_start := greatest(now(), coalesce(v_cur, now()));
    v_end := v_start + v_span;
    insert into user_subscriptions (user_id, plan_code, period, status, started_at, expires_at)
      values (p_user, p_plan, p_period, 'active', v_start, v_end);
    scope := 'individual';
  else
    if v_office is null then raise exception 'no_office'; end if;
    select max(s.expires_at) into v_cur from office_subscriptions s
      where s.office_id = v_office and s.plan_code = p_plan and s.status = 'active' and s.expires_at > now();
    v_start := greatest(now(), coalesce(v_cur, now()));
    v_end := v_start + v_span;
    insert into office_subscriptions (office_id, plan_code, period, status, started_at, expires_at)
      values (v_office, p_plan, p_period, 'active', v_start, v_end);
    scope := 'office';
  end if;

  insert into billing_audit (order_id, user_id, action, meta)
    values (null, p_user, 'admin_grant',
            jsonb_build_object('plan', p_plan, 'period', p_period, 'reason', p_reason, 'scope', scope, 'expires_at', v_end));
  insert into notifications (user_id, kind, meta)
    values (p_user, 'subscribed', jsonb_build_object('plan', p_plan, 'period', p_period, 'expires_at', v_end, 'gift', p_reason = 'gift'));

  plan_code := p_plan; period := p_period; expires_at := v_end;
  return next;
end $$;
revoke all on function admin_grant_plan(uuid, text, text, text) from public, anon, authenticated;
grant execute on function admin_grant_plan(uuid, text, text, text) to service_role;
