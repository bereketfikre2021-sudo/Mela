-- MELA 0066: Fix product/customer/supplier insert RLS policies.
--
-- The existing insert policies call check_product_limit(get_active_business_id()).
-- get_active_business_id() reads user_profiles.active_business_id, which can be
-- stale (e.g. still pointing at the Personal workspace), causing 403 Forbidden
-- on product inserts even for valid businesses.
--
-- Fix: reference business_id directly from the row being inserted instead of
-- reading it from the user profile pointer. This is both more accurate and
-- avoids any timing/staleness issues.
--
-- Note: RLS WITH CHECK expressions reference the new row's columns directly.
-- The NEW pseudo-table is only available inside trigger functions, not policies.
--
-- Also: if business_id is null, bypass the limit check entirely and let the
-- auto-stamp trigger fill it in after insert.

-- ── 1. Products ───────────────────────────────────────────────────────────────

drop policy if exists "owners insert own products" on public.products;
create policy "owners insert own products"
  on public.products for insert
  with check (
    owner_id = auth.uid()
    and (
      -- No business_id: let the auto-stamp trigger handle it, don't block
      business_id is null
      -- Business workspace: check limit against the actual target business
      or check_product_limit(business_id)
    )
  );

-- ── 2. Customers ──────────────────────────────────────────────────────────────

drop policy if exists "owners insert own customers" on public.customers;
create policy "owners insert own customers"
  on public.customers for insert
  with check (
    owner_id = auth.uid()
    and (
      business_id is null
      or check_customer_limit(business_id)
    )
  );

-- ── 3. Suppliers ──────────────────────────────────────────────────────────────

drop policy if exists "owners insert own suppliers" on public.suppliers;
create policy "owners insert own suppliers"
  on public.suppliers for insert
  with check (
    owner_id = auth.uid()
    and (
      business_id is null
      or check_supplier_limit(business_id)
    )
  );
