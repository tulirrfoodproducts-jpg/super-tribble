-- Apply this after supabase/schema.sql.
-- One database transaction creates/reuses the customer and product, then saves
-- the order, its single order item, and any initial payment together.
create or replace function public.create_ghee_order(
  p_customer_name text,
  p_customer_phone text,
  p_customer_type public.customer_type,
  p_product_name text,
  p_ghee_type text,
  p_pack_size text,
  p_unit text,
  p_quantity numeric,
  p_unit_price numeric,
  p_gst_enabled boolean,
  p_amount_paid numeric default 0
)
returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_owner_id uuid := auth.uid();
  v_customer_id uuid;
  v_product_id uuid;
  v_order_id uuid;
  v_amount numeric(12,2);
  v_invoice text;
begin
  if v_owner_id is null then
    raise exception 'You must be signed in to create an order';
  end if;
  if nullif(trim(p_customer_name), '') is null or nullif(trim(p_product_name), '') is null then
    raise exception 'Customer and product names are required';
  end if;
  if p_quantity is null or p_quantity <= 0 or p_unit_price is null or p_unit_price < 0 then
    raise exception 'Quantity and unit price are invalid';
  end if;

  v_amount := round(p_quantity * p_unit_price, 2);
  if coalesce(p_amount_paid, 0) < 0 or coalesce(p_amount_paid, 0) > v_amount then
    raise exception 'Payment must be between zero and the invoice total';
  end if;

  if nullif(trim(p_customer_phone), '') is not null then
    select id into v_customer_id
    from public.customers
    where owner_id = v_owner_id and phone = trim(p_customer_phone)
    order by created_at desc limit 1;
  else
    select id into v_customer_id
    from public.customers
    where owner_id = v_owner_id and lower(name) = lower(trim(p_customer_name))
    order by created_at desc limit 1;
  end if;

  if v_customer_id is null then
    insert into public.customers(owner_id, name, phone, customer_type)
    values (v_owner_id, trim(p_customer_name), nullif(trim(p_customer_phone), ''), p_customer_type)
    returning id into v_customer_id;
  end if;

  select id into v_product_id
  from public.products
  where owner_id = v_owner_id and lower(name) = lower(trim(p_product_name))
  order by created_at desc limit 1;

  if v_product_id is null then
    insert into public.products(owner_id, name, ghee_type, pack_size, unit, default_unit_price)
    values (v_owner_id, trim(p_product_name), p_ghee_type, coalesce(nullif(trim(p_pack_size), ''), 'Custom'), coalesce(nullif(trim(p_unit), ''), 'unit'), p_unit_price)
    returning id into v_product_id;
  end if;

  v_invoice := 'TG-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into public.orders(owner_id, customer_id, invoice_number, booking_date, status, subtotal, gst_enabled, gst_amount, total_amount)
  values (v_owner_id, v_customer_id, v_invoice, current_date, 'booked', v_amount, coalesce(p_gst_enabled, false), 0, v_amount)
  returning id into v_order_id;

  insert into public.order_items(order_id, product_id, product_name, ghee_type, pack_size, quantity, unit_price, gst_rate)
  values (v_order_id, v_product_id, trim(p_product_name), p_ghee_type, coalesce(nullif(trim(p_pack_size), ''), 'Custom'), p_quantity, p_unit_price, 0);

  if coalesce(p_amount_paid, 0) > 0 then
    insert into public.payments(owner_id, order_id, amount, payment_date, method)
    values (v_owner_id, v_order_id, p_amount_paid, current_date, 'other');
  end if;

  return v_order_id;
end;
$$;

grant execute on function public.create_ghee_order(text, text, public.customer_type, text, text, text, text, numeric, numeric, boolean, numeric) to authenticated;

-- Ensure the balance view respects the caller's table RLS policies (Postgres 15+).
alter view public.order_balances set (security_invoker = true);
grant select on public.order_balances to authenticated;
