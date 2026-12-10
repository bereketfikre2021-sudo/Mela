-- MELA 0060: Repair Personal workspace corruption + relax phone for Personal.
--
-- Two production defects (post-0059 deploy):
--
-- 1. The profile-edit form lost the 'personal' option from its type
--    dropdown (it shares ALL_BUSINESS_TYPES with onboarding, where
--    Personal was correctly removed). Users editing their Personal
--    profile saw an empty type field; picking a category and saving
--    RE-TYPED their Personal workspace into a business category. The
--    app then stopped treating it as Personal: Tasks/Goals nav and
--    routes vanished (redirected to /app). This migration repairs any
--    workspace still referenced by user_profiles.personal_workspace_id
--    but no longer typed 'personal'.
--
-- 2. The onboarding "Start with Personal" path inserts phone = ''
--    which violates businesses' phone CHECK (7–20 chars). The constraint
--    is relaxed for Personal workspaces (a personal finance workspace
--    has no phone requirement).
--
-- The frontend fixes (type control locked for Personal; phone optional
-- for Personal) prevent recurrence; this migration heals existing damage.

-- ── 1. Repair re-typed Personal workspaces ───────────────────────────────────
-- user_profiles.personal_workspace_id was backfilled (0055) to point at the
-- owner's genuine type='personal' row. If that row's type is no longer
-- 'personal', it was re-typed through the broken edit form — restore it.
-- No data is deleted; only type/subtype/is_active are corrected.

update public.businesses b
set type      = 'personal',
    subtype   = null,
    is_active = true
where b.type <> 'personal'
  and exists (
    select 1 from public.user_profiles up
    where up.personal_workspace_id = b.id
  );

-- ── 2. Relaxed phone check: Personal is exempt ───────────────────────────────

alter table public.businesses
  drop constraint if exists businesses_phone_check;

alter table public.businesses
  add constraint businesses_phone_check
    check (
      type = 'personal'
      or char_length(trim(phone)) between 7 and 20
    );

-- ── 3. Re-backfill personal_workspace_id pointers ────────────────────────────
-- Covers owners whose pointer is missing (e.g. fork-created accounts once
-- constraint 2 is in place, or any stale rows).

update public.user_profiles up
set personal_workspace_id = (
  select b.id
  from public.businesses b
  where b.owner_id = up.user_id
    and b.type = 'personal'
  order by b.created_at asc
  limit 1
)
where up.personal_workspace_id is null
  and exists (
    select 1 from public.businesses b
    where b.owner_id = up.user_id and b.type = 'personal'
  );

-- ── 4. Verification for the operator ─────────────────────────────────────────
-- Expected: 0 rows (no owner has a non-personal workspace as their pointer).
--
--   select up.user_id, b.type
--   from public.user_profiles up
--   join public.businesses b on b.id = up.personal_workspace_id
--   where b.type <> 'personal';
--
-- Expected: every owner of a personal workspace has a pointer.
--
--   select count(*) from public.businesses b
--   where b.type = 'personal'
--     and not exists (
--       select 1 from public.user_profiles up
--       where up.user_id = b.owner_id
--         and up.personal_workspace_id = b.id
--     );
