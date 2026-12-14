-- MELA: Fix duplicate + all-inactive billing options.
--
-- Root cause: migration 0061 inserted new rows without checking for
-- existing ones from migration 0056, creating duplicates. Admin panel
-- then set all rows inactive (possibly deactivating the wrong rows).
--
-- This script:
--   1. Deletes ALL existing account_billing_options rows
--   2. Re-inserts the canonical 12 rows (3 plans × 4 cycles) all active
--   3. Sets Pro monthly as featured

-- Step 1: wipe duplicates
delete from public.account_billing_options;

-- Step 2: re-insert canonical rows
insert into public.account_billing_options
  (plan, billing_cycle, price_etb, is_active, is_featured, display_order, badge_text)
values
  ('standard', 'monthly',    500,   true, false,  1,  null),
  ('standard', 'quarterly',  1350,  true, false,  2,  'Save 10%'),
  ('standard', 'biannual',   2500,  true, false,  3,  'Save 17%'),
  ('standard', 'yearly',     5000,  true, false,  4,  'Save 17%'),
  ('pro',      'monthly',    800,   true, true,   5,  'Most popular'),
  ('pro',      'quarterly',  2160,  true, false,  6,  'Save 10%'),
  ('pro',      'biannual',   4000,  true, false,  7,  'Save 17%'),
  ('pro',      'yearly',     8000,  true, false,  8,  'Save 17%'),
  ('premium',  'monthly',    1200,  true, false,  9,  null),
  ('premium',  'quarterly',  3240,  true, false, 10,  'Save 10%'),
  ('premium',  'biannual',   6000,  true, false, 11,  'Save 17%'),
  ('premium',  'yearly',     12000, true, false, 12,  'Save 17%');

-- Verify: should return 12 rows all active
select plan, billing_cycle, price_etb, is_active, is_featured
from public.account_billing_options
order by display_order;
