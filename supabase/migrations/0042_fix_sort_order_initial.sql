-- MELA 0042: Seed sort_order for existing products based on created_at.
--
-- All existing products have sort_order = 0 (the default from migration 0041).
-- This causes drag-to-reorder to produce ties. Assign sequential values
-- per owner based on creation order so drag works correctly from the start.

with ranked as (
  select
    id,
    row_number() over (partition by owner_id order by created_at asc) * 10 as new_order
  from public.products
  where sort_order = 0
)
update public.products p
set sort_order = r.new_order
from ranked r
where p.id = r.id;
