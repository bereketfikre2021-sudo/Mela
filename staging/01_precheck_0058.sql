-- MELA STAGING PRECHECK — run BEFORE migration 0058, AFTER 0055.
-- Requires: service_role or direct Postgres access on STAGING (never production).
--
-- Purpose: find duplicate Personal workspaces and stale personal_workspace_id
-- pointers. If the duplicate query returns ANY rows, resolve them manually
-- before running 0058 (the unique index creation will otherwise fail).

-- ── 1. Duplicate Personal workspaces ────────────────────────────────────────
-- Any row returned blocks migration 0058.
select
  b.owner_id,
  count(*)                     as personal_workspace_count,
  string_agg(b.id::text, ', ' order by b.created_at) as workspace_ids,
  string_agg(b.name, ' | ' order by b.created_at)    as names
from public.businesses b
where b.type = 'personal'
group by b.owner_id
having count(*) > 1;

-- Expected: 0 rows.
-- If rows appear: keep the OLDEST personal workspace (matches the one 0055's
-- provisioning trigger and user_profiles would reference), and for each
-- duplicate decide:
--   a) it was a genuine second personal workspace with real data → merge or
--      reclassify, or
--   b) it is an accidental duplicate → confirm no data references it
--      (income_entries.business_id, expenses.business_id), then delete:
--
--      delete from public.businesses where id = '<duplicate_id>';
--

-- ── 2. Stale / missing personal_workspace_id pointers ────────────────────────
-- Users who HAVE a personal workspace but whose user_profiles row points
-- elsewhere (or is null / missing entirely).
select
  up.user_id,
  up.personal_workspace_id as current_pointer,
  pw.id                   as actual_personal_id,
  pw.created_at           as personal_created_at
from public.user_profiles up
join public.businesses pw
  on pw.owner_id = up.user_id
 and pw.type = 'personal'
where up.personal_workspace_id is distinct from pw.id;

-- Users with a personal workspace but NO user_profiles row at all:
select
  b.owner_id,
  b.id as actual_personal_id
from public.businesses b
where b.type = 'personal'
  and not exists (
    select 1 from public.user_profiles up
    where up.user_id = b.owner_id
  );

-- Expected for both: 0 rows after 0055's backfill + 0058's safety UPDATE.
-- The stale-pointer UPDATE inside 0058 only fixes NULL pointers, so any
-- row returned by the first query here (wrong non-null pointer) must be
-- fixed manually:
--   update public.user_profiles
--   set personal_workspace_id = '<actual_personal_id>'
--   where user_id = '<user_id>';
