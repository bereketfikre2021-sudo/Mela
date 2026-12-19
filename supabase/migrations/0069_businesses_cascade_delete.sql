-- MELA 0069: Fix business deletion - make fund_transfers FKs ON DELETE CASCADE.
--
-- Problem:
--   Deleting a businesses row returns 409 Conflict because fund_transfers has
--   two FKs to businesses with ON DELETE RESTRICT (migration 0057).
--   Every other table that references businesses(id) already uses CASCADE:
--   subscriptions, payment_submissions, staff_members, activity_log, products,
--   sales, expenses, customers, suppliers, purchases, inventory_movements,
--   income_entries.
--
-- Fix:
--   1. fund_transfers.business_id          RESTRICT -> CASCADE
--   2. fund_transfers.personal_workspace_id RESTRICT -> CASCADE
--
-- This migration is idempotent and does NOT delete any data.

-- 1. fund_transfers.business_id

alter table public.fund_transfers
  drop constraint if exists fund_transfers_business_id_fkey;

alter table public.fund_transfers
  add constraint fund_transfers_business_id_fkey
    foreign key (business_id)
    references public.businesses(id)
    on delete cascade;

-- 2. fund_transfers.personal_workspace_id

alter table public.fund_transfers
  drop constraint if exists fund_transfers_personal_workspace_id_fkey;

alter table public.fund_transfers
  add constraint fund_transfers_personal_workspace_id_fkey
    foreign key (personal_workspace_id)
    references public.businesses(id)
    on delete cascade;

-- Verification (informational only - no data modification)

do $$
declare
  v_count int;
begin
  select count(*) into v_count
  from information_schema.referential_constraints rc
  join information_schema.key_column_usage kcu
    on kcu.constraint_name = rc.constraint_name
   and kcu.table_schema    = rc.constraint_schema
  where rc.constraint_schema = 'public'
    and kcu.table_name        = 'fund_transfers'
    and kcu.column_name       in ('business_id', 'personal_workspace_id')
    and rc.delete_rule         = 'CASCADE';

  if v_count = 2 then
    raise notice 'OK: both fund_transfers FK constraints are now ON DELETE CASCADE';
  else
    raise warning 'Expected 2 CASCADE constraints on fund_transfers, found %. Check constraint names manually.', v_count;
  end if;
end;
$$;
