-- MELA 0074: Make businesses.phone fully nullable.
--
-- History:
--   0001  phone text not null check (char_length(trim(phone)) between 7 and 20)
--   0060  constraint relaxed to: type = 'personal' OR char_length(trim(phone)) between 7 and 20
--         This allowed personal workspaces to store phone = '' as a workaround.
--
-- Problem:
--   The onboarding "adding new business" flow pre-fills phone from the user's
--   existing workspace. If that workspace is personal (phone = ''), the new
--   non-personal business inherits phone = '', which still fails the constraint
--   because type != 'personal'.
--   The ensure_personal_workspace() RPC also inserts phone = '' explicitly.
--
-- Fix:
--   1. Normalise all existing phone = '' rows to NULL (empty string is meaningless).
--   2. Drop NOT NULL on the column.
--   3. Replace the constraint with: phone IS NULL OR char_length(trim(phone)) between 7 and 20
--      (NULL means "not provided"; a provided value must be valid regardless of type).
--   4. Update ensure_personal_workspace() to insert NULL instead of ''.

-- Step 1: drop NOT NULL first — must precede any NULL writes
alter table public.businesses
  alter column phone drop not null;

-- Step 2: normalise existing empty strings → NULL
update public.businesses
set phone = null
where phone = '';

-- Step 3: replace constraint

alter table public.businesses
  add constraint businesses_phone_check
  check (phone is null or char_length(trim(phone)) between 7 and 20);

-- Step 4: update ensure_personal_workspace() so new personal workspaces
-- also get NULL instead of '' (prevents the same issue on future signups).
create or replace function public.ensure_personal_workspace()
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner_id    uuid := auth.uid();
  v_personal_id uuid;
  v_owner_name  text;
  v_language    text;
begin
  if v_owner_id is null then
    raise exception 'Unauthorized';
  end if;

  -- Already exists — return existing id
  select id into v_personal_id
  from public.businesses
  where owner_id = v_owner_id and type = 'personal'
  limit 1;

  if found then
    insert into public.user_profiles (user_id, personal_workspace_id)
    values (v_owner_id, v_personal_id)
    on conflict (user_id) do update
      set personal_workspace_id = v_personal_id
    where public.user_profiles.personal_workspace_id is null;
    return v_personal_id;
  end if;

  -- Resolve name + language from oldest business
  select
    coalesce(owner_name, 'User'),
    coalesce(language,   'en')
  into v_owner_name, v_language
  from public.businesses
  where owner_id = v_owner_id
  order by created_at asc
  limit 1;

  if v_owner_name is null then
    v_owner_name := 'User';
    v_language   := 'en';
  end if;

  insert into public.businesses
    (owner_id, name, type, subtype, owner_name, phone, language, closing_time)
  values
    (v_owner_id, v_owner_name, 'personal', null, v_owner_name, null, v_language, null);

  select id into v_personal_id
  from public.businesses
  where owner_id = v_owner_id and type = 'personal'
  order by created_at desc
  limit 1;

  insert into public.user_profiles (user_id, personal_workspace_id)
  values (v_owner_id, v_personal_id)
  on conflict (user_id) do update
    set personal_workspace_id = v_personal_id;

  insert into public.account_subscriptions
    (owner_id, plan, status, trial_ends_at)
  values
    (v_owner_id, 'standard', 'active', now() + interval '30 days')
  on conflict (owner_id) do nothing;

  declare
    v_email text;
  begin
    select email into v_email from auth.users where id = v_owner_id limit 1;
    perform public.notify_new_signup(v_owner_id, coalesce(v_email, 'unknown'));
  exception when others then null;
  end;

  return v_personal_id;
end;
$$;

grant execute on function public.ensure_personal_workspace() to authenticated;
