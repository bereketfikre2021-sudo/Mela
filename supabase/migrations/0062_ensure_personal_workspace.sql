-- MELA 0062: Ensure every owner has exactly one personal workspace.
--
-- Some users who registered before 0055, or whose 0055 backfill silently
-- failed (e.g. phone-length violation fixed in 0060), have businesses but
-- no personal workspace. This migration:
--   1. Creates a personal workspace for every owner missing one (service-role,
--      bypasses the check_business_limit trigger and phone constraint).
--   2. Backfills user_profiles.personal_workspace_id.
--   3. Creates a user-callable RPC ensure_personal_workspace() so the frontend
--      can self-heal on login without needing service-role access.

-- ── 1. Backfill any missing personal workspaces ───────────────────────────────

do $$
declare
  r            record;
  v_personal_id uuid;
  v_owner_name  text;
  v_language    text;
begin
  execute 'alter table public.businesses disable trigger trg_check_business_limit';
  begin
    for r in
      select distinct b.owner_id
      from public.businesses b
      where b.owner_id not in (
        select owner_id from public.businesses where type = 'personal'
      )
    loop
      select
        coalesce(owner_name, 'User'),
        coalesce(language,   'en')
      into v_owner_name, v_language
      from public.businesses
      where owner_id = r.owner_id
      order by created_at asc
      limit 1;

      insert into public.businesses
        (owner_id, name, type, subtype, owner_name, phone, language, closing_time)
      values
        (r.owner_id, v_owner_name, 'personal', null, v_owner_name, '', v_language, null)
      returning id into v_personal_id;

      insert into public.user_profiles (user_id, personal_workspace_id)
      values (r.owner_id, v_personal_id)
      on conflict (user_id) do update
        set personal_workspace_id = v_personal_id
      where public.user_profiles.personal_workspace_id is null;
    end loop;
  exception when others then
    execute 'alter table public.businesses enable trigger trg_check_business_limit';
    raise;
  end;
  execute 'alter table public.businesses enable trigger trg_check_business_limit';
end;
$$;

-- ── 2. ensure_personal_workspace() — authenticated user calls this on login ───
-- Called by the frontend when it detects businesses.length > 0 but no
-- personal workspace exists. Creates the missing personal workspace
-- atomically and returns the new workspace id.
-- If the workspace already exists it returns the existing id (idempotent).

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
    -- Ensure user_profiles pointer is set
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

  -- Fallback for accounts with no businesses yet (personal-only new users)
  if v_owner_name is null then
    v_owner_name := 'User';
    v_language   := 'en';
  end if;

  -- Disable limit trigger for this insert (personal is exempt)
  -- Cannot ALTER TABLE inside a function body in Postgres, so we insert
  -- with a direct bypass: check_business_limit only raises for type != 'personal'
  -- The updated trigger already skips personal inserts, so this is safe.
  insert into public.businesses
    (owner_id, name, type, subtype, owner_name, phone, language, closing_time)
  values
    (v_owner_id, v_owner_name, 'personal', null, v_owner_name, '', v_language, null)
  returning id into v_personal_id;

  -- Link in user_profiles
  insert into public.user_profiles (user_id, personal_workspace_id)
  values (v_owner_id, v_personal_id)
  on conflict (user_id) do update
    set personal_workspace_id = v_personal_id;

  -- Ensure account_subscriptions row exists
  insert into public.account_subscriptions
    (owner_id, plan, status, trial_ends_at)
  values
    (v_owner_id, 'standard', 'active', now() + interval '30 days')
  on conflict (owner_id) do nothing;

  -- Fire new-signup notification (only on first-ever provisioning, not on repair)
  -- We know this is a fresh account because we just created their personal workspace.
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
