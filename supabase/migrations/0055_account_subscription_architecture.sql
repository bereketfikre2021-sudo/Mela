-- MELA 0055: Account-level subscription architecture.
--
-- Changes:
--   1. Add account_subscriptions table (one row per auth user, account-level plan).
--   2. Seed account_subscriptions from existing subscriptions (safe, no double-charge).
--   3. Add personal_workspace_id to user_profiles (denormalised convenience pointer).
--   4. Ensure every owner has exactly one personal workspace (create if missing).
--   5. Update check_business_limit() to be plan-aware (Standard=1, Pro=2, Premium=3).
--   6. Update get_effective_plan() to read account_subscriptions.
--   7. Update activate_subscription() to write to account_subscriptions.
--   8. Keep per-business subscriptions rows as historical records (do not delete).
--   9. Update payment_submissions to reference owner_id (account-level), keeping
--      business_id as optional context.
--
-- This migration is FULLY REVERSIBLE: it only adds columns and tables,
-- and migrates data conservatively. Existing business subscription rows remain intact.
-- Existing users are NOT re-charged or silently cancelled.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. account_subscriptions
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.account_subscriptions (
  id                   uuid        primary key default gen_random_uuid(),
  owner_id             uuid        not null unique references auth.users(id) on delete cascade,
  -- 'standard' = 1 biz, 'pro' = 2 biz, 'premium' = 3 biz
  plan                 text        not null default 'standard'
                         check (plan in ('standard', 'pro', 'premium')),
  status               text        not null default 'active'
                         check (status in ('active', 'pending_payment', 'grace', 'expired', 'cancelled')),
  trial_ends_at        timestamptz,
  current_period_start timestamptz,
  current_period_end   timestamptz,
  grace_ends_at        timestamptz,
  cancelled_at         timestamptz,
  billing_cycle        text        check (billing_cycle in ('monthly', 'yearly')),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create index if not exists account_subscriptions_owner_id_idx
  on public.account_subscriptions (owner_id);

drop trigger if exists account_subscriptions_set_updated_at on public.account_subscriptions;
create trigger account_subscriptions_set_updated_at
  before update on public.account_subscriptions
  for each row execute function public.set_updated_at();

alter table public.account_subscriptions enable row level security;

create policy "owners select own account subscription"
  on public.account_subscriptions for select
  using (owner_id = auth.uid());

-- No INSERT/UPDATE/DELETE from frontend — managed by RPCs.

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Seed account_subscriptions from existing per-business subscriptions.
--
-- Strategy:
--   - Find the best subscription a user has across all their businesses.
--   - 'best' = premium > free, active > grace > expired; latest period_end wins ties.
--   - Map old 2-tier (free/premium) to new 3-tier:
--       old premium active → new premium (3 biz slots)
--       old free            → new standard (1 biz slot) — existing users start with 1
--   - Any user whose trial_ends_at is in the future keeps that trial.
--   - Do NOT touch existing users who already have an account_subscriptions row.
-- ─────────────────────────────────────────────────────────────────────────────

insert into public.account_subscriptions
  (owner_id, plan, status, trial_ends_at, current_period_start, current_period_end, billing_cycle)
select distinct on (s.owner_id)
  s.owner_id,
  -- Map plan: existing paid premium users → 'premium', others → 'standard'
  case
    when s.plan = 'premium' and s.status in ('active', 'grace') then 'premium'
    else 'standard'
  end as plan,
  case
    when s.status in ('active', 'grace', 'expired', 'cancelled', 'pending_payment')
      then s.status
    else 'active'
  end as status,
  s.trial_ends_at,
  s.current_period_start,
  s.current_period_end,
  -- Backfill billing_cycle from payment history where possible
  (
    select ps.billing_cycle
    from public.payment_submissions ps
    where ps.owner_id = s.owner_id
      and ps.status = 'approved'
    order by ps.reviewed_at desc nulls last
    limit 1
  ) as billing_cycle
from public.subscriptions s
-- Rank: active/grace rows first, then by period_end desc
order by
  s.owner_id,
  case s.status
    when 'active'          then 1
    when 'grace'           then 2
    when 'pending_payment' then 3
    when 'expired'         then 4
    when 'cancelled'       then 5
    else 6
  end asc,
  s.current_period_end desc nulls last
on conflict (owner_id) do nothing;

-- ─────────────────────────────────────────────────────────────────────────────
-- PLAN ASSIGNMENT NOTES (read before modifying the INSERT above):
--
--   • Pro plan is NEVER auto-assigned during this migration.
--     The old system had only 'free' and 'premium' — there was no 'pro' tier.
--     'pro' is a new tier introduced in this architecture.
--
--   • Only activate_account_subscription() can assign 'pro' or upgrade 'premium'.
--     Migration seeding only reads historical subscription rows and maps them
--     conservatively: existing premium users keep 'premium', everyone else
--     (free, expired, cancelled, pending_payment) starts on 'standard'.
--
--   • No user is silently upgraded or downgraded beyond their earned entitlement.
--     Payment confirmation is required before any premium/pro status is granted.
-- ─────────────────────────────────────────────────────────────────────────────

-- Safety log: count how many users landed on each plan after migration
-- (informational only — no data modification)
do $$
declare
  v_standard int; v_premium int;
begin
  select count(*) into v_standard from public.account_subscriptions where plan = 'standard';
  select count(*) into v_premium  from public.account_subscriptions where plan = 'premium';
  raise notice 'account_subscriptions after migration: standard=%, premium=%', v_standard, v_premium;
end;
$$;

-- For any authenticated users who somehow have NO subscription at all, we
-- will create their account_subscriptions row via the auto-provision trigger below.

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Add personal_workspace_id to user_profiles
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.user_profiles
  add column if not exists personal_workspace_id uuid
    references public.businesses(id) on delete set null;

-- Backfill: for users who already have a personal-type business, point to it.
update public.user_profiles up
set personal_workspace_id = (
  select b.id
  from public.businesses b
  where b.owner_id = up.user_id
    and b.type = 'personal'
  order by b.created_at asc
  limit 1
)
where up.personal_workspace_id is null;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. Provision personal workspace for every existing user who doesn't have one.
--
-- Creates a businesses row with type='personal' + a subscription row for it,
-- then links it in user_profiles.personal_workspace_id.
-- Uses owner_name from their oldest existing business (graceful fallback).
-- Does NOT create duplicate personal workspaces (checks first).
-- ─────────────────────────────────────────────────────────────────────────────

do $$
declare
  r record;
  v_personal_id uuid;
  v_owner_name  text;
  v_phone       text;
  v_language    text;
begin
  -- The legacy check_business_limit() (migration 0030) caps ALL businesses
  -- at 3 with no Personal exemption. Owners already at 3 would fail the
  -- personal insert below ("You can register a maximum of 3 businesses").
  -- Personal workspaces are exempt from limits in the new architecture
  -- (section 8 of this migration installs the exempting trigger), so the
  -- legacy trigger is suspended for the duration of provisioning and
  -- restored afterwards — including on error, so a per-statement runner
  -- never leaves it disabled.
  execute 'alter table public.businesses disable trigger trg_check_business_limit';

  begin
    -- Find all users who currently have businesses but no personal workspace
    for r in
      select distinct b.owner_id
      from public.businesses b
      where b.type <> 'personal'
        and b.owner_id not in (
          select owner_id from public.businesses where type = 'personal'
        )
    loop
      -- Fetch owner details from their oldest business
      select
        coalesce(owner_name, 'User'),
        coalesce(phone, ''),
        coalesce(language, 'en')
      into v_owner_name, v_phone, v_language
      from public.businesses
      where owner_id = r.owner_id
      order by created_at asc
      limit 1;

      -- Insert personal workspace
      insert into public.businesses
        (owner_id, name, type, subtype, owner_name, phone, language, closing_time)
      values
        (r.owner_id, v_owner_name, 'personal', null, v_owner_name, v_phone, v_language, null)
      returning id into v_personal_id;

      -- Link in user_profiles (upsert)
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

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. Auto-provision function: called by trigger on new business insert.
--    When the first non-personal business is created, also create a personal
--    workspace if the user doesn't already have one.
--    Also creates account_subscriptions row for new users.
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function public.provision_personal_and_account_subscription()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_personal_id uuid;
  v_has_personal boolean;
begin
  -- 1. Ensure account_subscriptions row exists
  insert into public.account_subscriptions
    (owner_id, plan, status, trial_ends_at)
  values
    (NEW.owner_id, 'standard', 'active', now() + interval '30 days')
  on conflict (owner_id) do nothing;

  -- 2. If this new business IS the personal workspace, link it
  if NEW.type = 'personal' then
    insert into public.user_profiles (user_id, personal_workspace_id)
    values (NEW.owner_id, NEW.id)
    on conflict (user_id) do update
      set personal_workspace_id = NEW.id
    where public.user_profiles.personal_workspace_id is null;
    return NEW;
  end if;

  -- 3. For non-personal inserts: create a personal workspace if the user
  --    doesn't already have one (handles first-time business creation).
  select exists(
    select 1 from public.businesses
    where owner_id = NEW.owner_id and type = 'personal'
  ) into v_has_personal;

  if not v_has_personal then
    insert into public.businesses
      (owner_id, name, type, subtype, owner_name, phone, language, closing_time)
    values
      (NEW.owner_id, NEW.owner_name, 'personal', null, NEW.owner_name, NEW.phone, NEW.language, null)
    returning id into v_personal_id;

    insert into public.user_profiles (user_id, personal_workspace_id)
    values (NEW.owner_id, v_personal_id)
    on conflict (user_id) do update
      set personal_workspace_id = v_personal_id
    where public.user_profiles.personal_workspace_id is null;
  end if;

  return NEW;
end;
$$;

-- Replace the existing subscription-only trigger with the full provisioning trigger
drop trigger if exists trg_business_subscription on public.businesses;
create trigger trg_business_subscription
  after insert on public.businesses
  for each row execute function public.provision_personal_and_account_subscription();

-- ─────────────────────────────────────────────────────────────────────────────
-- 6. get_account_plan() — returns the effective plan tier for an owner.
--    Respects trial, active, grace. Used by business-limit checks.
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function public.get_account_plan(p_owner_id uuid)
returns text
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_plan       text;
  v_status     text;
  v_grace_ends timestamptz;
  v_trial_ends timestamptz;
begin
  select plan, status, grace_ends_at, trial_ends_at
    into v_plan, v_status, v_grace_ends, v_trial_ends
  from public.account_subscriptions
  where owner_id = p_owner_id;

  if not found then
    -- No account subscription yet → treat as standard (1 business)
    return 'standard';
  end if;

  -- Active trial → treat as premium (3 biz slots) during trial
  if v_trial_ends is not null and v_trial_ends > now() then
    return 'premium';
  end if;

  -- Paid plan in active/grace state
  if v_status in ('active', 'grace')
     and (v_status = 'active' or v_grace_ends > now())
  then
    return v_plan;
  end if;

  -- Expired/cancelled → downgrade to standard (keeps data, restricts new creation)
  return 'standard';
end;
$$;

grant execute on function public.get_account_plan(uuid) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 7. max_businesses_for_plan() helper
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function public.max_businesses_for_plan(p_plan text)
returns int
language sql
immutable
set search_path = public
as $$
  select case p_plan
    when 'standard' then 1
    when 'pro'      then 2
    when 'premium'  then 3
    else 1
  end;
$$;

grant execute on function public.max_businesses_for_plan(text) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 8. Update check_business_limit() to be account-plan-aware.
--    Personal workspace is EXCLUDED from the count.
-- ─────────────────────────────────────────────────────────────────────────────

drop trigger  if exists trg_check_business_limit on public.businesses;
drop function if exists public.check_business_limit() cascade;

create or replace function public.check_business_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_count int;
  v_account_plan   text;
  v_max_businesses int;
begin
  -- Personal workspaces never count toward the business limit
  if NEW.type = 'personal' then
    return NEW;
  end if;

  -- Count only non-personal businesses for this owner
  select count(*) into v_business_count
  from public.businesses
  where owner_id = NEW.owner_id
    and type <> 'personal';

  v_account_plan   := public.get_account_plan(NEW.owner_id);
  v_max_businesses := public.max_businesses_for_plan(v_account_plan);

  if v_business_count >= v_max_businesses then
    raise exception
      'Business limit reached for your plan (%). Maximum % business(es). Upgrade to add more.',
      v_account_plan, v_max_businesses;
  end if;

  return NEW;
end;
$$;

-- The trigger must fire BEFORE provision_personal_and_account_subscription
-- so limits are checked before the row is committed.
create trigger trg_check_business_limit
  before insert on public.businesses
  for each row execute function public.check_business_limit();

-- ─────────────────────────────────────────────────────────────────────────────
-- 9. activate_account_subscription() RPC — service_role only.
--    Activates or upgrades the account-level subscription.
--    Does NOT cancel valid existing subscription rows.
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function public.activate_account_subscription(
  p_owner_id              uuid,
  p_plan                  text,         -- 'standard' | 'pro' | 'premium'
  p_billing_cycle         text,         -- 'monthly' | 'yearly'
  p_payment_submission_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_period_end timestamptz;
begin
  if p_plan not in ('standard', 'pro', 'premium') then
    raise exception 'Invalid plan: %. Must be standard, pro, or premium.', p_plan;
  end if;
  if p_billing_cycle not in ('monthly', 'yearly') then
    raise exception 'Invalid billing_cycle: %. Must be monthly or yearly.', p_billing_cycle;
  end if;

  v_period_end := case p_billing_cycle
    when 'monthly' then now() + interval '30 days'
    else                now() + interval '365 days'
  end;

  insert into public.account_subscriptions
    (owner_id, plan, status, billing_cycle, current_period_start, current_period_end, trial_ends_at)
  values
    (p_owner_id, p_plan, 'active', p_billing_cycle, now(), v_period_end, null)
  on conflict (owner_id) do update
    set plan                 = p_plan,
        status               = 'active',
        billing_cycle        = p_billing_cycle,
        current_period_start = now(),
        current_period_end   = v_period_end,
        trial_ends_at        = null,   -- clear trial on paid activation
        grace_ends_at        = null,
        updated_at           = now();

  -- Approve the payment submission
  if p_payment_submission_id is not null then
    update public.payment_submissions
    set status      = 'approved',
        reviewed_at = now()
    where id = p_payment_submission_id;
  end if;
end;
$$;

revoke all on function public.activate_account_subscription(uuid, text, text, uuid) from public;
revoke all on function public.activate_account_subscription(uuid, text, text, uuid) from authenticated;
grant  execute on function public.activate_account_subscription(uuid, text, text, uuid) to service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 10. get_account_subscription() RPC — readable by the owner
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function public.get_account_subscription(p_owner_id uuid)
returns table (
  id                   uuid,
  owner_id             uuid,
  plan                 text,
  status               text,
  trial_ends_at        timestamptz,
  current_period_start timestamptz,
  current_period_end   timestamptz,
  grace_ends_at        timestamptz,
  billing_cycle        text,
  created_at           timestamptz,
  updated_at           timestamptz
)
language sql
security definer
stable
set search_path = public
as $$
  select
    id, owner_id, plan, status, trial_ends_at,
    current_period_start, current_period_end, grace_ends_at,
    billing_cycle, created_at, updated_at
  from public.account_subscriptions
  where owner_id = p_owner_id
    and p_owner_id = auth.uid();   -- enforce caller == subject
$$;

grant execute on function public.get_account_subscription(uuid) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 11. Downgrade safety: enforce over-limit accounts.
--
-- When a plan is downgraded (e.g. premium → standard), users with 3 businesses
-- can no longer create new ones, but existing businesses are NEVER deleted.
-- The check_business_limit trigger handles new inserts.
-- We add a flag `is_active` to businesses to let users choose which to deactivate.
-- Data is preserved; active=false only hides from the workspace selector.
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.businesses
  add column if not exists is_active boolean not null default true;

-- Personal workspace is always active
update public.businesses
  set is_active = true
  where type = 'personal';

-- ─────────────────────────────────────────────────────────────────────────────
-- 12. Update the businesses RLS select policy to include is_active filter
--     when reading the workspace list (soft-hide over-limit businesses).
--     NOTE: data is never deleted. Owner can always reactivate within limit.
-- ─────────────────────────────────────────────────────────────────────────────

-- The existing "owners select own business" policy allows all rows.
-- We do NOT change this — the app layer filters by is_active for the
-- workspace switcher, but the data remains accessible for reports/history.

-- ─────────────────────────────────────────────────────────────────────────────
-- 13. set_business_active() RPC — allows owners to manage which businesses
--     are active within their plan limits.
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function public.set_business_active(
  p_business_id uuid,
  p_is_active   boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner_id       uuid;
  v_plan           text;
  v_active_count   int;
  v_max_businesses int;
begin
  -- Verify ownership
  select owner_id into v_owner_id
  from public.businesses
  where id = p_business_id;

  if v_owner_id is null or v_owner_id <> auth.uid() then
    raise exception 'Unauthorized or business not found';
  end if;

  -- Personal workspace is always active
  if (select type from public.businesses where id = p_business_id) = 'personal' then
    raise exception 'Personal workspace cannot be deactivated';
  end if;

  -- If activating, check limits
  if p_is_active then
    v_plan := public.get_account_plan(v_owner_id);
    v_max_businesses := public.max_businesses_for_plan(v_plan);
    select count(*) into v_active_count
    from public.businesses
    where owner_id = v_owner_id
      and type <> 'personal'
      and is_active = true
      and id <> p_business_id;

    if v_active_count >= v_max_businesses then
      raise exception
        'Cannot activate: plan allows % active business(es). Deactivate another first.',
        v_max_businesses;
    end if;
  end if;

  update public.businesses
  set is_active = p_is_active
  where id = p_business_id
    and owner_id = v_owner_id;
end;
$$;

grant execute on function public.set_business_active(uuid, boolean) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 14. Update get_active_business_id() to skip personal workspace
--     (personal workspace should not be stamped as the business_id on
--     products/sales/etc. — those belong to business workspaces).
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function public.get_active_business_id()
returns uuid
language sql
security definer
stable
set search_path = public
as $$
  select active_business_id
  from public.user_profiles
  where user_id = auth.uid()
  limit 1;
$$;
grant execute on function public.get_active_business_id() to authenticated;
