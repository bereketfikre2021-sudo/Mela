-- MELA 0048: admin_grant_subscription() RPC.
--
-- Gives an admin a way to grant premium to any business without hitting
-- RLS on the subscriptions table. Runs security definer so it bypasses
-- row-level security entirely.

create or replace function public.admin_grant_subscription(
  p_business_id  uuid,
  p_duration_days int
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner_id  uuid;
  v_period_end timestamptz;
begin
  -- Caller must be an admin
  if not public.is_admin() then
    raise exception 'Unauthorized: admin access required';
  end if;

  -- Resolve owner from business
  select owner_id into v_owner_id
  from public.businesses
  where id = p_business_id;

  if not found then
    raise exception 'Business not found: %', p_business_id;
  end if;

  v_period_end := now() + (p_duration_days || ' days')::interval;

  insert into public.subscriptions
    (business_id, owner_id, plan, status, current_period_start, current_period_end, grace_ends_at)
  values
    (p_business_id, v_owner_id, 'premium', 'active', now(), v_period_end, null)
  on conflict (business_id) do update
    set plan                 = 'premium',
        status               = 'active',
        current_period_start = now(),
        current_period_end   = v_period_end,
        grace_ends_at        = null,
        updated_at           = now();
end;
$$;

-- Only authenticated users can call it (is_admin() check is inside)
revoke all on function public.admin_grant_subscription(uuid, int) from public;
grant execute on function public.admin_grant_subscription(uuid, int) to authenticated;
