-- MELA 0067: Fix complete_sale() — restore is_service / low_stock_threshold
-- stock-skip logic that was lost when 0064 rewrote the function.
--
-- Problems fixed:
--   1. Stock check fired for service items (is_service = true) and for
--      items with stock tracking disabled (low_stock_threshold = -1),
--      causing "Insufficient stock" errors on every checkout with those items.
--   2. Stock deduction also ran for those items, corrupting their quantities.
--   3. Drop the old 9-param overload left by 0035 to eliminate PostgREST
--      ambiguity when the caller omits p_performed_by.
--
-- The correct logic (from 0050) defines "skip stock" as:
--   is_service = true  OR  stock_quantity = 999999  OR  low_stock_threshold = -1

-- ── Drop legacy 9-param overload (0035 signature) if it still exists ─────────
drop function if exists public.complete_sale(uuid,uuid,text,text,jsonb,uuid,text,uuid,text);

-- ── Rewrite with full correct logic ──────────────────────────────────────────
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
  v_skip_stock      boolean;
begin
  -- 1. Monthly sales limit check.
  if not check_monthly_sales_limit(p_business_id) then
    raise exception 'Monthly sales limit reached. Upgrade to Premium for unlimited sales.';
  end if;

  -- 2. Caller must be the authenticated owner.
  if auth.uid() is null or auth.uid() <> p_owner_id then
    raise exception 'Unauthorized';
  end if;

  -- 3. Validate payment method.
  if p_payment_method not in ('cash','telebirr','cbe_birr','bank_transfer') then
    raise exception 'Invalid payment method: %', p_payment_method;
  end if;

  -- 4. Validate items array.
  if jsonb_array_length(p_items) = 0 then
    raise exception 'Cart is empty';
  end if;

  -- 5. Resolve staff name snapshot.
  if p_performed_by is not null then
    select name into v_staff_name
    from public.staff_members
    where id = p_performed_by and owner_id = p_owner_id;
  end if;

  -- 6. Idempotency check.
  v_idempotency_key := coalesce(p_idempotency_key, gen_random_uuid());

  select id, total into v_existing
  from public.sales
  where owner_id = p_owner_id and idempotency_key = v_idempotency_key;

  if found then
    return jsonb_build_object(
      'sale_id',        v_existing.id,
      'total',          v_existing.total,
      'already_exists', true
    );
  end if;

  -- 7. Payment status.
  v_payment_status := case when p_payment_method = 'cash' then 'paid' else 'pending' end;

  -- 8. First pass: lock rows, check stock, accumulate totals.
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::numeric;
    if v_qty <= 0 then
      raise exception 'Quantity must be greater than zero';
    end if;

    select * into v_product
    from public.products
    where id = (v_item->>'product_id')::uuid and owner_id = p_owner_id
    for update;

    if not found then
      raise exception 'Product not found or not owned by caller: %', v_item->>'product_id';
    end if;

    -- Skip stock check for:
    --   • explicit service items (is_service = true)
    --   • legacy service sentinel (stock_quantity = 999999)
    --   • tracking-disabled items (low_stock_threshold = -1)
    v_skip_stock := v_product.is_service
                 or v_product.stock_quantity = 999999
                 or v_product.low_stock_threshold = -1;

    if not v_skip_stock and v_product.stock_quantity < v_qty then
      raise exception 'Insufficient stock for "%". Available: %, requested: %',
        v_product.name, v_product.stock_quantity, v_qty;
    end if;

    v_line     := round(v_product.selling_price * v_qty, 2);
    v_subtotal := v_subtotal + v_line;
  end loop;

  v_total := v_subtotal;

  -- 9. Insert sale row.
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

  -- 10. Second pass: insert sale_items, deduct stock (physical only), log movements.
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::numeric;

    select * into v_product
    from public.products
    where id = (v_item->>'product_id')::uuid and owner_id = p_owner_id;

    v_line := round(v_product.selling_price * v_qty, 2);

    v_skip_stock := v_product.is_service
                 or v_product.stock_quantity = 999999
                 or v_product.low_stock_threshold = -1;

    insert into public.sale_items (
      sale_id, product_id, product_name, unit_price, unit_cost, quantity, line_total
    )
    values (
      v_sale_id, v_product.id, v_product.name,
      v_product.selling_price, v_product.cost_price, v_qty, v_line
    );

    -- Only deduct stock and log movement for physical tracked products.
    if not v_skip_stock then
      v_stock_after := v_product.stock_quantity - v_qty;
      update public.products
         set stock_quantity = v_stock_after
       where id = v_product.id and owner_id = p_owner_id;

      insert into public.inventory_movements (
        owner_id, business_id, product_id, product_name,
        movement_type, quantity_change, stock_before, stock_after, reference_id
      )
      values (
        p_owner_id, p_business_id, v_product.id, v_product.name,
        'sale', -v_qty, v_product.stock_quantity, v_stock_after, v_sale_id
      );
    end if;
  end loop;

  -- 11. Activity log (best-effort — won't fail the sale if function missing).
  begin
    perform public.add_activity_log(
      p_owner_id,
      p_business_id,
      p_performed_by,
      'sale',
      v_sale_id,
      jsonb_build_object(
        'total',          v_total,
        'staff_name',     v_staff_name,
        'payment_method', p_payment_method
      )
    );
  exception when others then
    null; -- activity log failure must never abort the sale
  end;

  return jsonb_build_object(
    'sale_id',        v_sale_id,
    'total',          v_total,
    'payment_status', v_payment_status,
    'already_exists', false
  );
end;
$$;

-- Re-grant on the canonical 10-param signature.
revoke execute on function public.complete_sale(uuid,uuid,text,text,jsonb,uuid,uuid,text,uuid,text) from public;
grant  execute on function public.complete_sale(uuid,uuid,text,text,jsonb,uuid,uuid,text,uuid,text) to authenticated;
