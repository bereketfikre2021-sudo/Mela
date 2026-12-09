-- MELA 0054: Restructure retail and service subtypes.
--
-- Changes:
--   retail_liquor  — kept in constraint (existing businesses may use it)
--                    but liquor products are now merged into retail_grocery
--   retail_furniture — new subtype (furniture moved from service to retail)
--   service_furniture — kept in constraint for backward compat with existing
--                       businesses; renamed to architecture in the UI
--
-- Run this after 0053 (which added retail_liquor).

alter table public.businesses
  drop constraint if exists businesses_subtype_check;

alter table public.businesses
  add constraint businesses_subtype_check
    check (subtype is null or subtype in (
      -- retail
      'retail_grocery','retail_stationery','retail_electronics',
      'retail_clothing','retail_hardware','retail_general',
      'retail_cosmetics','retail_baltina','retail_liquor',
      'retail_furniture',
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
