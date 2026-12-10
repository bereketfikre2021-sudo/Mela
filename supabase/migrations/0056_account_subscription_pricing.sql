-- MELA 0056: Account-level subscription pricing tiers.
--
-- Replaces the two-tier (free/premium) model with three named tiers:
--   Standard  — 500 ETB/month  or  5,000 ETB/year  — Personal + 1 business
--   Pro       — 800 ETB/month  or  8,000 ETB/year  — Personal + 2 businesses
--   Premium   — 1,200 ETB/month or 12,000 ETB/year — Personal + 3 businesses
--
-- All plans include Personal Finance. Differences are only in business count.
-- payment_submissions gains an account_plan column to record the tier purchased.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. account_billing_options — the three account-level plans
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.account_billing_options (
  id               uuid        primary key default gen_random_uuid(),
  plan             text        not null check (plan in ('standard', 'pro', 'premium')),
  billing_cycle    text        not null check (billing_cycle in ('monthly', 'yearly')),
  price_etb        numeric(10,2) not null check (price_etb > 0),
  is_active        boolean     not null default true,
  is_featured      boolean     not null default false,
  display_order    int         not null default 0,
  badge_text       text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (plan, billing_cycle)
);

drop trigger if exists account_billing_options_set_updated_at on public.account_billing_options;
create trigger account_billing_options_set_updated_at
  before update on public.account_billing_options
  for each row execute function public.set_updated_at();

alter table public.account_billing_options enable row level security;

create policy "authenticated read active account billing options"
  on public.account_billing_options for select
  to authenticated
  using (is_active = true);

create policy "admins manage account billing options"
  on public.account_billing_options
  using (public.is_admin())
  with check (public.is_admin());

-- ── Seed the three tiers × two cycles ────────────────────────────────────────
insert into public.account_billing_options
  (plan, billing_cycle, price_etb, is_active, is_featured, display_order, badge_text)
values
  ('standard', 'monthly',  500,    true, false, 1, null),
  ('standard', 'yearly',   5000,   true, false, 2, 'Save 17%'),
  ('pro',      'monthly',  800,    true, true,  3, 'Most popular'),
  ('pro',      'yearly',   8000,   true, false, 4, 'Save 17%'),
  ('premium',  'monthly',  1200,   true, false, 5, null),
  ('premium',  'yearly',   12000,  true, false, 6, 'Save 17%')
on conflict (plan, billing_cycle) do nothing;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. payment_submissions: add account_plan column to record which tier
--    the payment was for.  Also add account_billing_option_id FK.
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.payment_submissions
  add column if not exists account_plan              text
    check (account_plan in ('standard', 'pro', 'premium')),
  add column if not exists account_billing_option_id uuid
    references public.account_billing_options(id) on delete set null;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. RPC: get_account_billing_options() — public read
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function public.get_account_billing_options()
returns table (
  id            uuid,
  plan          text,
  billing_cycle text,
  price_etb     numeric,
  is_featured   boolean,
  display_order int,
  badge_text    text
)
language sql
security definer
stable
set search_path = public
as $$
  select id, plan, billing_cycle, price_etb, is_featured, display_order, badge_text
  from public.account_billing_options
  where is_active = true
  order by display_order asc;
$$;

grant execute on function public.get_account_billing_options() to authenticated, anon;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. submit_account_payment() RPC — authenticated user submits a payment.
--    Idempotent via unique constraint check on pending submissions.
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function public.submit_account_payment(
  p_account_billing_option_id uuid,
  p_payment_method            text,
  p_transaction_reference     text,
  p_screenshot_url            text default null
)
returns uuid          -- returns the payment_submission id
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner_id    uuid := auth.uid();
  v_plan        text;
  v_cycle       text;
  v_price       numeric(10,2);
  v_sub_id      uuid;
begin
  if v_owner_id is null then
    raise exception 'Unauthorized';
  end if;

  -- Resolve option details
  select plan, billing_cycle, price_etb
    into v_plan, v_cycle, v_price
  from public.account_billing_options
  where id = p_account_billing_option_id and is_active = true;

  if not found then
    raise exception 'Invalid or inactive billing option: %', p_account_billing_option_id;
  end if;

  if p_payment_method not in ('telebirr', 'cbe_birr', 'bank_transfer') then
    raise exception 'Invalid payment_method: %', p_payment_method;
  end if;

  if char_length(trim(p_transaction_reference)) < 4 then
    raise exception 'transaction_reference too short';
  end if;

  -- Mark account subscription as pending_payment
  insert into public.account_subscriptions (owner_id, plan, status)
  values (v_owner_id, v_plan, 'pending_payment')
  on conflict (owner_id) do update
    set status     = 'pending_payment',
        updated_at = now()
  where public.account_subscriptions.status not in ('active', 'grace');

  -- Insert payment submission
  insert into public.payment_submissions (
    owner_id,
    plan,
    billing_cycle,
    amount_etb,
    payment_method,
    transaction_reference,
    screenshot_url,
    account_plan,
    account_billing_option_id,
    status
  )
  values (
    v_owner_id,
    'premium',          -- legacy plan field kept as 'premium' for compat
    v_cycle,
    v_price,
    p_payment_method,
    p_transaction_reference,
    p_screenshot_url,
    v_plan,
    p_account_billing_option_id,
    'pending'
  )
  returning id into v_sub_id;

  return v_sub_id;
end;
$$;

grant execute on function public.submit_account_payment(uuid, text, text, text) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. activate_account_subscription() — updated to accept billing_option_id
--    Overloads the previous version from 0055.
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function public.activate_account_subscription(
  p_owner_id              uuid,
  p_account_billing_option_id uuid,
  p_payment_submission_id uuid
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
  -- Resolve plan + cycle from option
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

  -- Approve the payment submission
  if p_payment_submission_id is not null then
    update public.payment_submissions
    set status      = 'approved',
        reviewed_at = now()
    where id = p_payment_submission_id;
  end if;
end;
$$;

revoke all on function public.activate_account_subscription(uuid, uuid, uuid) from public;
revoke all on function public.activate_account_subscription(uuid, uuid, uuid) from authenticated;
grant  execute on function public.activate_account_subscription(uuid, uuid, uuid) to service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 6. Update site_settings with new account-level prices
--    (admin can override at any time via admin panel)
-- ─────────────────────────────────────────────────────────────────────────────

insert into public.site_settings (key, value) values
  ('acct_price_standard_monthly', '500'),
  ('acct_price_standard_yearly',  '5000'),
  ('acct_price_pro_monthly',      '800'),
  ('acct_price_pro_yearly',       '8000'),
  ('acct_price_premium_monthly',  '1200'),
  ('acct_price_premium_yearly',   '12000')
on conflict (key) do nothing;
