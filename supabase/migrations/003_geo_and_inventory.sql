-- AURIVON Phase 1 & 4: Geo-Recommendations, Atomic Inventory & Return Policy RPCs

-- 1. Atomic Stock Adjustment (Prevents negative stock & overselling)
create or replace function public.adjust_product_stock(
  p_product_id uuid,
  p_change_amount integer,
  p_movement_type public.movement_type,
  p_note text default null
)
returns public.products
language plpgsql
security definer
set search_path = public
as $$
declare
  v_seller_id uuid;
  v_product public.products;
  v_new_qty integer;
  v_new_status public.availability_status;
begin
  v_seller_id := public.current_seller_id();
  if v_seller_id is null and not public.is_admin() then
    raise exception 'Unauthorised: seller profile not found';
  end if;

  select * into v_product
  from public.products
  where id = p_product_id
  for update;

  if not found then
    raise exception 'Product not found';
  end if;

  if not public.is_admin() and v_product.seller_id <> v_seller_id then
    raise exception 'Forbidden: you do not own this product';
  end if;

  v_new_qty := v_product.quantity + p_change_amount;
  if v_new_qty < 0 then
    raise exception 'Insufficient stock: available quantity is %, cannot adjust by %', v_product.quantity, p_change_amount;
  end if;

  -- Preserve archived or temporarily_unavailable unless restocking explicitly from out_of_stock
  if v_product.availability_status in ('archived', 'temporarily_unavailable') then
    v_new_status := v_product.availability_status;
  elsif v_new_qty = 0 then
    v_new_status := 'out_of_stock';
  elsif v_new_qty <= v_product.low_stock_threshold then
    v_new_status := 'low_stock';
  else
    v_new_status := 'available';
  end if;

  update public.products
  set quantity = v_new_qty,
      availability_status = v_new_status
  where id = p_product_id
  returning * into v_product;

  insert into public.inventory_movements (
    product_id, seller_id, change_amount, previous_quantity, new_quantity, movement_type, note, created_by
  ) values (
    p_product_id,
    v_product.seller_id,
    p_change_amount,
    v_product.quantity - p_change_amount,
    v_new_qty,
    p_movement_type,
    p_note,
    auth.uid()
  );

  return v_product;
end;
$$;

-- 2. PostGIS Nearby Product Recommendations with Configurable Weights
create or replace function public.get_nearby_products(
  p_customer_lat double precision default null,
  p_customer_lng double precision default null,
  p_customer_city text default null,
  p_category_slug text default null,
  p_search text default null,
  p_min_price numeric default null,
  p_max_price numeric default null,
  p_only_available boolean default false,
  p_max_distance_km double precision default null,
  p_limit integer default 40,
  p_offset integer default 0
)
returns table (
  id uuid,
  seller_id uuid,
  name text,
  slug text,
  description text,
  category_id uuid,
  category_name text,
  category_slug text,
  subcategory text,
  price numeric,
  quantity integer,
  primary_image text,
  availability_status public.availability_status,
  is_trending boolean,
  created_at timestamptz,
  shop_name text,
  shop_slug text,
  shop_profile_image text,
  shop_locality text,
  shop_city text,
  shop_pincode text,
  delivery_enabled boolean,
  collection_enabled boolean,
  reliability_score numeric,
  distance_km double precision,
  estimated_delivery_minutes integer,
  rank_score double precision
)
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_weights jsonb;
  w_cost double precision := 0.40;
  w_prox double precision := 0.30;
  w_time double precision := 0.15;
  w_rel double precision := 0.10;
  w_seller double precision := 0.05;
  v_point geography;
begin
  select value into v_weights
  from public.marketplace_settings
  where key = 'recommendation_weights';

  if v_weights is not null then
    w_cost := coalesce((v_weights->>'delivery_cost')::double precision, 0.40);
    w_prox := coalesce((v_weights->>'proximity')::double precision, 0.30);
    w_time := coalesce((v_weights->>'delivery_time')::double precision, 0.15);
    w_rel  := coalesce((v_weights->>'relevance')::double precision, 0.10);
    w_seller := coalesce((v_weights->>'seller_reliability')::double precision, 0.05);
  end if;

  if p_customer_lat is not null and p_customer_lng is not null then
    v_point := st_setsrid(st_makepoint(p_customer_lng, p_customer_lat), 4326)::geography;
  end if;

  return query
  with base as (
    select
      p.id,
      p.seller_id,
      p.name,
      p.slug,
      p.description,
      p.category_id,
      c.name as category_name,
      c.slug as category_slug,
      p.subcategory,
      p.price,
      p.quantity,
      p.primary_image,
      p.availability_status,
      p.is_trending,
      p.created_at,
      jp.shop_name,
      jp.slug as shop_slug,
      jp.profile_image as shop_profile_image,
      jp.locality as shop_locality,
      jp.city as shop_city,
      jp.pincode as shop_pincode,
      jp.delivery_enabled,
      jp.collection_enabled,
      jp.reliability_score,
      case
        when v_point is not null and jp.location is not null then
          round((st_distance(v_point, jp.location) / 1000.0)::numeric, 2)::double precision
        when p_customer_city is not null and lower(jp.city) = lower(p_customer_city) then 8.0
        else null
      end as dist_km,
      case
        when p_search is not null and length(trim(p_search)) > 0 then
          case
            when lower(p.name) like '%' || lower(trim(p_search)) || '%' then 1.0
            when lower(p.description) like '%' || lower(trim(p_search)) || '%' then 0.6
            else 0.3
          end
        else 0.8
      end as relevance_score
    from public.products p
    join public.jeweller_profiles jp on jp.id = p.seller_id
    join public.categories c on c.id = p.category_id
    where jp.verification_status = 'approved'
      and p.moderation_status = 'approved'
      and p.availability_status <> 'archived'
      and c.is_active = true
      and (p_category_slug is null or c.slug = p_category_slug)
      and (p_min_price is null or p.price >= p_min_price)
      and (p_max_price is null or p.price <= p_max_price)
      and (not p_only_available or (p.availability_status in ('available', 'low_stock') and p.quantity > 0))
      and (
        p_search is null
        or length(trim(p_search)) = 0
        or lower(p.name) like '%' || lower(trim(p_search)) || '%'
        or lower(p.description) like '%' || lower(trim(p_search)) || '%'
        or lower(c.name) like '%' || lower(trim(p_search)) || '%'
        or lower(jp.shop_name) like '%' || lower(trim(p_search)) || '%'
        or lower(jp.locality) like '%' || lower(trim(p_search)) || '%'
      )
  )
  select
    b.id,
    b.seller_id,
    b.name,
    b.slug,
    b.description,
    b.category_id,
    b.category_name,
    b.category_slug,
    b.subcategory,
    b.price,
    b.quantity,
    b.primary_image,
    b.availability_status,
    b.is_trending,
    b.created_at,
    b.shop_name,
    b.shop_slug,
    b.shop_profile_image,
    b.shop_locality,
    b.shop_city,
    b.shop_pincode,
    b.delivery_enabled,
    b.collection_enabled,
    b.reliability_score,
    b.dist_km as distance_km,
    -- Estimate minutes only as indicative local ETA band; actual fee comes from delivery partner quote API
    case
      when not b.delivery_enabled then null
      when b.dist_km is null then 180
      else least(240, greatest(30, round(30 + b.dist_km * 5)::integer))
    end as estimated_delivery_minutes,
    (
      (case when b.delivery_enabled then 0.25 else 0.0 end)
      + (case when b.availability_status in ('available', 'low_stock') and b.quantity > 0 then 0.25 else 0.0 end)
      + w_cost * (case when b.dist_km is null then 0.2 else greatest(0.0, 1.0 - least(b.dist_km, 30.0) / 30.0) end)
      + w_prox * (case when b.dist_km is null then 0.2 else greatest(0.0, 1.0 - least(b.dist_km, 30.0) / 30.0) end)
      + w_time * (case when not b.delivery_enabled then 0.0 when b.dist_km is null then 0.2 else greatest(0.0, 1.0 - least(b.dist_km, 30.0) / 30.0) end)
      + w_rel * b.relevance_score
      + w_seller * (b.reliability_score::double precision / 5.0)
    ) as rank_score
  from base b
  where (p_max_distance_km is null or b.dist_km is null or b.dist_km <= p_max_distance_km)
  order by rank_score desc, b.created_at desc
  limit p_limit offset p_offset;
end;
$$;

-- 3. PostGIS Nearby Shops (Public-safe, never hides distant shops)
create or replace function public.get_nearby_shops(
  p_customer_lat double precision default null,
  p_customer_lng double precision default null,
  p_customer_city text default null,
  p_limit integer default 24
)
returns table (
  id uuid,
  shop_name text,
  slug text,
  profile_image text,
  cover_image text,
  description text,
  locality text,
  city text,
  pincode text,
  business_type public.business_type,
  delivery_enabled boolean,
  collection_enabled boolean,
  reliability_score numeric,
  distance_km double precision,
  product_count bigint
)
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_point geography;
begin
  if p_customer_lat is not null and p_customer_lng is not null then
    v_point := st_setsrid(st_makepoint(p_customer_lng, p_customer_lat), 4326)::geography;
  end if;

  return query
  select
    jp.id,
    jp.shop_name,
    jp.slug,
    jp.profile_image,
    jp.cover_image,
    jp.description,
    jp.locality,
    jp.city,
    jp.pincode,
    jp.business_type,
    jp.delivery_enabled,
    jp.collection_enabled,
    jp.reliability_score,
    case
      when v_point is not null and jp.location is not null then
        round((st_distance(v_point, jp.location) / 1000.0)::numeric, 2)::double precision
      when p_customer_city is not null and lower(jp.city) = lower(p_customer_city) then 8.0
      else null
    end as distance_km,
    (
      select count(*) from public.products p
      where p.seller_id = jp.id
        and p.moderation_status = 'approved'
        and p.availability_status <> 'archived'
    ) as product_count
  from public.jeweller_profiles jp
  where jp.verification_status = 'approved'
  order by
    jp.delivery_enabled desc,
    distance_km asc nulls last,
    jp.reliability_score desc
  limit p_limit;
end;
$$;

-- 4. Three-Hour Return Request Submission (Respects Statutory Remedies)
create or replace function public.submit_return_request(
  p_order_item_id uuid,
  p_claim_category public.return_claim_category,
  p_reason text,
  p_condition_details text default '',
  p_evidence_images text[] default '{}'
)
returns public.return_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item public.order_items;
  v_order public.orders;
  v_shipment public.shipments;
  v_window_hours integer := 3;
  v_settings jsonb;
  v_deadline timestamptz;
  v_within_window boolean := false;
  v_result public.return_requests;
begin
  select * into v_item from public.order_items where id = p_order_item_id;
  if not found then
    raise exception 'Order item not found';
  end if;

  select * into v_order from public.orders where id = v_item.order_id;
  if v_order.customer_id <> auth.uid() then
    raise exception 'Forbidden: you do not own this order';
  end if;

  select * into v_shipment
  from public.shipments
  where order_id = v_item.order_id and seller_id = v_item.seller_id;

  if v_shipment.delivered_at is null then
    raise exception 'Return requests can only be submitted after delivery confirmation';
  end if;

  select value into v_settings
  from public.marketplace_settings
  where key = 'return_policy';

  if v_settings is not null and (v_settings->>'return_window_hours') is not null then
    v_window_hours := (v_settings->>'return_window_hours')::integer;
  end if;

  v_deadline := v_shipment.delivered_at + (v_window_hours * interval '1 hour');
  v_within_window := now() <= v_deadline;

  -- Only change_of_mind is strictly gated by the 3-hour window.
  -- Statutory remedies (defective, damaged, incorrect, misrepresented, late_delivery) are NEVER auto-rejected by the 3-hour limit.
  if p_claim_category = 'change_of_mind' and not v_within_window then
    raise exception 'The %-hour change-of-mind return window expired at %. For defective, damaged, incorrect, or misrepresented items, please select the appropriate statutory issue category.',
      v_window_hours, to_char(v_deadline at time zone 'Asia/Kolkata', 'DD Mon YYYY HH12:MI AM IST');
  end if;

  insert into public.return_requests (
    order_id, order_item_id, shipment_id, customer_id, seller_id,
    claim_category, reason, condition_details, evidence_images,
    within_return_window, return_deadline_at
  ) values (
    v_order.id, v_item.id, v_shipment.id, auth.uid(), v_item.seller_id,
    p_claim_category, p_reason, p_condition_details, p_evidence_images,
    v_within_window, v_deadline
  )
  returning * into v_result;

  return v_result;
end;
$$;
