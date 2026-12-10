-- MELA 0059 (revised): Secure RPC authorization — CRITICAL security fix.
--
-- Live staging testing found that Supabase's bootstrap grants EXECUTE on
-- public-schema functions to the `anon` and `authenticated` roles via
-- default privileges, so `REVOKE ... FROM public` in earlier migrations
-- left those direct role grants intact. Consequences confirmed live:
--
--   * activate_subscription(business, option, payment) executed for ANON —
--     only a null option id stopped it. Option ids are public via
--     get_active_billing_options, so any user could self-activate
--     Premium for free. (Pre-existing since 0039.)
--   * activate_account_subscription(owner, plan, cycle, payment) executed
--     for ANON — failed only on the owner FK.
--   * get_account_plan(owner) returned any user's plan tier to ANON.
--
-- DESIGN NOTE (from the Phase-1 audit):
--   The admin panel (src/admin) calls activate_subscription as an
--   AUTHENTICATED user (anon-key client + admin session + x-admin-client
--   header). A blanket revoke from `authenticated` would break payment
--   approval. The correct pattern — used by migration 0026 originally —
--   is an internal is_admin() guard with EXECUTE granted to
--   authenticated. is_admin() checks the server-side admin_users
--   allow-list (migration 0018) and cannot be spoofed via headers.
--   service_role is additionally allowed via its signed-JWT role claim.
--
-- Trigger functions (check_business_limit,
-- provision_personal_and_account_subscription) are NOT revoked: they
-- return `trigger` so PostgREST cannot invoke them, and revoking their
-- grants risks breaking user DML.

-- ── 1. Shared authorization guard ────────────────────────────────────────────

create or replace function public.rpc_caller_is_privileged()
returns boolean
language sql
stable
set search_path = public
as $$
  -- NULL-safe: if auth.jwt() is unavailable, coalesce to FALSE so the
  -- guard can never silently pass (NULL OR ... would make `if not ...`
  -- a no-op).
  select coalesce((auth.jwt() ->> 'role') = 'service_role', false)
      or coalesce(exists (
        select 1 from public.admin_users where user_id = auth.uid()
      ), false);
$$;
grant execute on function public.rpc_caller_is_privileged() to authenticated, service_role;

-- ── 2. Legacy activate_subscription — 3-arg (migration 0039) ──────────────────

create or replace function public.activate_subscription(
  p_business_id              uuid,
  p_billing_option_id        uuid,
  p_payment_submission_id    uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_period_end    timestamptz;
  v_owner_id      uuid;
  v_duration      int;
begin
  if not public.rpc_caller_is_privileged() then
    raise exception 'Permission denied.';
  end if;

  select duration_months into v_duration
  from public.subscription_billing_options
  where id = p_billing_option_id and is_active = true;

  if not found then
    raise exception 'Invalid or inactive billing option: %', p_billing_option_id;
  end if;

  select owner_id into v_owner_id
  from public.businesses
  where id = p_business_id;

  if v_owner_id is null then
    raise exception 'Business not found: %', p_business_id;
  end if;

  v_period_end := now() + (v_duration || ' months')::interval;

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

  update public.payment_submissions
  set status             = 'approved',
      reviewed_at        = now(),
      billing_option_id  = p_billing_option_id
  where id = p_payment_submission_id;
end;
$$;
revoke execute on function public.activate_subscription(uuid, uuid, uuid) from anon, public;
grant  execute on function public.activate_subscription(uuid, uuid, uuid) to authenticated, service_role;

-- ── 3. Legacy activate_subscription — 4-arg (migrations 0037/0039) ───────────
-- Also repairs the pre-existing broken INSERT (owner_id was missing from
-- the VALUES list — every call raised 42601).

create or replace function public.activate_subscription(
  p_business_id              uuid,
  p_plan                     text,
  p_billing_cycle            text,
  p_payment_submission_id    uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_period_end  timestamptz;
  v_owner_id    uuid;
begin
  if not public.rpc_caller_is_privileged() then
    raise exception 'Permission denied.';
  end if;

  select owner_id into v_owner_id
  from public.businesses
  where id = p_business_id;

  if v_owner_id is null then
    raise exception 'Business not found: %', p_business_id;
  end if;

  v_period_end := case p_billing_cycle
    when 'monthly'   then now() + interval '30 days'
    when 'quarterly' then now() + interval '90 days'
    when 'biannual'  then now() + interval '180 days'
    else                  now() + interval '365 days'
  end;

  insert into public.subscriptions
    (business_id, owner_id, plan, status,
     current_period_start, current_period_end, grace_ends_at)
  values
    (p_business_id, v_owner_id, 'premium', 'active',
     now(), v_period_end, null)
  on conflict (business_id) do update
    set plan                 = 'premium',
        status               = 'active',
        current_period_start = now(),
        current_period_end   = v_period_end,
        grace_ends_at        = null,
        updated_at           = now();

  update public.payment_submissions
  set status      = 'approved',
      reviewed_at = now()
  where id = p_payment_submission_id;
end;
$$;
revoke execute on function public.activate_subscription(uuid, text, text, uuid) from anon, public;
grant  execute on function public.activate_subscription(uuid, text, text, uuid) to authenticated, service_role;

-- ── 4. Account-level activation — 4-arg (migration 0055) ─────────────────────

create or replace function public.activate_account_subscription(
  p_owner_id              uuid,
  p_plan                  text,
  p_billing_cycle         text,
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
  if not public.rpc_caller_is_privileged() then
    raise exception 'Permission denied.';
  end if;

  if p_plan not in ('standard', 'pro', 'premium') then
    raise exception 'Invalid plan: %.', p_plan;
  end if;
  if p_billing_cycle not in ('monthly', 'yearly') then
    raise exception 'Invalid billing_cycle: %.', p_billing_cycle;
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
        trial_ends_at        = null,
        grace_ends_at        = null,
        updated_at           = now();

  if p_payment_submission_id is not null then
    update public.payment_submissions
    set status      = 'approved',
        reviewed_at = now()
    where id = p_payment_submission_id;
  end if;
end;
$$;
revoke execute on function public.activate_account_subscription(uuid, text, text, uuid) from anon, public;
grant  execute on function public.activate_account_subscription(uuid, text, text, uuid) to authenticated, service_role;

-- ── 5. Account-level activation — 3-arg (migration 0056) ─────────────────────

create or replace function public.activate_account_subscription(
  p_owner_id                  uuid,
  p_account_billing_option_id uuid,
  p_payment_submission_id     uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plan        text;
  v_cycle       text;
  v_period_end  timestamptz;
begin
  if not public.rpc_caller_is_privileged() then
    raise exception 'Permission denied.';
  end if;

  select plan, billing_cycle into v_plan, v_cycle
  from public.account_billing_options
  where id = p_account_billing_option_id and is_active = true;

  if not found then
    raise exception 'Invalid or inactive account billing option: %', p_account_billing_option_id;
  end if;

  v_period_end := case v_cycle
    when 'monthly' then now() + interval '30 days'
    else                now() + interval '365 days'
  end;

  insert into public.account_subscriptions
    (owner_id, plan, status, billing_cycle, current_period_start, current_period_end, trial_ends_at)
  values
    (p_owner_id, v_plan, 'active', v_cycle, now(), v_period_end, null)
  on conflict (owner_id) do update
    set plan                 = v_plan,
        status               = 'active',
        billing_cycle        = v_cycle,
        current_period_start = now(),
        current_period_end   = v_period_end,
        trial_ends_at        = null,
        grace_ends_at        = null,
        updated_at           = now();

  if p_payment_submission_id is not null then
    update public.payment_submissions
    set status      = 'approved',
        reviewed_at = now()
    where id = p_payment_submission_id;
  end if;
end;
$$;
revoke execute on function public.activate_account_subscription(uuid, uuid, uuid) from anon, public;
grant  execute on function public.activate_account_subscription(uuid, uuid, uuid) to authenticated, service_role;

-- ── 6. Plan disclosure — get_account_plan ────────────────────────────────────
-- No frontend caller; only SECURITY DEFINER internal callers (they execute
-- as the table owner and need no role grant). Fully restricted.

revoke execute on function public.get_account_plan(uuid) from anon, authenticated, public;
grant  execute on function public.get_account_plan(uuid) to service_role;

-- ── 7. Admin policies on account_subscriptions ──────────────────────────────
-- The admin panel reads and writes account_subscriptions directly
-- (getAccountSubscriptionForOwner / activateAccountSubscriptionAdmin /
-- extendAccountSubscription). 0055 created only an owner-SELECT policy, so
-- those admin operations would fail RLS. is_admin() verifies the server-side
-- admin_users allow-list, not a spoofable header.

drop policy if exists "admins select account subscriptions" on public.account_subscriptions;
create policy "admins select account subscriptions"
  on public.account_subscriptions for select
  using (public.is_admin());

drop policy if exists "admins insert account subscriptions" on public.account_subscriptions;
create policy "admins insert account subscriptions"
  on public.account_subscriptions for insert
  with check (public.is_admin());

drop policy if exists "admins update account subscriptions" on public.account_subscriptions;
create policy "admins update account subscriptions"
  on public.account_subscriptions for update
  using (public.is_admin())
  with check (public.is_admin());

-- ── 8. Verification queries for the operator ─────────────────────────────────
--
-- 8a. No activation/plan function remains executable by anon.
--     Expected: 0 rows.
--
--   select p.proname, r.rolname
--   from pg_proc p
--   join pg_namespace n on n.oid = p.pronamespace
--   cross join pg_roles r
--   where n.nspname = 'public'
--     and p.proname in ('activate_subscription', 'activate_account_subscription',
--                       'get_account_plan')
--     and r.rolname in ('anon')
--     and has_function_privilege(r.rolname, p.oid, 'EXECUTE');
--
-- 8b. Authenticated may call the activation functions (guarded internally
--     by is_admin / service_role). Expected: 2 rows for
--     activate_subscription, 2 for activate_account_subscription.
--
--   select p.proname, r.rolname
--   from pg_proc p
--   join pg_namespace n on n.oid = p.pronamespace
--   cross join pg_roles r
--   where n.nspname = 'public'
--     and p.proname in ('activate_subscription', 'activate_account_subscription')
--     and r.rolname = 'authenticated'
--     and has_function_privilege(r.rolname, p.oid, 'EXECUTE');
