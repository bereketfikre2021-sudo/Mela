-- MELA 0041: Product category, sort order, and business display settings.

-- ── Products: category + sort_order ─────────────────────────────────────────
alter table public.products
  add column if not exists category     text,
  add column if not exists sort_order   int not null default 0;

create index if not exists products_sort_order_idx
  on public.products (owner_id, sort_order asc);

-- ── Businesses: display settings ─────────────────────────────────────────────
-- show_product_images: when true, image thumbnails show on product cards
--   and image upload is required when adding products.
alter table public.businesses
  add column if not exists show_product_images boolean not null default false;
