-- MELA 0061: Add 3-month (quarterly) and 6-month (biannual) billing options.
--
-- Pricing (save vs monthly × duration):
--   Quarterly  = 10% discount  (3 × monthly × 0.90)
--   Biannual   = ~17% discount (6 × monthly × 0.833)
--   Yearly     = ~17% discount (unchanged)
--
-- Standard:  monthly 500 → quarterly 1,350 | biannual 2,500
-- Pro:       monthly 800 → quarterly 2,160 | biannual 4,000
-- Premium:   monthly 1,200 → quarterly 3,240 | biannual 6,000

-- ── 1. Extend account_billing_options billing_cycle constraint ────────────────

alter table public.account_billing_options
  drop constraint if exists account_billing_options_billing_cycle_check;

alter table public.account_billing_options
  add constraint account_billing_options_billing_cycle_check
    check (billing_cycle in ('monthly', 'quarterly', 'biannual', 'yearly'));

-- ── 2. Remove old unique constraint (plan, billing_cycle) so we can insert ───

alter table public.account_billing_options
  drop constraint if exists account_billing_options_plan_billing_cycle_key;

-- ── 3. Seed quarterly and biannual options ────────────────────────────────────

insert into public.account_billing_options
  (plan, billing_cycle, price_etb, is_active, is_featured, display_order, badge_text)
values
  -- Standard
  ('standard', 'quarterly', 1350,  true, false, 3,  'Save 10%'),
  ('standard', 'biannual',  2500,  true, false, 4,  'Save 17%'),
  -- Pro
  ('pro',      'quarterly', 2160,  true, false, 7,  'Save 10%'),
  ('pro',      'biannual',  4000,  true, false, 8,  'Save 17%'),
  -- Premium
  ('premium',  'quarterly', 3240,  true, false, 11, 'Save 10%'),
  ('premium',  'biannual',  6000,  true, false, 12, 'Save 17%')
on conflict do nothing;

-- Re-order existing options for a clean monthly→quarterly→biannual→yearly layout
update public.account_billing_options set display_order = 1  where plan = 'standard' and billing_cycle = 'monthly';
update public.account_billing_options set display_order = 5  where plan = 'pro'      and billing_cycle = 'monthly';
update public.account_billing_options set display_order = 9  where plan = 'premium'  and billing_cycle = 'monthly';
update public.account_billing_options set display_order = 2  where plan = 'standard' and billing_cycle = 'quarterly';
update public.account_billing_options set display_order = 6  where plan = 'pro'      and billing_cycle = 'quarterly';
update public.account_billing_options set display_order = 10 where plan = 'premium'  and billing_cycle = 'quarterly';
update public.account_billing_options set display_order = 3  where plan = 'standard' and billing_cycle = 'biannual';
update public.account_billing_options set display_order = 7  where plan = 'pro'      and billing_cycle = 'biannual';
update public.account_billing_options set display_order = 11 where plan = 'premium'  and billing_cycle = 'biannual';
update public.account_billing_options set display_order = 4  where plan = 'standard' and billing_cycle = 'yearly';
update public.account_billing_options set display_order = 8  where plan = 'pro'      and billing_cycle = 'yearly';
update public.account_billing_options set display_order = 12 where plan = 'premium'  and billing_cycle = 'yearly';

-- ── 4. Extend activate_account_subscription to handle new cycles ─────────────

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

-- ── 5. Extend account_subscriptions billing_cycle to accept new values ────────

alter table public.account_subscriptions
  drop constraint if exists account_subscriptions_billing_cycle_check;

alter table public.account_subscriptions
  add constraint account_subscriptions_billing_cycle_check
    check (billing_cycle is null or billing_cycle in ('monthly', 'quarterly', 'biannual', 'yearly'));

-- ── 6. Extend payment_submissions billing_cycle (add quarterly/biannual) ──────

alter table public.payment_submissions
  drop constraint if exists payment_submissions_billing_cycle_check;

alter table public.payment_submissions
  add constraint payment_submissions_billing_cycle_check
    check (billing_cycle in ('monthly', 'quarterly', 'biannual', 'yearly'));

-- ── 7. Update site_settings with new cycle prices ─────────────────────────────

insert into public.site_settings (key, value) values
  ('acct_price_standard_quarterly', '1350'),
  ('acct_price_standard_biannual',  '2500'),
  ('acct_price_pro_quarterly',      '2160'),
  ('acct_price_pro_biannual',       '4000'),
  ('acct_price_premium_quarterly',  '3240'),
  ('acct_price_premium_biannual',   '6000')
on conflict (key) do nothing;
