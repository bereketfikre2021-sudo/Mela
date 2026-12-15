-- MELA 0068: Fix check_product_limit (and all other limit checks) to:
--
--   1. Count rows per business_id, not per owner_id.
--      The old functions counted ALL products/customers/suppliers across
--      every business the owner has, so a user with 3 businesses would
--      hit the free limit (5) after adding just 5 products total.
--
--   2. Treat an active trial as premium.
--      get_effective_plan() already does this, but the limit functions
--      were written to compare counts against plan_limits where plan='free'
--      AFTER the premium check — so if get_effective_plan returned
--      'premium' during trial they would still return true. The real bug
--      was (1): the count was always owner-scoped so it always exceeded
--      the per-business free limit for multi-business accounts.
--
-- Fix: scope all counts to business_id instead of owner_id.

-- ── check_product_limit ───────────────────────────────────────────────────────
create or replace function public.check_product_limit(p_business_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Premium (or active trial) = unlimited
  if public.get_effective_plan(p_business_id) = 'premium' then
    return true;
  end if;
  -- Count products scoped to this business only
  return (
    select count(*)
    from public.products
    where business_id = p_business_id
  ) < (
    select max_products
    from public.plan_limits
    where plan = 'free'
  );
end;
$$;
grant execute on function public.check_product_limit(uuid) to authenticated;

-- ── check_customer_limit ──────────────────────────────────────────────────────
create or replace function public.check_customer_limit(p_business_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.get_effective_plan(p_business_id) = 'premium' then
    return true;
  end if;
  return (
    select count(*)
    from public.customers
    where business_id = p_business_id
  ) < (
    select max_customers
    from public.plan_limits
    where plan = 'free'
  );
end;
$$;
grant execute on function public.check_customer_limit(uuid) to authenticated;

-- ── check_supplier_limit ──────────────────────────────────────────────────────
create or replace function public.check_supplier_limit(p_business_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.get_effective_plan(p_business_id) = 'premium' then
    return true;
  end if;
  return (
    select count(*)
    from public.suppliers
    where business_id = p_business_id
  ) < (
    select max_suppliers
    from public.plan_limits
    where plan = 'free'
  );
end;
$$;
grant execute on function public.check_supplier_limit(uuid) to authenticated;

-- ── check_monthly_sales_limit ─────────────────────────────────────────────────
create or replace function public.check_monthly_sales_limit(p_business_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.get_effective_plan(p_business_id) = 'premium' then
    return true;
  end if;
  return (
    select count(*)
    from public.sales
    where business_id = p_business_id
      and created_at >= date_trunc('month', now())
      and created_at <  date_trunc('month', now()) + interval '1 month'
  ) < (
    select max_sales_per_month
    from public.plan_limits
    where plan = 'free'
  );
end;
$$;
grant execute on function public.check_monthly_sales_limit(uuid) to authenticated;

-- ── check_monthly_purchases_limit ─────────────────────────────────────────────
create or replace function public.check_monthly_purchases_limit(p_business_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.get_effective_plan(p_business_id) = 'premium' then
    return true;
  end if;
  return (
    select count(*)
    from public.purchases
    where business_id = p_business_id
      and created_at >= date_trunc('month', now())
      and created_at <  date_trunc('month', now()) + interval '1 month'
  ) < (
    select max_purchases_per_month
    from public.plan_limits
    where plan = 'free'
  );
end;
$$;
grant execute on function public.check_monthly_purchases_limit(uuid) to authenticated;
