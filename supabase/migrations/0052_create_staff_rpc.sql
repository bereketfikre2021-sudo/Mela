-- MELA 0052: create_staff_member() RPC
--
-- Replaces the Edge Function for staff creation.
-- The Edge Function required a service_role deployment which blocked CORS
-- from production domains. Since MELA staff authentication is PIN-based
-- (client-side SHA-256 comparison), no synthetic Supabase Auth account
-- is needed — staff access is controlled entirely by the pin_hash field.
--
-- This RPC runs SECURITY DEFINER so it can INSERT into staff_members
-- (which has no client INSERT policy) while still enforcing all checks.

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
  v_staff record;
  v_count int;
  v_max   int;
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

  -- 3. Verify owner owns this business
  if not exists (
    select 1 from public.businesses
    where id = p_business_id and owner_id = p_owner_id
  ) then
    raise exception 'Business not found or access denied';
  end if;

  -- 4. Check staff limit
  select count(*) into v_count
  from public.staff_members
  where owner_id = p_owner_id and status = 'active';

  select max_staff into v_max
  from public.plan_limits
  where plan = public.get_effective_plan(p_owner_id);

  if v_count >= v_max then
    raise exception 'Staff limit reached for your plan. Upgrade to Premium to add more staff.';
  end if;

  -- 5. Insert staff member (no synthetic auth account needed)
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
    -- synthetic_email is NOT NULL unique — generate a placeholder that won't collide
    trim(p_name) || '-' || floor(extract(epoch from now()))::text || '@mela.staff',
    null,  -- no auth account
    'active'
  )
  returning * into v_staff;

  -- 6. Log the creation
  perform public.add_activity_log(
    p_owner_id,
    p_business_id,
    null,
    'staff_created',
    v_staff.id,
    jsonb_build_object('staff_name', trim(p_name), 'role', p_role)
  );

  return row_to_json(v_staff)::jsonb;
end;
$$;

revoke execute on function public.create_staff_member(uuid,uuid,text,text,text,jsonb) from public;
grant  execute on function public.create_staff_member(uuid,uuid,text,text,text,jsonb) to authenticated;
