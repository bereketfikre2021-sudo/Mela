-- MELA STAGING SCENARIOS (SQL portion) — run AFTER migrations 0055–0058.
-- Requires: service_role or direct Postgres access on STAGING.
-- Uses a disposable test owner: replace TEST_OWNER with a real auth user id
-- created on staging for this purpose. Create the auth user via the staging
-- project's Auth UI or API first, then set:
--   \set test_owner '''<uuid>'''

-- NOTE: service-role SQL bypasses RLS but triggers and constraint checks still
-- fire. Scenarios needing auth.uid() (transfers, RLS) are in rpc_tests.mjs.

-- ═ SCENARIO 5: Personal excluded from business limits ═════════════════════════
-- Give the test owner an account on 'standard' (1 business slot):
insert into public.account_subscriptions (owner_id, plan, status)
values (:'test_owner', 'standard', 'active')
on conflict (owner_id) do update set plan = 'standard', status = 'active';

-- Create the personal workspace (never counts):
insert into public.businesses (owner_id, name, type, owner_name, phone, language)
values (:'test_owner', 'Test Personal', 'personal', 'Test Owner', '+251900000001', 'en');

-- Create the 1 permitted business (should succeed):
insert into public.businesses (owner_id, name, type, subtype, owner_name, phone, language)
values (:'test_owner', 'Test Biz A', 'retail', 'retail_general', 'Test Owner', '+251900000002', 'en');
-- PASS if: both inserts succeed (personal + 1 business on standard).

-- Attempt a 2nd business (should FAIL with limit exception):
insert into public.businesses (owner_id, name, type, subtype, owner_name, phone, language)
values (:'test_owner', 'Test Biz B', 'retail', 'retail_general', 'Test Owner', '+251900000003', 'en');
-- PASS if: raises 'Business limit reached for your plan (standard). Maximum 1 business(es)...'

-- ═ SCENARIO 6: Standard / Pro / Premium business limits ══════════════════════
-- Upgrade to pro (2 slots) — attempt Biz B again (should now succeed):
update public.account_subscriptions
set plan = 'pro', status = 'active'
where owner_id = :'test_owner';

insert into public.businesses (owner_id, name, type, subtype, owner_name, phone, language)
values (:'test_owner', 'Test Biz B', 'retail', 'retail_general', 'Test Owner', '+251900000003', 'en');
-- PASS if: succeeds.

-- Attempt 3rd business on pro (should FAIL):
insert into public.businesses (owner_id, name, type, subtype, owner_name, phone, language)
values (:'test_owner', 'Test Biz C', 'fnb', 'fnb_cafe', 'Test Owner', '+251900000004', 'en');
-- PASS if: raises limit exception (max 2).

-- Upgrade to premium (3 slots) — Biz C should now succeed:
update public.account_subscriptions
set plan = 'premium', status = 'active'
where owner_id = :'test_owner';

insert into public.businesses (owner_id, name, type, subtype, owner_name, phone, language)
values (:'test_owner', 'Test Biz C', 'fnb', 'fnb_cafe', 'Test Owner', '+251900000004', 'en');
-- PASS if: succeeds. Attempt 4th (should FAIL):
insert into public.businesses (owner_id, name, type, subtype, owner_name, phone, language)
values (:'test_owner', 'Test Biz D', 'service', 'service_general', 'Test Owner', '+251900000005', 'en');
-- PASS if: raises limit exception (max 3).

-- ═ SCENARIO 5b: set_business_active refuses Personal ══════════════════════════
-- As the TEST USER (needs their session — see rpc_tests.mjs scenario R4), or
-- verify the guard by direct call with a simulated uid is not possible;
-- the RPC checks auth.uid(). Run it via the app or rpc_tests.mjs.
-- SQL-level partial check: the RPC exists and personal workspaces exist:
select count(*) as personal_workspaces_for_test_owner
from public.businesses
where owner_id = :'test_owner' and type = 'personal';
-- Expected: exactly 1.

-- ═ SCENARIO 1b: duplicate Personal blocked by unique index ════════════════════
insert into public.businesses (owner_id, name, type, owner_name, phone, language)
values (:'test_owner', 'Test Personal DUPLICATE', 'personal', 'Test Owner', '+251900000001', 'en');
-- PASS if: raises unique violation on businesses_owner_personal_unique.

-- ═ SCENARIO 7 (DB side): owner_withdrawal category accepted ═════════════════
insert into public.expenses
  (owner_id, business_id, title, category, amount, expense_date, is_owner_withdrawal)
values
  (:'test_owner',
   (select id from public.businesses where owner_id = :'test_owner' and name = 'Test Biz A'),
   'Owner Withdrawal — test', 'owner_withdrawal', 500.00, current_date, true);
-- PASS if: insert succeeds (category constraint includes owner_withdrawal).
-- The EXCLUSION from reports is enforced in the app queries (financials.ts /
-- reportData.ts .neq filter) — verify in the app UI, not SQL.

-- ═ Cleanup (after recording results) ═════════════════════════════════════════
-- fund_transfers rows reference businesses with ON DELETE RESTRICT, so delete
-- transfers first (rpc_tests.mjs creates them), then:
--   delete from public.expenses      where owner_id = :'test_owner';
--   delete from public.income_entries where owner_id = :'test_owner';
--   delete from public.fund_transfers where owner_id = :'test_owner';
--   delete from public.businesses    where owner_id = :'test_owner';
--   delete from public.account_subscriptions where owner_id = :'test_owner';
--   delete from public.user_profiles where user_id = :'test_owner';
--   delete from public.subscriptions  where owner_id = :'test_owner';
-- (order matters; auth.users row removed via staging Auth UI)
