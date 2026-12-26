-- AURIVON: Additive Migration 010
-- Fixes rental metadata persistence in create_checkout_order_atomic and adds
-- idempotent, partial cart reconciliation inside finalize_captured_payment.

begin;

-- 1. Track Buy Now vs Cart orders and cart reconciliation status on orders
alter table public.orders
  add column if not exists is_buy_now boolean not null default false,
  add column if not exists cart_reconciled_at timestamptz,
  add column if not exists cart_reconciliation_error text;

-- Ensure cart_items.updated_at is maintained automatically on every UPDATE/UPSERT
drop trigger if exists trg_cart_items_updated_at on public.cart_items;
create trigger trg_cart_items_updated_at
  before update on public.cart_items
  for each row execute function public.set_updated_at();

-- 2. Drop obsolete 16-parameter overload from 008 before creating the 17-parameter version
drop function if exists public.create_checkout_order_atomic(
  text, uuid, text, jsonb, text, text, text, double precision, double precision,
  numeric, numeric, numeric, integer, text, jsonb, jsonb
);

create or replace function public.create_checkout_order_atomic(
  p_order_number text,
  p_customer_id uuid,
  p_attempt_key text,
  p_shipping_address jsonb,
  p_customer_locality text,
  p_customer_city text,
  p_customer_pincode text,
  p_customer_latitude double precision,
  p_customer_longitude double precision,
  p_subtotal numeric,
  p_delivery_total numeric,
  p_total_amount numeric,
  p_amount_paise integer,
  p_razorpay_order_id text,
  p_items jsonb,
  p_shipments jsonb,
  p_is_buy_now boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order_id uuid;
begin
  insert into public.orders (
    order_number,
    customer_id,
    attempt_key,
    shipping_address,
    customer_locality,
    customer_city,
    customer_pincode,
    customer_latitude,
    customer_longitude,
    subtotal,
    delivery_total,
    total_amount,
    order_status,
    is_buy_now
  ) values (
    p_order_number,
    p_customer_id,
    p_attempt_key,
    p_shipping_address,
    p_customer_locality,
    p_customer_city,
    p_customer_pincode,
    p_customer_latitude,
    p_customer_longitude,
    p_subtotal,
    p_delivery_total,
    p_total_amount,
    'pending_payment',
    coalesce(p_is_buy_now, false)
  )
  returning id into v_order_id;

  insert into public.order_items (
    order_id,
    seller_id,
    product_id,
    product_name,
    product_image,
    unit_price,
    quantity,
    line_total,
    fulfilment_type,
    purchase_mode,
    rental_days
  )
  select
    v_order_id,
    (x->>'seller_id')::uuid,
    (x->>'product_id')::uuid,
    x->>'product_name',
    x->>'product_image',
    (x->>'unit_price')::numeric,
    (x->>'quantity')::integer,
    (x->>'line_total')::numeric,
    (x->>'fulfilment_type')::public.fulfilment_type,
    coalesce(nullif(x->>'purchase_mode', ''), 'buy'),
    case
      when coalesce(nullif(x->>'purchase_mode', ''), 'buy') = 'rent'
        then (x->>'rental_days')::integer
      else null
    end
  from jsonb_array_elements(p_items) as x;

  insert into public.shipments (
    order_id,
    seller_id,
    fulfilment_type,
    provider_name,
    delivery_fee,
    estimated_minutes,
    status,
    raw_response
  )
  select
    v_order_id,
    (s->>'seller_id')::uuid,
    (s->>'fulfilment_type')::public.fulfilment_type,
    s->>'provider_name',
    coalesce((s->>'delivery_fee')::numeric, 0),
    (s->>'estimated_minutes')::integer,
    (s->>'status')::public.shipment_status,
    s->'raw_response'
  from jsonb_array_elements(p_shipments) as s;

  insert into public.payments (
    order_id,
    razorpay_order_id,
    amount,
    amount_paise,
    currency,
    status
  ) values (
    v_order_id,
    p_razorpay_order_id,
    p_total_amount,
    p_amount_paise,
    'INR',
    'pending'
  );

  return v_order_id;
end;
$$;

revoke execute on function public.create_checkout_order_atomic(
  text, uuid, text, jsonb, text, text, text, double precision, double precision,
  numeric, numeric, numeric, integer, text, jsonb, jsonb, boolean
) from public, anon, authenticated;
grant execute on function public.create_checkout_order_atomic(
  text, uuid, text, jsonb, text, text, text, double precision, double precision,
  numeric, numeric, numeric, integer, text, jsonb, jsonb, boolean
) to service_role;

-- 3. Update finalize_captured_payment to also perform idempotent, partial cart reconciliation
create or replace function public.finalize_captured_payment(
  p_order_id uuid,
  p_razorpay_order_id text,
  p_razorpay_payment_id text,
  p_razorpay_signature text,
  p_event_id text,
  p_actor_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_payment public.payments%rowtype;
  v_item record;
  v_prod public.products%rowtype;
  v_new_qty integer;
  v_new_status public.availability_status;
  v_events text[];
  v_cart_id uuid;
  v_cart_item public.cart_items%rowtype;
  v_reconcile_warnings text[] := array[]::text[];
begin
  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'ORDER_NOT_FOUND');
  end if;

  select * into v_payment
  from public.payments
  where order_id = p_order_id and razorpay_order_id = p_razorpay_order_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'PAYMENT_NOT_FOUND');
  end if;

  v_events := coalesce(v_payment.processed_webhook_events, array[]::text[]);

  if p_event_id is not null and p_event_id <> '' and p_event_id = any(v_events) then
    return jsonb_build_object(
      'ok', true,
      'idempotent', true,
      'order_status', v_order.order_status,
      'payment_status', v_payment.status
    );
  end if;

  if p_event_id is not null and p_event_id <> '' then
    v_events := array_append(v_events, p_event_id);
  end if;

  -- Already finalized or refunded: never double-decrement stock
  if v_payment.status in ('captured', 'refunded')
     or v_order.order_status in ('confirmed', 'processing', 'partially_shipped', 'delivered', 'refunded', 'reconciliation_required') then
    update public.payments
    set processed_webhook_events = v_events
    where id = v_payment.id;

    return jsonb_build_object(
      'ok', true,
      'idempotent', true,
      'order_status', v_order.order_status,
      'payment_status', v_payment.status
    );
  end if;

  -- Lock all affected products in deterministic order and verify aggregate requested quantity
  for v_item in
    select oi.product_id, sum(oi.quantity)::integer as total_qty, min(oi.product_name) as product_name
    from public.order_items oi
    where oi.order_id = p_order_id
    group by oi.product_id
    order by oi.product_id
  loop
    select * into v_prod
    from public.products
    where id = v_item.product_id
    for update;

    if not found or v_prod.quantity < v_item.total_qty then
      update public.payments
      set
        razorpay_payment_id = coalesce(p_razorpay_payment_id, razorpay_payment_id),
        razorpay_signature = coalesce(p_razorpay_signature, razorpay_signature),
        status = 'captured',
        reconciliation_reason = format('Insufficient stock for %s after capture', v_item.product_name),
        processed_webhook_events = v_events
      where id = v_payment.id;

      update public.orders
      set order_status = 'reconciliation_required'
      where id = p_order_id;

      return jsonb_build_object(
        'ok', false,
        'reconciliation_required', true,
        'order_status', 'reconciliation_required',
        'payment_status', 'captured',
        'reason', format('Insufficient stock for %s after capture', v_item.product_name)
      );
    end if;
  end loop;

  -- All lines verified; decrement stock and record sale movements atomically
  for v_item in
    select oi.product_id, oi.seller_id, oi.quantity
    from public.order_items oi
    where oi.order_id = p_order_id
    order by oi.product_id
  loop
    select * into v_prod
    from public.products
    where id = v_item.product_id;

    v_new_qty := v_prod.quantity - v_item.quantity;
    v_new_status := case
      when v_new_qty = 0 then 'out_of_stock'::public.availability_status
      when v_new_qty <= v_prod.low_stock_threshold then 'low_stock'::public.availability_status
      else v_prod.availability_status
    end;

    update public.products
    set quantity = v_new_qty, availability_status = v_new_status
    where id = v_prod.id;

    insert into public.inventory_movements (
      product_id,
      seller_id,
      change_amount,
      previous_quantity,
      new_quantity,
      movement_type,
      note,
      created_by
    ) values (
      v_prod.id,
      v_item.seller_id,
      -v_item.quantity,
      v_prod.quantity,
      v_new_qty,
      'sale',
      format('Order %s', v_order.order_number),
      coalesce(p_actor_id, v_order.customer_id)
    );
  end loop;

  update public.payments
  set
    razorpay_payment_id = coalesce(p_razorpay_payment_id, razorpay_payment_id),
    razorpay_signature = coalesce(p_razorpay_signature, razorpay_signature),
    status = 'captured',
    processed_webhook_events = v_events
  where id = v_payment.id;

  update public.orders
  set order_status = 'confirmed'
  where id = p_order_id;

  -- Idempotent, partial cart reconciliation for bag orders (never clears Buy Now or post-order additions)
  if not coalesce(v_order.is_buy_now, false) and v_order.cart_reconciled_at is null then
    begin
      select id into v_cart_id
      from public.carts
      where user_id = v_order.customer_id
      for update;

      if found then
        for v_item in
          select oi.product_id, sum(oi.quantity)::integer as purchased_qty
          from public.order_items oi
          where oi.order_id = p_order_id
          group by oi.product_id
          order by oi.product_id
        loop
          select * into v_cart_item
          from public.cart_items
          where cart_id = v_cart_id and product_id = v_item.product_id
          for update;

          if found then
            if v_cart_item.created_at > v_order.created_at then
              v_reconcile_warnings := array_append(
                v_reconcile_warnings,
                format('Skipped product %s: added or re-added after order creation', v_item.product_id)
              );
            elsif v_cart_item.updated_at > v_order.created_at then
              v_reconcile_warnings := array_append(
                v_reconcile_warnings,
                format('Skipped product %s: cart row modified after order creation', v_item.product_id)
              );
            elsif v_cart_item.quantity <= v_item.purchased_qty then
              delete from public.cart_items where id = v_cart_item.id;
            else
              update public.cart_items
              set quantity = v_cart_item.quantity - v_item.purchased_qty
              where id = v_cart_item.id;
            end if;
          end if;
        end loop;
      end if;

      update public.orders
      set cart_reconciled_at = now(),
          cart_reconciliation_error = case
            when coalesce(array_length(v_reconcile_warnings, 1), 0) > 0
              then array_to_string(v_reconcile_warnings, '; ')
            else null
          end
      where id = p_order_id;
    exception when others then
      update public.orders
      set cart_reconciliation_error = sqlerrm
      where id = p_order_id;
    end;
  end if;

  return jsonb_build_object(
    'ok', true,
    'idempotent', false,
    'order_status', 'confirmed',
    'payment_status', 'captured'
  );
end;
$$;

revoke execute on function public.finalize_captured_payment(
  uuid, text, text, text, text, uuid
) from public, anon, authenticated;
grant execute on function public.finalize_captured_payment(
  uuid, text, text, text, text, uuid
) to service_role;

commit;
