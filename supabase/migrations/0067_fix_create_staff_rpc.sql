-- MELA 0067: Fix create_staff_member() RPC.
--
-- The RPC called get_effective_plan(p_owner_id) — the owner-based variant
-- that was replaced in migration 0030 with get_effective_plan(p_business_id).
-- This caused every staff creation to fail with "function not found" (500/400).
--
-- Also: plan_limits may have empty rows, and max_staff may not exist on all
-- database states. The fix makes the staff limit check robust against missing
-- plan data: if no limit row is found, default to 5 for free and unlimited
-- for premium/trial, so staff creation is never permanently blocked by a
-- missing seed row.

-- ── 1. Ensure plan_limits has max_staff and seed rows ────────────────────────

alter table public.plan_limits
  add column if not exists max_staff integer not null default 5;

insert into public.plan_limits
  (plan, max_products, max_sales_per_month, max_customers, max_suppliers,
   max_purchases_per_month, inventory_history_days, advanced_reports, max_staff)
values
  ('free',    50,         100,         50,   5,  10,  30,   false, 5),
  ('premium', 2147483647, 2147483647, 2147483647, 2147483647, 2147483647, 3650, true, 2147483647)
on conflict (plan) do update
  set max_staff = excluded.max_staff;

-- ── 2. Rewrite create_staff_member() to use business-based plan lookup ────────

create or replace function public.create_staff_member(
  p_owner_id    uuid,
  p_business_id uuid,
  p_name        text,
  p_role        text,
  p_pin_hash    text,
  p_permissions jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_staff  record;
  v_count  int;
  v_max    int;
  v_plan   text;
begin
  -- 1. Caller must be the authenticated owner
  if auth.uid() is null or auth.uid() <> p_owner_id then
    raise exception 'Unauthorized';
  end if;

  -- 2. Validate inputs
  if trim(p_name) = '' then
    raise exception 'Name is required';
  end if;
  if p_pin_hash = '' then
    raise exception 'PIN hash is required';
  end if;
  if p_role not in ('manager','cashier','inventory','accountant') then
    raise exception 'Invalid role: %', p_role;
  end if;

  -- 3. Verify owner owns this business (and it is not a Personal workspace)
  if not exists (
    select 1 from public.businesses
    where id = p_business_id
      and owner_id = p_owner_id
      and type <> 'personal'
  ) then
    raise exception 'Business not found or access denied';
  end if;

  -- 4. Check staff limit using business-based plan lookup
  --    Uses get_effective_plan(business_id) which is the current signature
  --    since migration 0030 replaced the owner-based variant.
  v_plan := public.get_effective_plan(p_business_id);

  select count(*) into v_count
  from public.staff_members
  where owner_id = p_owner_id
    and business_id = p_business_id
    and status = 'active';

  select max_staff into v_max
  from public.plan_limits
  where plan = v_plan;

  -- If no plan_limits row found, use safe defaults
  if v_max is null then
    v_max := case when v_plan = 'premium' then 2147483647 else 5 end;
  end if;

  if v_count >= v_max then
    raise exception 'Staff limit reached for your plan (%). Upgrade to Premium to add more staff.', v_plan;
  end if;

  -- 5. Insert staff member
  insert into public.staff_members (
    owner_id,
    business_id,
    name,
    role,
    permissions,
    pin_hash,
    synthetic_email,
    auth_user_id,
    status
  ) values (
    p_owner_id,
    p_business_id,
    trim(p_name),
    p_role,
    p_permissions,
    p_pin_hash,
    trim(p_name) || '-' || floor(extract(epoch from now()))::text
      || '-' || substring(gen_random_uuid()::text, 1, 8) || '@mela.staff',
    null,
    'active'
  )
  returning * into v_staff;

  -- 6. Log
  perform public.add_activity_log(
    p_owner_id,
    p_business_id,
    null,
    'staff_created',
    v_staff.id,
    jsonb_build_object('staff_name', v_staff.name, 'role', v_staff.role)
  );

  return to_jsonb(v_staff);
end;
$$;

revoke execute on function public.create_staff_member(uuid,uuid,text,text,text,jsonb) from public;
grant  execute on function public.create_staff_member(uuid,uuid,text,text,text,jsonb) to authenticated;
