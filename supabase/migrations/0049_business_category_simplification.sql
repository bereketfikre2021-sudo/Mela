-- MELA 0049: Simplify business categories from 9 top-level types to 4
-- parent categories (retail / fnb / service / personal), preserving the
-- specific business choice in a new `subtype` column.
--
-- Mapping (old type -> new parent + subtype):
--   retail    -> retail  / retail_general
--   fnb       -> fnb     / fnb_cafe
--   fastfood  -> fnb     / fastfood_general
--   bakery    -> fnb     / fnb_bakery
--   service   -> service / service_general
--   cosmetics -> retail  / retail_cosmetics
--   salon     -> service / salon_general
--   baltina   -> retail  / retail_baltina
--   personal  -> personal / null (unchanged)

-- 1. Add the subtype column
alter table public.businesses
  add column if not exists subtype text;

-- 2. Backfill the subtype from the legacy type
update public.businesses
   set subtype = case type
     when 'retail'    then 'retail_general'
     when 'fnb'       then 'fnb_cafe'
     when 'fastfood'  then 'fastfood_general'
     when 'bakery'    then 'fnb_bakery'
     when 'service'   then 'service_general'
     when 'cosmetics' then 'retail_cosmetics'
     when 'salon'     then 'salon_general'
     when 'baltina'   then 'retail_baltina'
     else null
   end
 where type in ('retail','fnb','fastfood','bakery','service','cosmetics','salon','baltina');

-- 3. Remap old parent types to the 4 new parents
update public.businesses
   set type = case type
     when 'fastfood'  then 'fnb'
     when 'bakery'    then 'fnb'
     when 'cosmetics' then 'retail'
     when 'baltina'   then 'retail'
     when 'salon'     then 'service'
     else type
   end
 where type in ('fastfood','bakery','cosmetics','baltina','salon');

-- 4. Constrain the parent type to the 4 simplified categories
alter table public.businesses
  drop constraint if exists businesses_type_check;
alter table public.businesses
  add constraint businesses_type_check
    check (type in ('retail','fnb','service','personal'));

-- 5. Constrain subtype to the known identifiers (null allowed: personal,
--    and legacy rows whose identity is fully described by the parent type)
alter table public.businesses
  drop constraint if exists businesses_subtype_check;
alter table public.businesses
  add constraint businesses_subtype_check
    check (subtype is null or subtype in (
      -- retail
      'retail_grocery','retail_stationery','retail_electronics',
      'retail_clothing','retail_hardware','retail_general',
      'retail_cosmetics','retail_baltina',
      -- food & beverage
      'fnb_coffeehouse','fnb_cafe','fnb_bakery',
      'fastfood_ethiopian','fastfood_shawarma','fastfood_burgerandpizza',
      'fastfood_juice','fastfood_breakfast','fastfood_general',
      -- services
      'service_repairs','service_creative','service_architecture',
      'service_furniture','service_carwash','service_laundry',
      'service_tailoring','service_general',
      'salon_mens','salon_womens','spa','salon_general'
    ));

create index if not exists businesses_subtype_idx
  on public.businesses (subtype);
