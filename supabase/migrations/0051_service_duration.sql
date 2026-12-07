-- MELA 0051: Add optional duration_minutes to products (for service items).
-- Services like spa treatments, massage, haircuts benefit from tracking duration.

alter table public.products
  add column if not exists duration_minutes integer null;

-- No backfill needed — null = not set, which is the correct default.
