-- MELA STAGING AUDIT — run AFTER migration 0055.
-- Verifies the legacy → account subscription mapping did not downgrade anyone.
-- Requires: service_role or direct Postgres access on STAGING.

-- ── 1. Users mapped to 'standard' who previously held a higher entitlement ────
-- The old model had only free/premium. Any user with an old premium
-- active/grace subscription must now be account plan 'premium'. Any row
-- returned here is a WRONG downgrade.
select
  s.owner_id,
  s.plan           as legacy_plan,
  s.status         as legacy_status,
  s.current_period_end as legacy_period_end,
  a.plan           as account_plan,
  a.status         as account_status
from public.subscriptions s
join public.account_subscriptions a on a.owner_id = s.owner_id
where s.plan = 'premium'
  and s.status in ('active', 'grace')
  and a.plan <> 'premium';

-- Expected: 0 rows. Any row = data cleanup required:
--   update public.account_subscriptions
--   set plan = 'premium', updated_at = now()
--   where owner_id = '<owner_id>';

-- ── 2. Old premium users whose entitlement window is still future ───────────
-- Users with a not-yet-expired premium period must map to premium regardless
-- of the subscription row's status label (edge: status flipped to 'expired'
-- early while period_end is still future — check these manually).
select
  s.owner_id,
  s.status,
  s.current_period_end,
  a.plan as account_plan
from public.subscriptions s
join public.account_subscriptions a on a.owner_id = s.owner_id
where s.plan = 'premium'
  and s.current_period_end > now()
  and a.plan <> 'premium';

-- Expected: 0 rows. Any row = investigate; if the period is genuinely still
-- paid-for, correct the account plan (see fix above).

-- ── 3. Legacy 'pro' subscribers ─────────────────────────────────────────────
-- The legacy system had NO 'pro' plan. This query proves the invariant that
-- no account was assigned 'pro' during migration.
select count(*) as pro_assigned_during_migration
from public.account_subscriptions
where plan = 'pro';

-- Expected: 0. 'pro' can only exist after an explicit admin activation or a
-- paid upgrade via activate_account_subscription().

-- ── 4. Users with an old active/grace subscription but NO account row ───────
-- Every user with any subscription row must have an account row after 0055.
select
  s.owner_id,
  s.plan,
  s.status
from public.subscriptions s
where not exists (
  select 1 from public.account_subscriptions a
  where a.owner_id = s.owner_id
);

-- Expected: 0 rows. Any row: insert an account row using the same mapping
-- rule (premium active/grace → premium; else standard).

-- ── 5. Trial dates preserved ────────────────────────────────────────────────
-- Users whose old subscription had a future trial must carry it into the
-- account row (or have converted to paid).
select
  s.owner_id,
  s.trial_ends_at as legacy_trial_end,
  a.trial_ends_at as account_trial_end,
  a.plan          as account_plan
from public.subscriptions s
join public.account_subscriptions a on a.owner_id = s.owner_id
where s.trial_ends_at > now()
  and a.trial_ends_at is distinct from s.trial_ends_at
  and a.plan = 'standard';

-- Expected: 0 rows. Any row = trial date lost; restore:
--   update public.account_subscriptions
--   set trial_ends_at = '<legacy_trial_end>'
--   where owner_id = '<owner_id>';

-- ── 6. Summary counts (compare with the 0055 RAISE NOTICE output) ──────────
select
  (select count(*) from public.account_subscriptions where plan = 'standard') as acct_standard,
  (select count(*) from public.account_subscriptions where plan = 'premium')  as acct_premium,
  (select count(*) from public.account_subscriptions where plan = 'pro')       as acct_pro,
  (select count(*) from public.subscriptions
    where plan = 'premium' and status in ('active','grace'))                    as legacy_premium_active;
