-- MELA 0058: Enforce one personal workspace per owner.
--
-- Prevents duplicate personal workspaces from double-submit, retry,
-- or any client-side race. The application trigger
-- (provision_personal_and_account_subscription) already checks for an
-- existing personal workspace before creating one, but this unique
-- partial index is the hard database-level guarantee.
--
-- Existing duplicate personal workspaces (if any exist from before
-- this migration) must be resolved manually BEFORE this migration runs.
-- Check with:
--   select owner_id, count(*) from public.businesses
--   where type = 'personal' group by owner_id having count(*) > 1;

create unique index if not exists businesses_owner_personal_unique
  on public.businesses (owner_id)
  where type = 'personal';

-- Safety net: ensure user_profiles.personal_workspace_id always points
-- at the (now unique) personal workspace where one exists but the
-- pointer is missing or stale.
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
