-- MELA 0050: Add is_service flag to products.
--
-- Replaces the stock_quantity = 999999 sentinel with an explicit boolean.
-- Services skip stock checking and stock deduction in complete_sale().
-- Existing service rows (stock_quantity = 999999 OR low_stock_threshold = -1
-- which is the FnB "no tracking" sentinel) keep their stock values intact;
-- only the flag changes.

-- 1. Add the column
alter table public.products
  add column if not exists is_service boolean not null default false;

-- 2. Backfill: mark rows that were created as services
--    (stock_quantity = 999999 is the sentinel set by ProductForm for services)
update public.products
   set is_service = true
 where stock_quantity = 999999;

-- 3. Update complete_sale() to skip stock check and deduction for services
create or replace function public.complete_sale(
  p_owner_id        uuid,
  p_sale_number     text,
  p_payment_method  text,
  p_items           jsonb,
  p_idempotency_key uuid default null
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
begin
  -- 1. Caller must be the authenticated owner.
  if auth.uid() is null or auth.uid() <> p_owner_id then
    raise exception 'Unauthorized';
  end if;
  -- 2. Validate payment method.
  if p_payment_method not in ('cash','telebirr','cbe_birr','bank_transfer') then
    raise exception 'Invalid payment method: %', p_payment_method;
  end if;
  -- 3. Validate items array.
  if jsonb_array_length(p_items) = 0 then
    raise exception 'Cart is empty';
  end if;
  -- 4. Idempotency check.
  v_idempotency_key := coalesce(p_idempotency_key, gen_random_uuid());
  select id, total into v_existing
  from public.sales
  where owner_id = p_owner_id
    and idempotency_key = v_idempotency_key;
  if found then
    return jsonb_build_object(
      'sale_id',        v_existing.id,
      'total',          v_existing.total,
      'already_exists', true
    );
  end if;
  -- 5. Payment status.
  v_payment_status := case
    when p_payment_method = 'cash' then 'paid'
    else 'pending'
  end;
  -- 6. Lock product rows, verify ownership + stock (skip for services), accumulate totals.
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item->>'quantity')::numeric;
    if v_qty <= 0 then
      raise exception 'Quantity must be greater than zero';
    end if;
    select * into v_product
    from public.products
    where id = (v_item->>'product_id')::uuid
      and owner_id = p_owner_id
    for update;
    if not found then
      raise exception 'Product not found or not owned by caller: %',
        v_item->>'product_id';
    end if;
    -- Skip stock check for services.
    if not v_product.is_service and v_product.stock_quantity < v_qty then
      raise exception 'Insufficient stock for "%". Available: %, requested: %',
        v_product.name, v_product.stock_quantity, v_qty;
    end if;
    v_line     := round(v_product.selling_price * v_qty, 2);
    v_subtotal := v_subtotal + v_line;
  end loop;
  v_total := v_subtotal;
  -- 7. Insert sale row.
  insert into public.sales (
    owner_id, sale_number, subtotal, total,
    payment_method, payment_status, idempotency_key
  )
  values (
    p_owner_id, p_sale_number, v_subtotal, v_total,
    p_payment_method, v_payment_status, v_idempotency_key
  )
  returning id into v_sale_id;
  -- 8. Insert sale_items with cost snapshot. Deduct stock only for physical products.
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item->>'quantity')::numeric;
    select * into v_product
    from public.products
    where id = (v_item->>'product_id')::uuid
      and owner_id = p_owner_id;
    v_line := round(v_product.selling_price * v_qty, 2);
    insert into public.sale_items
      (sale_id, product_id, product_name, unit_price, unit_cost, quantity, line_total)
    values
      (v_sale_id,
       v_product.id,
       v_product.name,
       v_product.selling_price,
       v_product.cost_price,
       v_qty,
       v_line);
    -- Only deduct stock for physical products (not services).
    if not v_product.is_service then
      update public.products
         set stock_quantity = stock_quantity - v_qty
       where id = v_product.id
         and owner_id = p_owner_id;
    end if;
  end loop;
  return jsonb_build_object(
    'sale_id',        v_sale_id,
    'total',          v_total,
    'payment_status', v_payment_status,
    'already_exists', false
  );
end;
$$;
