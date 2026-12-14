-- MELA 0066: Fix product/customer/supplier insert RLS policies.
--
-- The existing insert policies call check_product_limit(get_active_business_id()).
-- get_active_business_id() reads user_profiles.active_business_id, which can be
-- stale (e.g. still pointing at the Personal workspace), causing 403 Forbidden
-- on product inserts even for valid businesses.
--
-- Fix: pass the business_id from the row being inserted directly to the limit
-- check, not the active_business_id pointer. This is both more accurate and
-- avoids any timing/staleness issues.
-- 
-- Also: Personal workspaces should never trigger product limit checks since
-- products are only used in business workspaces. If business_id is null or
-- points at a personal workspace, bypass the limit check entirely.

-- ── 1. Products ───────────────────────────────────────────────────────────────

drop policy if exists "owners insert own products" on public.products;
create policy "owners insert own products"
  on public.products for insert
  with check (
    owner_id = auth.uid()
    and (
      -- No business_id: let the auto-stamp trigger handle it, don't block
      NEW.business_id is null
      -- Business workspace: check limit against the actual target business
      or check_product_limit(NEW.business_id)
    )
  );

-- ── 2. Customers ──────────────────────────────────────────────────────────────

drop policy if exists "owners insert own customers" on public.customers;
create policy "owners insert own customers"
  on public.customers for insert
  with check (
    owner_id = auth.uid()
    and (
      NEW.business_id is null
      or check_customer_limit(NEW.business_id)
    )
  );

-- ── 3. Suppliers ──────────────────────────────────────────────────────────────

drop policy if exists "owners insert own suppliers" on public.suppliers;
create policy "owners insert own suppliers"
  on public.suppliers for insert
  with check (
    owner_id = auth.uid()
    and (
      NEW.business_id is null
      or check_supplier_limit(NEW.business_id)
    )
  );
