-- AURIVON Phase 1: Collision-Safe Additive Database Schema
-- Clean multi-vendor artificial & fashion jewellery marketplace

create schema if not exists extensions;
create extension if not exists "pgcrypto";
create extension if not exists "postgis";
set search_path to public, extensions;

-- Roles & Enums (Idempotent guards prevent collisions on re-run or existing types)
do $$ begin
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'public' and t.typname = 'user_role') then
    create type public.user_role as enum ('CUSTOMER', 'JEWELLER', 'ADMIN', 'SUPER_ADMIN');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'public' and t.typname = 'business_type') then
    create type public.business_type as enum ('physical_shop', 'online_only', 'home_based');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'public' and t.typname = 'verification_status') then
    create type public.verification_status as enum ('pending', 'approved', 'rejected', 'more_info_required', 'suspended');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'public' and t.typname = 'availability_status') then
    create type public.availability_status as enum ('available', 'low_stock', 'out_of_stock', 'temporarily_unavailable', 'archived');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'public' and t.typname = 'moderation_status') then
    create type public.moderation_status as enum ('approved', 'pending', 'rejected', 'disabled');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'public' and t.typname = 'movement_type') then
    create type public.movement_type as enum ('restock', 'sale', 'manual_adjust', 'sold_offline', 'return_restock');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'public' and t.typname = 'fulfilment_type') then
    create type public.fulfilment_type as enum ('delivery', 'collection');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'public' and t.typname = 'order_status') then
    create type public.order_status as enum ('pending_payment', 'confirmed', 'processing', 'partially_shipped', 'delivered', 'cancelled', 'refunded');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'public' and t.typname = 'payment_status') then
    create type public.payment_status as enum ('pending', 'authorized', 'captured', 'failed', 'refunded');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'public' and t.typname = 'shipment_status') then
    create type public.shipment_status as enum ('pending', 'quoted', 'pickup_scheduled', 'in_transit', 'out_for_delivery', 'delivered', 'cancelled', 'failed');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'public' and t.typname = 'return_claim_category') then
    create type public.return_claim_category as enum ('change_of_mind', 'defective', 'damaged', 'incorrect', 'misrepresented', 'late_delivery');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'public' and t.typname = 'return_status') then
    create type public.return_status as enum ('requested', 'approved', 'rejected', 'pickup_scheduled', 'refunded');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'public' and t.typname = 'refund_status') then
    create type public.refund_status as enum ('none', 'pending', 'processed', 'failed');
  end if;
end $$;

-- Updated-at trigger helper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. Profiles (Additive columns if a legacy profiles table already exists)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role public.user_role not null default 'CUSTOMER',
  full_name text not null default '',
  phone text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles add column if not exists role public.user_role not null default 'CUSTOMER';
alter table public.profiles add column if not exists full_name text not null default '';
alter table public.profiles add column if not exists phone text;
alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles add column if not exists created_at timestamptz not null default now();
alter table public.profiles add column if not exists updated_at timestamptz not null default now();

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Prevent client-side role self-escalation even if permissive legacy RLS policies exist
create or replace function public.protect_profile_role()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('authenticated', 'anon') and old.role is distinct from new.role then
    raise exception 'Direct modification of profile role is forbidden.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_protect_role on public.profiles;
create trigger trg_profiles_protect_role
  before update on public.profiles
  for each row execute function public.protect_profile_role();

-- Auto-create profile on auth signup (Never assigns ADMIN or SUPER_ADMIN)
create or replace function public.handle_new_user_aurivon()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  requested_role text;
  safe_role public.user_role := 'CUSTOMER';
begin
  requested_role := coalesce(new.raw_user_meta_data->>'role', 'CUSTOMER');
  -- Strictly allow only CUSTOMER or JEWELLER self-registration; admins must be promoted server-side
  if requested_role = 'JEWELLER' then
    safe_role := 'JEWELLER';
  end if;

  insert into public.profiles (id, email, display_name, account_status, role, full_name, avatar_url)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(
      new.raw_user_meta_data->>'display_name',
      new.raw_user_meta_data->>'full_name',
      new.raw_user_meta_data->>'name',
      split_part(coalesce(new.email, ''), '@', 1),
      ''
    ),
    'active',
    safe_role,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', ''),
    new.raw_user_meta_data->>'avatar_url'
  )
  -- Existing handle_new_user() runs first on auth.users; enrich missing fields without overwriting ADMIN/SUPER_ADMIN
  on conflict (id) do update
    set full_name = case
          when coalesce(public.profiles.full_name, '') = '' then excluded.full_name
          else public.profiles.full_name
        end,
        avatar_url = coalesce(public.profiles.avatar_url, excluded.avatar_url),
        role = case
          when public.profiles.role = 'CUSTOMER' and excluded.role = 'JEWELLER' then 'JEWELLER'::public.user_role
          else public.profiles.role
        end;

  return new;
end;
$$;

-- Safe self-service upgrade ONLY from CUSTOMER -> JEWELLER; protects ADMIN & SUPER_ADMIN
create or replace function public.enable_jeweller_role()
returns public.user_role
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role public.user_role;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select role into v_role from public.profiles where id = auth.uid();
  if v_role is null then
    raise exception 'Profile not found';
  end if;

  if v_role in ('ADMIN', 'SUPER_ADMIN') then
    raise exception 'Forbidden: admin accounts cannot be modified through jeweller registration';
  end if;

  if v_role = 'CUSTOMER' then
    update public.profiles set role = 'JEWELLER' where id = auth.uid();
    return 'JEWELLER';
  end if;

  return v_role;
end;
$$;

-- Uniquely named trigger so existing auth.users triggers are not blindly overwritten
drop trigger if exists on_auth_user_created_aurivon on auth.users;
create trigger on_auth_user_created_aurivon
  after insert on auth.users
  for each row execute function public.handle_new_user_aurivon();

-- 2. Jeweller Profiles (Public-safe shop info ONLY - zero private contacts or home address)
create table if not exists public.jeweller_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  shop_name text not null,
  slug text not null unique,
  profile_image text not null,
  cover_image text,
  description text default '',
  locality text not null,
  city text not null,
  pincode text not null,
  latitude double precision,
  longitude double precision,
  location geography(Point, 4326),
  business_type public.business_type not null default 'physical_shop',
  verification_status public.verification_status not null default 'pending',
  verification_note text,
  delivery_enabled boolean not null default true,
  collection_enabled boolean not null default false,
  reliability_score numeric(3,2) not null default 4.50 check (reliability_score >= 0 and reliability_score <= 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_jeweller_profiles_location on public.jeweller_profiles using gist (location);
create index if not exists idx_jeweller_profiles_city_locality on public.jeweller_profiles (city, locality);
create index if not exists idx_jeweller_profiles_status on public.jeweller_profiles (verification_status);

create or replace function public.sync_jeweller_location()
returns trigger
language plpgsql
set search_path = public, extensions
as $$
begin
  if new.latitude is not null and new.longitude is not null then
    new.location := st_setsrid(st_makepoint(new.longitude, new.latitude), 4326)::geography;
  else
    new.location := null;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_jeweller_location on public.jeweller_profiles;
create trigger trg_jeweller_location
  before insert or update of latitude, longitude on public.jeweller_profiles
  for each row execute function public.sync_jeweller_location();

drop trigger if exists trg_jeweller_profiles_updated_at on public.jeweller_profiles;
create trigger trg_jeweller_profiles_updated_at
  before update on public.jeweller_profiles
  for each row execute function public.set_updated_at();

-- 2b. Private Seller Contacts (Strictly isolated from customer/public queries)
create table if not exists public.jeweller_private_contacts (
  seller_id uuid primary key references public.jeweller_profiles(id) on delete cascade,
  phone text not null,
  whatsapp text,
  email text,
  full_address text,
  document_url text,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_jeweller_private_contacts_updated_at on public.jeweller_private_contacts;
create trigger trg_jeweller_private_contacts_updated_at
  before update on public.jeweller_private_contacts
  for each row execute function public.set_updated_at();

-- 3. Categories
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  image_url text not null,
  description text default '',
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 4. Products (No gold carat, purity, gross/net weight, or bullion fields)
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.jeweller_profiles(id) on delete cascade,
  name text not null,
  slug text not null unique,
  description text not null default '',
  category_id uuid not null references public.categories(id),
  subcategory text,
  price numeric(10,2) not null check (price > 0),
  quantity integer not null default 0 check (quantity >= 0),
  low_stock_threshold integer not null default 3 check (low_stock_threshold >= 0),
  sku text,
  primary_image text not null,
  availability_status public.availability_status not null default 'available',
  moderation_status public.moderation_status not null default 'approved',
  moderation_reason text,
  is_trending boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_products_seller on public.products (seller_id);
create index if not exists idx_products_category on public.products (category_id);
create index if not exists idx_products_status on public.products (availability_status, moderation_status);
create index if not exists idx_products_created_at on public.products (created_at desc);

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

-- 5. Product Images
create table if not exists public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  image_url text not null,
  storage_path text not null,
  is_primary boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_product_images_product on public.product_images (product_id);

-- 6. Inventory Movements
create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  seller_id uuid not null references public.jeweller_profiles(id) on delete cascade,
  change_amount integer not null,
  previous_quantity integer not null check (previous_quantity >= 0),
  new_quantity integer not null check (new_quantity >= 0),
  movement_type public.movement_type not null,
  note text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create index if not exists idx_inventory_movements_seller on public.inventory_movements (seller_id, created_at desc);
create index if not exists idx_inventory_movements_product on public.inventory_movements (product_id, created_at desc);

-- 7. Customer Addresses
create table if not exists public.customer_addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  label text not null default 'Home',
  recipient_name text not null,
  phone text not null,
  line1 text not null,
  locality text not null,
  city text not null,
  pincode text not null,
  latitude double precision,
  longitude double precision,
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_customer_addresses_user on public.customer_addresses (user_id);

-- 8. Carts & Cart Items
create table if not exists public.carts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_carts_updated_at on public.carts;
create trigger trg_carts_updated_at
  before update on public.carts
  for each row execute function public.set_updated_at();

create table if not exists public.cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.carts(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  quantity integer not null check (quantity > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (cart_id, product_id)
);

-- 9. Orders & Order Items
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  customer_id uuid not null references public.profiles(id),
  shipping_address jsonb not null,
  customer_locality text not null,
  customer_city text not null,
  customer_pincode text not null,
  customer_latitude double precision,
  customer_longitude double precision,
  subtotal numeric(10,2) not null check (subtotal >= 0),
  delivery_total numeric(10,2) not null default 0 check (delivery_total >= 0),
  total_amount numeric(10,2) not null check (total_amount >= 0),
  order_status public.order_status not null default 'pending_payment',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_orders_customer on public.orders (customer_id, created_at desc);

drop trigger if exists trg_orders_updated_at on public.orders;
create trigger trg_orders_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  seller_id uuid not null references public.jeweller_profiles(id),
  product_id uuid not null references public.products(id),
  product_name text not null,
  product_image text not null,
  unit_price numeric(10,2) not null check (unit_price > 0),
  quantity integer not null check (quantity > 0),
  line_total numeric(10,2) not null check (line_total > 0),
  fulfilment_type public.fulfilment_type not null default 'delivery',
  created_at timestamptz not null default now()
);

create index if not exists idx_order_items_order on public.order_items (order_id);
create index if not exists idx_order_items_seller on public.order_items (seller_id, created_at desc);

-- 10. Payments (Razorpay)
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  razorpay_order_id text unique,
  razorpay_payment_id text unique,
  razorpay_signature text,
  amount numeric(10,2) not null check (amount > 0),
  currency text not null default 'INR',
  status public.payment_status not null default 'pending',
  failure_reason text,
  processed_webhook_events text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_payments_updated_at on public.payments;
create trigger trg_payments_updated_at
  before update on public.payments
  for each row execute function public.set_updated_at();

-- 11. Shipments (Modular per-seller fulfilment groups)
create table if not exists public.shipments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  seller_id uuid not null references public.jeweller_profiles(id),
  fulfilment_type public.fulfilment_type not null default 'delivery',
  provider_name text,
  provider_shipment_id text,
  tracking_id text,
  tracking_url text,
  delivery_fee numeric(10,2) not null default 0 check (delivery_fee >= 0),
  estimated_minutes integer,
  status public.shipment_status not null default 'pending',
  delivered_at timestamptz,
  raw_response jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (order_id, seller_id)
);

create index if not exists idx_shipments_order on public.shipments (order_id);
create index if not exists idx_shipments_seller on public.shipments (seller_id);

drop trigger if exists trg_shipments_updated_at on public.shipments;
create trigger trg_shipments_updated_at
  before update on public.shipments
  for each row execute function public.set_updated_at();

-- 12. Return Requests (3-hour change-of-mind policy + statutory remedies)
create table if not exists public.return_requests (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  order_item_id uuid not null references public.order_items(id) on delete cascade,
  shipment_id uuid references public.shipments(id),
  customer_id uuid not null references public.profiles(id),
  seller_id uuid not null references public.jeweller_profiles(id),
  claim_category public.return_claim_category not null,
  reason text not null,
  condition_details text not null default '',
  evidence_images text[] not null default '{}',
  within_return_window boolean not null default false,
  return_deadline_at timestamptz,
  status public.return_status not null default 'requested',
  admin_note text,
  refund_status public.refund_status not null default 'none',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_return_requests_order on public.return_requests (order_id);
create index if not exists idx_return_requests_customer on public.return_requests (customer_id);
create index if not exists idx_return_requests_seller on public.return_requests (seller_id);

drop trigger if exists trg_return_requests_updated_at on public.return_requests;
create trigger trg_return_requests_updated_at
  before update on public.return_requests
  for each row execute function public.set_updated_at();

-- 13. Admin Audit Logs
create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references public.profiles(id),
  actor_role public.user_role not null,
  action text not null,
  target_type text not null,
  target_id text not null,
  previous_state jsonb,
  new_state jsonb,
  reason text,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_audit_logs_created on public.admin_audit_logs (created_at desc);

-- 14. Marketplace Settings (Configurable weights & policies)
create table if not exists public.marketplace_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_marketplace_settings_updated_at on public.marketplace_settings;
create trigger trg_marketplace_settings_updated_at
  before update on public.marketplace_settings
  for each row execute function public.set_updated_at();
