-- MELA 0064: Staff performance tracking.
--
-- Adds performed_by + staff_name snapshot columns to sales and expenses.
-- Updates complete_sale() to accept and stamp the performing staff member.
-- Adds per-staff report RPCs.

-- ── 1. Add performed_by + staff_name to sales ─────────────────────────────────

alter table public.sales
  add column if not exists performed_by  uuid references public.staff_members(id) on delete set null,
  add column if not exists staff_name    text;   -- snapshot of staff name at sale time

create index if not exists sales_performed_by_idx
  on public.sales (owner_id, performed_by)
  where performed_by is not null;

-- ── 2. Add performed_by + staff_name to expenses ──────────────────────────────

alter table public.expenses
  add column if not exists performed_by  uuid references public.staff_members(id) on delete set null,
  add column if not exists staff_name    text;

create index if not exists expenses_performed_by_idx
  on public.expenses (owner_id, performed_by)
  where performed_by is not null;

-- ── 3. Update complete_sale() to accept p_performed_by ────────────────────────
-- Existing 6-arg signature is extended with an optional 7th arg.
-- Existing callers that don't pass performed_by continue to work (defaults null).

create or replace function public.complete_sale(
  p_owner_id        uuid,
  p_business_id     uuid,
  p_sale_number     text,
  p_payment_method  text,
  p_items           jsonb,
  p_idempotency_key uuid    default null,
  p_performed_by    uuid    default null,
  p_customer_name   text    default null,
  p_customer_id     uuid    default null,
  p_notes           text    default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale_id         uuid;
  v_idempotency_key uuid;
  v_subtotal        numeric(12,2) := 0;
  v_total           numeric(12,2) := 0;
  v_payment_status  text;
  v_item            jsonb;
  v_product         record;
  v_qty             numeric(12,3);
  v_line            numeric(12,2);
  v_existing        record;
  v_stock_after     numeric(12,3);
  v_staff_name      text;
begin
  if not check_monthly_sales_limit(p_business_id) then
    raise exception 'Monthly sales limit reached. Upgrade to Premium for unlimited sales.';
  end if;
  if auth.uid() is null or auth.uid() <> p_owner_id then
    raise exception 'Unauthorized';
  end if;
  if p_payment_method not in ('cash','telebirr','bank_transfer','cbe_birr') then
    raise exception 'Invalid payment method: %', p_payment_method;
  end if;
  if jsonb_array_length(p_items) = 0 then
    raise exception 'Cart is empty';
  end if;

  -- Resolve staff name snapshot
  if p_performed_by is not null then
    select name into v_staff_name
    from public.staff_members
    where id = p_performed_by and owner_id = p_owner_id;
  end if;

  v_idempotency_key := coalesce(p_idempotency_key, gen_random_uuid());

  select id, total into v_existing
  from public.sales
  where owner_id = p_owner_id and idempotency_key = v_idempotency_key;

  if found then
    return jsonb_build_object('sale_id', v_existing.id, 'total', v_existing.total, 'already_exists', true);
  end if;

  v_payment_status := case when p_payment_method = 'cash' then 'paid' else 'pending' end;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::numeric;
    if v_qty <= 0 then raise exception 'Quantity must be greater than zero'; end if;
    select * into v_product from public.products
    where id = (v_item->>'product_id')::uuid and owner_id = p_owner_id for update;
    if not found then
      raise exception 'Product not found or not owned by caller: %', v_item->>'product_id';
    end if;
    if v_product.stock_quantity < v_qty then
      raise exception 'Insufficient stock for "%". Available: %, requested: %',
        v_product.name, v_product.stock_quantity, v_qty;
    end if;
    v_line     := round(v_product.selling_price * v_qty, 2);
    v_subtotal := v_subtotal + v_line;
  end loop;

  v_total := v_subtotal;

  insert into public.sales (
    owner_id, business_id, sale_number, subtotal, total,
    payment_method, payment_status, idempotency_key,
    customer_name, customer_id, notes,
    performed_by, staff_name
  )
  values (
    p_owner_id, p_business_id, p_sale_number, v_subtotal, v_total,
    p_payment_method, v_payment_status, v_idempotency_key,
    p_customer_name, p_customer_id, p_notes,
    p_performed_by, v_staff_name
  )
  returning id into v_sale_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::numeric;
    select * into v_product from public.products
    where id = (v_item->>'product_id')::uuid and owner_id = p_owner_id;
    v_line        := round(v_product.selling_price * v_qty, 2);
    v_stock_after := v_product.stock_quantity - v_qty;
    insert into public.sale_items (sale_id, product_id, product_name, unit_price, unit_cost, quantity, line_total)
    values (v_sale_id, v_product.id, v_product.name, v_product.selling_price, v_product.cost_price, v_qty, v_line);
    update public.products set stock_quantity = v_stock_after where id = v_product.id and owner_id = p_owner_id;
    insert into public.inventory_movements (owner_id, business_id, product_id, product_name, movement_type, quantity_change, stock_before, stock_after, reference_id)
    values (p_owner_id, p_business_id, v_product.id, v_product.name, 'sale', -v_qty, v_product.stock_quantity, v_stock_after, v_sale_id);
  end loop;

  -- Log to activity_log
  perform public.add_activity_log(
    p_owner_id,
    p_business_id,
    p_performed_by,
    'sale',
    v_sale_id,
    jsonb_build_object('total', v_total, 'staff_name', v_staff_name, 'payment_method', p_payment_method)
  );

  return jsonb_build_object(
    'sale_id',        v_sale_id,
    'total',          v_total,
    'payment_status', v_payment_status,
    'already_exists', false
  );
end;
$$;

revoke execute on function public.complete_sale(uuid,uuid,text,text,jsonb,uuid,uuid,text,uuid,text) from public;
grant  execute on function public.complete_sale(uuid,uuid,text,text,jsonb,uuid,uuid,text,uuid,text) to authenticated;

-- ── 4. get_staff_performance() RPC ────────────────────────────────────────────
-- Returns per-staff breakdown of sales count, revenue, and expenses for a date range.

create or replace function public.get_staff_performance(
  p_owner_id    uuid,
  p_business_id uuid,
  p_from_ts     timestamptz,
  p_to_ts       timestamptz
)
returns table (
  staff_id        uuid,
  staff_name      text,
  sales_count     bigint,
  total_revenue   numeric,
  expenses_count  bigint,
  total_expenses  numeric
)
language sql
security definer
stable
set search_path = public
as $$
  with staff_sales as (
    select
      s.performed_by,
      coalesce(s.staff_name, 'Owner') as sname,
      count(*)                        as sales_count,
      sum(s.total)                    as total_revenue
    from public.sales s
    where s.owner_id    = p_owner_id
      and s.business_id = p_business_id
      and s.sold_at    >= p_from_ts
      and s.sold_at    <= p_to_ts
      and s.payment_status = 'paid'
    group by s.performed_by, s.staff_name
  ),
  staff_expenses as (
    select
      e.performed_by,
      count(*)        as expenses_count,
      sum(e.amount)   as total_expenses
    from public.expenses e
    where e.owner_id    = p_owner_id
      and e.business_id = p_business_id
      and e.expense_date >= p_from_ts::date
      and e.expense_date <= p_to_ts::date
      and coalesce(e.is_owner_withdrawal, false) = false
    group by e.performed_by
  )
  select
    ss.performed_by                              as staff_id,
    ss.sname                                     as staff_name,
    ss.sales_count,
    ss.total_revenue,
    coalesce(se.expenses_count, 0)              as expenses_count,
    coalesce(se.total_expenses, 0)              as total_expenses
  from staff_sales ss
  left join staff_expenses se on se.performed_by is not distinct from ss.performed_by
  order by ss.total_revenue desc;
$$;

grant execute on function public.get_staff_performance(uuid, uuid, timestamptz, timestamptz) to authenticated;
