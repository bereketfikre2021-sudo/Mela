-- MELA 0069: Cascade-delete staff and staff_activity when a business is deleted.
--
-- Previously the staff and staff_activity tables had business_id FKs without
-- ON DELETE CASCADE. When a business workspace was deleted the FK constraint
-- blocked deletion or left orphaned staff rows that were never cleaned up.

-- ── staff table ──────────────────────────────────────────────────────────────

alter table public.staff
  drop constraint if exists staff_business_id_fkey;

alter table public.staff
  add constraint staff_business_id_fkey
    foreign key (business_id)
    references public.businesses(id)
    on delete cascade;

-- ── staff_activity table ─────────────────────────────────────────────────────

alter table public.staff_activity
  drop constraint if exists staff_activity_business_id_fkey;

alter table public.staff_activity
  add constraint staff_activity_business_id_fkey
    foreign key (business_id)
    references public.businesses(id)
    on delete cascade;
