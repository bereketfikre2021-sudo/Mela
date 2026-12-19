-- MELA 0069: Single-plan (Premium-only) subscription hardening.
--
-- The product now sells exactly one plan: Premium. Standard is the internal
-- free/trial tier (never purchasable), Pro exists only as a legacy label for
-- accounts grandfathered before this change.
--
-- This migration fixes every flaw found in the premium-only audit:
--
--   F1. get_effective_plan() only read the legacy per-business subscriptions
--       row. Businesses created after migration 0055 have no such row, so
--       trial/paid-Premium accounts were treated as 'free' and hit wrongful
--       product-insert 403s. It now resolves the owner and consults
--       account_subscriptions FIRST, falling back to the legacy row.
--
--   F2. Paid Premium never lapsed: neither get_effective_plan() nor
--       get_account_plan() checked current_period_end / grace_ends_at, so a
--       single approved payment granted Premium forever. Both now honour the
--       period end plus a 3-day grace window.
--
--   F3. During trial, get_account_plan() returned 'premium', granting
--       3 business slots at the DB level while the UI caps trial at 1.
--       Direct API calls could bypass the client cap. Trial now resolves to
--       the account's real plan ('standard' → 1 slot).
--
--   F4. The 0066 insert policies skipped ALL limit checks whenever
--       business_id was null (the auto-stamp trigger fills it afterwards),
--       which allowed unlimited products/customers/suppliers inserts on the
--       free tier by simply omitting business_id. Policies now resolve the
--       target business (row value or active pointer), require that business
--       to belong to the caller, and always run the limit check.
--
--   F5. user_profiles update policy let an owner set active_business_id /
--       personal_workspace_id to ANY row (including other owners' businesses),
--       poisoning limit checks and auto-stamping. Both pointers are now
--       constrained to businesses owned by the caller.
--
--   F6. check_staff_limit() still called the business-scoped
--       get_effective_plan(p_owner_id) with an owner id, always resolving to
--       'free' and blocking staff reactivation. It now derives the tier from
--       get_account_plan() and maps premium/pro → premium limits.
--
--   F7. get_account_plan() leaked any owner's tier to any authenticated
--       caller. It now requires caller == subject (or privileged/admin).
--
--   F8. Standard and Pro billing options were still purchasable. All
--       non-premium options are deactivated; premium monthly + yearly
--       options are guaranteed to exist and stay active.
--
--   F9. Legacy pre-0055 per-business trial rows could extend a user's trial
--       beyond the single account-level trial. Plan resolution is now
--       account-first, so legacy rows can no longer outrun the account trial.

-- ── 1. Billing options: Premium-only storefront ─────────────────────────────

update public.account_billing_options
   set is_active = false,
       is_featured = false
 where plan <> 'premium';

update public.account_billing_options
   set is_featured = (billing_cycle = 'monthly')
 where plan = 'premium';

-- Guarantee active premium monthly/yearly options even on a fresh or wiped
-- options table, so the purchase path can never dead-end.
insert into public.account_billing_options
  (plan, billing_cycle, price_etb, is_active, is_featured, display_order, badge_text)
select 'premium', 'monthly', 1200, true, true, 1, null
where not exists (
  select 1 from public.account_billing_options
  where plan = 'premium' and billing_cycle = 'monthly' and is_active
);

insert into public.account_billing_options
  (plan, billing_cycle, price_etb, is_active, is_featured, display_order, badge_text)
select 'premium', 'yearly', 12000, true, false, 2, 'Save 17%'
where not exists (
  select 1 from public.account_billing_options
  where plan = 'premium' and billing_cycle = 'yearly' and is_active
);

-- ── 2. get_effective_plan(): account-first, honours expiry + grace ──────────

create or replace function public.get_effective_plan(p_business_id uuid)
returns text
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_owner_id   uuid;
  v_plan       text;
  v_status     text;
  v_trial_ends timestamptz;
  v_period_end timestamptz;
  v_grace_ends timestamptz;
begin
  select owner_id into v_owner_id
  from public.businesses
  where id = p_business_id;

  if v_owner_id is null then
    return 'free';
  end if;

  -- Account-level row is authoritative when it exists (F1, F9).
  select plan, status, trial_ends_at, current_period_end, grace_ends_at
    into v_plan, v_status, v_trial_ends, v_period_end, v_grace_ends
  from public.account_subscriptions
  where owner_id = v_owner_id;

  if found then
    -- Active trial (+ 3-day grace) → full premium features.
    if v_trial_ends is not null and v_trial_ends + interval '3 days' > now() then
      return 'premium';
    end if;

    -- Paid premium/pro counts only while the period (or grace) is still open.
    if v_plan in ('premium', 'pro')
       and v_status in ('active', 'grace')
       and coalesce(v_grace_ends, v_period_end) is not null
       and coalesce(v_grace_ends, v_period_end) > now()
    then
      return 'premium';
    end if;

    return 'free';
  end if;

  -- Legacy per-business row fallback (pre-0055 businesses).
  select plan, status, trial_ends_at, current_period_end, grace_ends_at
    into v_plan, v_status, v_trial_ends, v_period_end, v_grace_ends
  from public.subscriptions
  where business_id = p_business_id;

  if not found then
    return 'free';
  end if;

  if v_trial_ends is not null and v_trial_ends + interval '3 days' > now() then
    return 'premium';
  end if;

  if v_plan = 'premium'
     and v_status in ('active', 'grace')
     and coalesce(v_grace_ends, v_period_end) is not null
     and coalesce(v_grace_ends, v_period_end) > now()
  then
    return 'premium';
  end if;

  return 'free';
end;
$$;

grant execute on function public.get_effective_plan(uuid) to authenticated;

-- ── 3. get_account_plan(): trial = real slots, paid honours expiry, guarded ─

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
  v_period_end timestamptz;
begin
  -- F7: only the subject (or a privileged/admin caller) may read a tier.
  if auth.uid() is not null
     and p_owner_id is distinct from auth.uid()
     and not public.rpc_caller_is_privileged()
  then
    raise exception 'Permission denied.';
  end if;

  select plan, status, grace_ends_at, trial_ends_at, current_period_end
    into v_plan, v_status, v_grace_ends, v_trial_ends, v_period_end
  from public.account_subscriptions
  where owner_id = p_owner_id;

  if not found then
    return 'standard';
  end if;

  -- F3: trial keeps the account's real slot count (standard = 1).
  -- Feature unlocks during trial come from get_effective_plan(), not here.
  if v_trial_ends is not null and v_trial_ends > now() then
    return case when v_plan in ('pro', 'premium') then v_plan else 'standard' end;
  end if;

  -- F2: paid plan valid only while the period (or grace) is open.
  if v_status in ('active', 'grace')
     and coalesce(v_grace_ends, v_period_end) is not null
     and coalesce(v_grace_ends, v_period_end) > now()
  then
    return v_plan;
  end if;

  return 'standard';
end;
$$;

grant execute on function public.get_account_plan(uuid) to authenticated;

-- ── 4. check_staff_limit(): derive tier from the account plan (F6) ──────────

create or replace function public.check_staff_limit(p_owner_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count     int;
  v_max       int;
  v_plan      text;
  v_limit_row text;
begin
  -- Map account tier to the plan_limits row: premium/pro → premium limits.
  v_plan      := public.get_account_plan(p_owner_id);
  v_limit_row := case when v_plan in ('premium', 'pro') then 'premium' else 'free' end;

  select count(*) into v_count
  from public.staff_members
  where owner_id = p_owner_id and status = 'active';

  select max_staff into v_max
  from public.plan_limits
  where plan = v_limit_row;

  if v_max is null then
    v_max := case when v_limit_row = 'premium' then 2147483647 else 5 end;
  end if;

  return v_count < v_max;
end;
$$;

grant execute on function public.check_staff_limit(uuid) to authenticated;

-- ── 5. Insert policies: no null-business bypass, ownership enforced (F4) ────

drop policy if exists "owners insert own products" on public.products;
create policy "owners insert own products"
  on public.products for insert
  with check (
    owner_id = auth.uid()
    and exists (
      select 1 from public.businesses b
      where b.id = coalesce(business_id, public.get_active_business_id())
        and b.owner_id = auth.uid()
    )
    and check_product_limit(coalesce(business_id, public.get_active_business_id()))
  );

drop policy if exists "owners insert own customers" on public.customers;
create policy "owners insert own customers"
  on public.customers for insert
  with check (
    owner_id = auth.uid()
    and exists (
      select 1 from public.businesses b
      where b.id = coalesce(business_id, public.get_active_business_id())
        and b.owner_id = auth.uid()
    )
    and check_customer_limit(coalesce(business_id, public.get_active_business_id()))
  );

drop policy if exists "owners insert own suppliers" on public.suppliers;
create policy "owners insert own suppliers"
  on public.suppliers for insert
  with check (
    owner_id = auth.uid()
    and exists (
      select 1 from public.businesses b
      where b.id = coalesce(business_id, public.get_active_business_id())
        and b.owner_id = auth.uid()
    )
    and check_supplier_limit(coalesce(business_id, public.get_active_business_id()))
  );

-- ── 6. user_profiles: pointers must reference the caller's own rows (F5) ────

drop policy if exists "users update own profile" on public.user_profiles;
create policy "users update own profile"
  on public.user_profiles for update
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and (
      active_business_id is null
      or exists (
        select 1 from public.businesses b
        where b.id = active_business_id
          and b.owner_id = auth.uid()
      )
    )
    and (
      personal_workspace_id is null
      or exists (
        select 1 from public.businesses b
        where b.id = personal_workspace_id
          and b.owner_id = auth.uid()
          and b.type = 'personal'
      )
    )
  );

-- ── 7. Activation RPC: premium-only, sets an explicit grace window ─────────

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

  if p_plan <> 'premium' then
    raise exception 'Invalid plan: %. Premium is the only purchasable plan.', p_plan;
  end if;
  if p_billing_cycle not in ('monthly', 'quarterly', 'biannual', 'yearly') then
    raise exception 'Invalid billing_cycle: %.', p_billing_cycle;
  end if;

  v_period_end := case p_billing_cycle
    when 'monthly'   then now() + interval '1 month'
    when 'quarterly' then now() + interval '3 months'
    when 'biannual'  then now() + interval '6 months'
    else                  now() + interval '1 year'
  end;

  insert into public.account_subscriptions
    (owner_id, plan, status, billing_cycle,
     current_period_start, current_period_end, grace_ends_at, trial_ends_at)
  values
    (p_owner_id, 'premium', 'active', p_billing_cycle,
     now(), v_period_end, v_period_end + interval '3 days', null)
  on conflict (owner_id) do update
    set plan                 = 'premium',
        status               = 'active',
        billing_cycle        = p_billing_cycle,
        current_period_start = now(),
        current_period_end   = v_period_end,
        grace_ends_at        = v_period_end + interval '3 days',
        trial_ends_at        = null,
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

-- ── 8. Sweep: lapse paid periods that ended more than 3 days ago (F2) ───────
-- The expiry-notify trigger fires on these updates, so owners get notified.

update public.account_subscriptions
   set status = 'expired'
 where plan in ('premium', 'pro')
   and status in ('active', 'grace')
   and current_period_end is not null
   and current_period_end + interval '3 days' < now();

update public.subscriptions
   set status = 'expired'
 where plan = 'premium'
   and status in ('active', 'grace')
   and current_period_end is not null
   and current_period_end + interval '3 days' < now();

-- ── 9. Verify (informational) ───────────────────────────────────────────────
do $$
declare
  v_active_non_premium int;
  v_active_premium     int;
begin
  select count(*) into v_active_non_premium
  from public.account_billing_options
  where is_active and plan <> 'premium';

  select count(*) into v_active_premium
  from public.account_billing_options
  where is_active and plan = 'premium';

  raise notice '0069 check: active premium options=%, active non-premium options=% (must be 0)',
    v_active_premium, v_active_non_premium;
end;
$$;
