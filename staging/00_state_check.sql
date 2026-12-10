-- MELA STAGING — post-failure state check for migration 0055.
-- Run this after the failed attempt, BEFORE re-running the fixed 0055.
--
-- If 0055 was executed in the Supabase SQL editor (single transaction),
-- the error rolled back EVERYTHING and all three checks below return
-- false/0. If it was run statement-by-statement, earlier sections may
-- have committed — the fixed 0055 is idempotent and safe to re-run
-- either way.

select
  exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'account_subscriptions'
  ) as account_table_created,
  exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'user_profiles'
      and column_name = 'personal_workspace_id'
  ) as pointer_column_added,
  (
    select count(*) from public.businesses where type = 'personal'
  ) as personal_workspaces_now;

-- Interpretation:
--   account_table = false, pointer_column = false, personal = legacy-only count
--     → clean rollback. Re-run the fixed 0055 top to bottom.
--   account_table = true → sections 1–2 committed. Re-run the fixed 0055;
--     every statement is idempotent (create if not exists / on conflict
--     do nothing / drop if exists), so committed sections no-op.
--
-- Also confirm the legacy limit trigger is still ENABLED (the failed run
-- never disabled it — that logic is new in the fixed version):
select
  c.relname  as table_name,
  t.tgname   as trigger_name,
  not t.tgisinternal and t.tgenabled = 'O' as enabled
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname = 'businesses'
  and t.tgname in ('trg_check_business_limit', 'trg_business_subscription');
-- Both must show enabled = true.
