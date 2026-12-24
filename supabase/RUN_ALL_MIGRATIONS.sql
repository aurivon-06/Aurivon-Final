-- AURIVON Combined Safe Migration Script (000c through 007)
-- Paste and run ONCE in Supabase Dashboard -> SQL Editor.

-- >>> supabase/migrations/000c_archive_colliding_legacy_tables.sql
-- AURIVON Non-Destructive Legacy Table Archival
-- DO NOT EXECUTE until migration is explicitly approved.
-- Moves ONLY the 9 colliding legacy gold-marketplace tables to `archive_legacy`
-- (preserving all rows, OIDs, and foreign keys; zero data deleted).
-- NOTE: `public.profiles` is intentionally kept in `public` and extended additively.

create schema if not exists archive_legacy;

alter table if exists public.inventory_movements set schema archive_legacy;
alter table if exists public.product_images set schema archive_legacy;
alter table if exists public.products set schema archive_legacy;
alter table if exists public.categories set schema archive_legacy;
alter table if exists public.order_items set schema archive_legacy;
alter table if exists public.payments set schema archive_legacy;
alter table if exists public.shipments set schema archive_legacy;
alter table if exists public.orders set schema archive_legacy;
alter table if exists public.customer_addresses set schema archive_legacy;

-- >>> supabase/migrations/001_initial_schema.sql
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

-- >>> supabase/migrations/002_rls_and_security.sql
-- AURIVON Phase 1: Row Level Security & Storage Policies
-- Guarantees customer privacy (no seller contact/address leaks), seller isolation, and admin RBAC.
-- Re-runnable: drops only the specific AURIVON policies defined here before creating them.

-- Helper functions for RBAC
create or replace function public.current_user_role()
returns public.user_role
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select role in ('ADMIN', 'SUPER_ADMIN') from public.profiles where id = auth.uid()), false);
$$;

create or replace function public.current_seller_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.jeweller_profiles where user_id = auth.uid();
$$;

-- Enable RLS on all tables
alter table public.profiles enable row level security;
alter table public.jeweller_profiles enable row level security;
alter table public.jeweller_private_contacts enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_images enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.customer_addresses enable row level security;
alter table public.carts enable row level security;
alter table public.cart_items enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payments enable row level security;
alter table public.shipments enable row level security;
alter table public.return_requests enable row level security;
alter table public.admin_audit_logs enable row level security;
alter table public.marketplace_settings enable row level security;

-- 1. Profiles
drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile"
  on public.profiles for select
  using (id = auth.uid() or public.is_admin());

drop policy if exists "Users can update own safe profile fields" on public.profiles;
create policy "Users can update own safe profile fields"
  on public.profiles for update
  using (id = auth.uid())
  with check (id = auth.uid() and role = (select p.role from public.profiles p where p.id = auth.uid()));

-- 2. Jeweller Profiles (Public-safe shop metadata)
drop policy if exists "Public can view approved shops" on public.jeweller_profiles;
create policy "Public can view approved shops"
  on public.jeweller_profiles for select
  using (
    verification_status = 'approved'
    or user_id = auth.uid()
    or public.is_admin()
  );

drop policy if exists "Jewellers can insert own shop profile" on public.jeweller_profiles;
create policy "Jewellers can insert own shop profile"
  on public.jeweller_profiles for insert
  with check (
    user_id = auth.uid()
    and public.current_user_role() = 'JEWELLER'
    and verification_status = 'pending'
  );

drop policy if exists "Jewellers can update own safe shop fields" on public.jeweller_profiles;
create policy "Jewellers can update own safe shop fields"
  on public.jeweller_profiles for update
  using (user_id = auth.uid() or public.is_admin())
  with check (
    public.is_admin()
    or (
      user_id = auth.uid()
      and verification_status = (select j.verification_status from public.jeweller_profiles j where j.id = id)
    )
  );

-- 3. Jeweller Private Contacts (CRITICAL: Never readable by customers or public)
drop policy if exists "Only seller owner or admin can view private contacts" on public.jeweller_private_contacts;
create policy "Only seller owner or admin can view private contacts"
  on public.jeweller_private_contacts for select
  using (seller_id = public.current_seller_id() or public.is_admin());

drop policy if exists "Only seller owner can insert private contacts" on public.jeweller_private_contacts;
create policy "Only seller owner can insert private contacts"
  on public.jeweller_private_contacts for insert
  with check (seller_id = public.current_seller_id());

drop policy if exists "Only seller owner or admin can update private contacts" on public.jeweller_private_contacts;
create policy "Only seller owner or admin can update private contacts"
  on public.jeweller_private_contacts for update
  using (seller_id = public.current_seller_id() or public.is_admin())
  with check (seller_id = public.current_seller_id() or public.is_admin());

-- 4. Categories
drop policy if exists "Public can view active categories" on public.categories;
create policy "Public can view active categories"
  on public.categories for select
  using (is_active = true or public.is_admin());

drop policy if exists "Admins manage categories" on public.categories;
create policy "Admins manage categories"
  on public.categories for all
  using (public.is_admin())
  with check (public.is_admin());

-- 5. Products
drop policy if exists "Public can view approved non-archived products of approved shops" on public.products;
create policy "Public can view approved non-archived products of approved shops"
  on public.products for select
  using (
    (
      moderation_status = 'approved'
      and availability_status <> 'archived'
      and exists (
        select 1 from public.jeweller_profiles jp
        where jp.id = seller_id and jp.verification_status = 'approved'
      )
    )
    or seller_id = public.current_seller_id()
    or public.is_admin()
  );

drop policy if exists "Jewellers can insert own products" on public.products;
create policy "Jewellers can insert own products"
  on public.products for insert
  with check (seller_id = public.current_seller_id());

drop policy if exists "Jewellers can update own products or admin moderates" on public.products;
create policy "Jewellers can update own products or admin moderates"
  on public.products for update
  using (seller_id = public.current_seller_id() or public.is_admin())
  with check (
    public.is_admin()
    or (
      seller_id = public.current_seller_id()
      and moderation_status = (select p.moderation_status from public.products p where p.id = id)
    )
  );

drop policy if exists "Jewellers can delete own draft/archived products only if never ordered" on public.products;
create policy "Jewellers can delete own draft/archived products only if never ordered"
  on public.products for delete
  using (
    (seller_id = public.current_seller_id() or public.is_admin())
    and not exists (select 1 from public.order_items oi where oi.product_id = id)
  );

-- 6. Product Images
drop policy if exists "Public can view product images of visible products" on public.product_images;
create policy "Public can view product images of visible products"
  on public.product_images for select
  using (
    exists (
      select 1 from public.products p
      where p.id = product_id
        and (
          (p.moderation_status = 'approved' and p.availability_status <> 'archived')
          or p.seller_id = public.current_seller_id()
          or public.is_admin()
        )
    )
  );

drop policy if exists "Jewellers manage own product images" on public.product_images;
create policy "Jewellers manage own product images"
  on public.product_images for all
  using (
    exists (
      select 1 from public.products p
      where p.id = product_id and p.seller_id = public.current_seller_id()
    )
    or public.is_admin()
  )
  with check (
    exists (
      select 1 from public.products p
      where p.id = product_id and p.seller_id = public.current_seller_id()
    )
    or public.is_admin()
  );

-- 7. Inventory Movements
drop policy if exists "Jewellers view own inventory movements and admins view all" on public.inventory_movements;
create policy "Jewellers view own inventory movements and admins view all"
  on public.inventory_movements for select
  using (seller_id = public.current_seller_id() or public.is_admin());

-- 8. Customer Addresses
drop policy if exists "Customers manage own addresses" on public.customer_addresses;
create policy "Customers manage own addresses"
  on public.customer_addresses for all
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

-- 9. Carts & Cart Items
drop policy if exists "Customers manage own cart" on public.carts;
create policy "Customers manage own cart"
  on public.carts for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "Customers manage own cart items" on public.cart_items;
create policy "Customers manage own cart items"
  on public.cart_items for all
  using (exists (select 1 from public.carts c where c.id = cart_id and c.user_id = auth.uid()))
  with check (exists (select 1 from public.carts c where c.id = cart_id and c.user_id = auth.uid()));

-- 10. Orders & Order Items
drop policy if exists "Customers view own orders; sellers view orders containing their items; admins view all" on public.orders;
create policy "Customers view own orders; sellers view orders containing their items; admins view all"
  on public.orders for select
  using (
    customer_id = auth.uid()
    or public.is_admin()
    or exists (
      select 1 from public.order_items oi
      where oi.order_id = id and oi.seller_id = public.current_seller_id()
    )
  );

drop policy if exists "Customers view own order items; sellers view own items; admins view all" on public.order_items;
create policy "Customers view own order items; sellers view own items; admins view all"
  on public.order_items for select
  using (
    seller_id = public.current_seller_id()
    or public.is_admin()
    or exists (select 1 from public.orders o where o.id = order_id and o.customer_id = auth.uid())
  );

-- 11. Payments
drop policy if exists "Customer or admin can view payments" on public.payments;
create policy "Customer or admin can view payments"
  on public.payments for select
  using (
    public.is_admin()
    or exists (select 1 from public.orders o where o.id = order_id and o.customer_id = auth.uid())
  );

-- 12. Shipments
drop policy if exists "Customer, seller, or admin can view shipments" on public.shipments;
create policy "Customer, seller, or admin can view shipments"
  on public.shipments for select
  using (
    seller_id = public.current_seller_id()
    or public.is_admin()
    or exists (select 1 from public.orders o where o.id = order_id and o.customer_id = auth.uid())
  );

-- 13. Return Requests
drop policy if exists "Customer, seller, or admin can view return requests" on public.return_requests;
create policy "Customer, seller, or admin can view return requests"
  on public.return_requests for select
  using (
    customer_id = auth.uid()
    or seller_id = public.current_seller_id()
    or public.is_admin()
  );

-- 14. Admin Audit Logs
drop policy if exists "Only admins can read audit logs" on public.admin_audit_logs;
create policy "Only admins can read audit logs"
  on public.admin_audit_logs for select
  using (public.is_admin());

-- 15. Marketplace Settings
drop policy if exists "Public can read non-sensitive settings" on public.marketplace_settings;
create policy "Public can read non-sensitive settings"
  on public.marketplace_settings for select
  using (true);

drop policy if exists "Only admins update marketplace settings" on public.marketplace_settings;
create policy "Only admins update marketplace settings"
  on public.marketplace_settings for all
  using (public.is_admin())
  with check (public.is_admin());

-- 16. Storage Buckets & Policies
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('product-images', 'product-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('shop-media', 'shop-media', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('return-evidence', 'return-evidence', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('seller-documents', 'seller-documents', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

drop policy if exists "Public read product and shop images" on storage.objects;
create policy "Public read product and shop images"
  on storage.objects for select
  using (bucket_id in ('product-images', 'shop-media'));

drop policy if exists "Jewellers upload own product and shop images" on storage.objects;
create policy "Jewellers upload own product and shop images"
  on storage.objects for insert
  with check (
    bucket_id in ('product-images', 'shop-media', 'seller-documents')
    and auth.role() = 'authenticated'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Jewellers update/delete own uploaded images" on storage.objects;
create policy "Jewellers update/delete own uploaded images"
  on storage.objects for update
  using (
    bucket_id in ('product-images', 'shop-media', 'seller-documents')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Jewellers delete own uploaded images" on storage.objects;
create policy "Jewellers delete own uploaded images"
  on storage.objects for delete
  using (
    bucket_id in ('product-images', 'shop-media', 'seller-documents')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users upload own return evidence" on storage.objects;
create policy "Users upload own return evidence"
  on storage.objects for insert
  with check (
    bucket_id = 'return-evidence'
    and auth.role() = 'authenticated'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Owners and admins view private buckets" on storage.objects;
create policy "Owners and admins view private buckets"
  on storage.objects for select
  using (
    bucket_id in ('return-evidence', 'seller-documents')
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

-- >>> supabase/migrations/003_geo_and_inventory.sql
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

-- >>> supabase/migrations/004_seed_categories.sql
-- AURIVON Seed Data: 11 Core Categories & Configurable Settings

insert into public.categories (name, slug, image_url, description, sort_order) values
  ('Earrings', 'earrings', 'https://images.unsplash.com/photo-1535632066927-ab7c9ab60908?auto=format&fit=crop&w=800&q=80', 'Jhumkas, chandbalis, studs, drops and fashion earrings.', 1),
  ('Necklaces', 'necklaces', 'https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?auto=format&fit=crop&w=800&q=80', 'Layered sets, chokers, pendant chains and statement necklaces.', 2),
  ('Bangles', 'bangles', 'https://images.unsplash.com/photo-1611591437281-460bfbe1220a?auto=format&fit=crop&w=800&q=80', 'Traditional kadas, glass-finish sets, American diamond and gold-plated bangles.', 3),
  ('Bracelets', 'bracelets', 'https://images.unsplash.com/photo-1573408301185-9146fe634ad0?auto=format&fit=crop&w=800&q=80', 'Cuffs, charm bracelets and sleek everyday wristwear.', 4),
  ('Rings', 'rings', 'https://images.unsplash.com/photo-1605100804763-247f67b3557e?auto=format&fit=crop&w=800&q=80', 'Adjustable cocktail rings, minimalist bands and stone rings.', 5),
  ('Anklets', 'anklets', 'https://images.unsplash.com/photo-1630019852942-f89202989a59?auto=format&fit=crop&w=800&q=80', 'Payals, ghungroo anklets and modern chain anklets.', 6),
  ('Mangalsutras', 'mangalsutras', 'https://images.unsplash.com/photo-1602173574767-37ac01994b2a?auto=format&fit=crop&w=800&q=80', 'Short modern mangalsutras and traditional imitation designs.', 7),
  ('Oxidised Jewellery', 'oxidised-jewellery', 'https://images.unsplash.com/photo-1617038220319-276d3cfab638?auto=format&fit=crop&w=800&q=80', 'Silver-look tribal chokers, afghani jhumkas and boho pieces.', 8),
  ('Bridal Jewellery', 'bridal-jewellery', 'https://images.unsplash.com/photo-1610694955371-d4a3e0ce4b52?auto=format&fit=crop&w=800&q=80', 'Kundan, polki-finish, matha patti and complete bridal imitation sets.', 9),
  ('Festive Jewellery', 'festive-jewellery', 'https://images.unsplash.com/photo-1515562141207-7a88fb7ce338?auto=format&fit=crop&w=800&q=80', 'Vibrant temple-inspired and celebration jewellery sets.', 10),
  ('Other Fashion Jewellery', 'other-fashion-jewellery', 'https://images.unsplash.com/photo-1588444837495-c6cfeb53f32d?auto=format&fit=crop&w=800&q=80', 'Hair accessories, maang tikkas, brooches and nose pins.', 11)
on conflict (slug) do nothing;

insert into public.marketplace_settings (key, value) values
  (
    'recommendation_weights',
    '{"delivery_cost": 0.40, "proximity": 0.30, "delivery_time": 0.15, "relevance": 0.10, "seller_reliability": 0.05}'::jsonb
  ),
  (
    'return_policy',
    '{"return_window_hours": 3, "statutory_remedies_protected": true}'::jsonb
  ),
  (
    'moderation',
    '{"require_product_approval": false}'::jsonb
  )
on conflict (key) do nothing;

-- >>> supabase/migrations/005_backfill_existing_users.sql
-- AURIVON Phase 1: Idempotent Existing-User Backfill
-- Preserves all existing auth.users UUIDs and existing public.profiles rows without duplicates.
-- Never promotes users to ADMIN or SUPER_ADMIN based on email or frontend input.

insert into public.profiles (id, email, display_name, account_status, role, full_name, avatar_url)
select
  u.id,
  coalesce(u.email, ''),
  coalesce(
    u.raw_user_meta_data->>'display_name',
    u.raw_user_meta_data->>'full_name',
    u.raw_user_meta_data->>'name',
    split_part(coalesce(u.email, ''), '@', 1),
    ''
  ),
  'active',
  case
    -- Only honor server-controlled app_metadata role if already explicitly set by an admin
    when (u.raw_app_meta_data->>'role') = 'SUPER_ADMIN' then 'SUPER_ADMIN'::public.user_role
    when (u.raw_app_meta_data->>'role') = 'ADMIN' then 'ADMIN'::public.user_role
    when (u.raw_app_meta_data->>'role') = 'JEWELLER' then 'JEWELLER'::public.user_role
    else 'CUSTOMER'::public.user_role
  end as role,
  coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', ''),
  u.raw_user_meta_data->>'avatar_url'
from auth.users u
on conflict (id) do update
  -- Preserve any existing role and account_status; backfill full_name/avatar_url from legacy columns if blank
  set full_name = case
        when coalesce(public.profiles.full_name, '') = '' then coalesce(nullif(public.profiles.display_name, ''), excluded.full_name)
        else public.profiles.full_name
      end,
      avatar_url = coalesce(public.profiles.avatar_url, nullif(public.profiles.avatar_path, ''), excluded.avatar_url);

-- >>> supabase/migrations/006_assign_authorized_admins.sql
-- AURIVON Controlled Admin Role Assignment Migration
-- DO NOT EXECUTE until 000_pre_migration_audit.sql and 000b_verify_admin_accounts_readonly.sql
-- are reviewed and database migration is explicitly approved.
--
-- Security guarantees:
-- 1. Preserves existing auth.users UUIDs (no duplicate accounts created).
-- 2. Verifies each email exists in auth.users as a confirmed, authenticated account.
-- 3. Never grants ADMIN based on frontend input or OAuth signup triggers.
-- 4. Explicitly excludes connectaurivon@gmail.com from ADMIN assignment.
-- 5. Records every role assignment in public.admin_audit_logs.

do $$
declare
  v_authorized_emails constant text[] := array[
    'prasangborkute12@gmail.com',
    'aryagurav2006@gmail.com',
    'vedantgaykwad008@gmail.com',
    'pathrabearya@gmail.com',
    'harshlokhandeshorts@gmail.com'
  ];
  v_excluded_email constant text := 'connectaurivon@gmail.com';
  v_email text;
  v_user_id uuid;
  v_confirmed timestamptz;
  v_has_identity boolean;
  v_prev_role public.user_role;
  v_actor_id uuid;
  v_actor_role public.user_role;
begin
  -- Safety assertion: excluded email must never appear in authorised list
  if v_excluded_email = any(v_authorized_emails) then
    raise exception 'Configuration error: % is explicitly excluded from ADMIN access', v_excluded_email;
  end if;

  -- Verify every authorised email belongs to an existing authenticated account before modifying anything
  foreach v_email in array v_authorized_emails loop
    select u.id, u.email_confirmed_at
    into v_user_id, v_confirmed
    from auth.users u
    where lower(u.email) = lower(v_email);

    if v_user_id is null then
      raise exception 'Aborted: authorised admin email % does not exist in auth.users', v_email;
    end if;

    select exists (
      select 1 from auth.identities i where i.user_id = v_user_id
    ) into v_has_identity;

    if v_confirmed is null and not v_has_identity then
      raise exception 'Aborted: account % (%) has no verified email or authenticated identity', v_email, v_user_id;
    end if;
  end loop;

  -- Determine audit log actor (prefer existing SUPER_ADMIN, otherwise fall back to first verified admin profile)
  select id, role into v_actor_id, v_actor_role
  from public.profiles
  where role in ('SUPER_ADMIN', 'ADMIN')
  order by case when role = 'SUPER_ADMIN' then 0 else 1 end, created_at asc
  limit 1;

  -- Assign ADMIN role idempotently and record audit trail
  foreach v_email in array v_authorized_emails loop
    select u.id into v_user_id
    from auth.users u
    where lower(u.email) = lower(v_email);

    select role into v_prev_role
    from public.profiles
    where id = v_user_id
    for update;

    if v_prev_role is null then
      raise exception 'Aborted: missing public.profiles row for % (%). Run 005_backfill_existing_users.sql first.', v_email, v_user_id;
    end if;

    -- Preserve SUPER_ADMIN if already assigned; otherwise promote to ADMIN
    if v_prev_role not in ('ADMIN', 'SUPER_ADMIN') then
      update public.profiles
      set role = 'ADMIN'
      where id = v_user_id;

      insert into public.admin_audit_logs (
        actor_id,
        actor_role,
        action,
        target_type,
        target_id,
        previous_state,
        new_state,
        reason
      ) values (
        coalesce(v_actor_id, v_user_id),
        coalesce(v_actor_role, 'ADMIN'::public.user_role),
        'MIGRATION_ASSIGN_ADMIN',
        'profile',
        v_user_id::text,
        jsonb_build_object('email', v_email, 'role', v_prev_role::text),
        jsonb_build_object('email', v_email, 'role', 'ADMIN'),
        'Controlled database migration: authorised ADMIN account assignment (preserving existing auth.users UUID)'
      );
    end if;
  end loop;
end $$;

-- >>> supabase/migrations/007_table_grants.sql
-- AURIVON Least-Privilege Table Grants (Required when default schema grants are restricted)
-- Backed by strict RLS policies in 002_rls_and_security.sql and triggers in 001_initial_schema.sql.

-- Revoke dangerous default TRUNCATE from client roles
revoke truncate on
  public.profiles,
  public.jeweller_profiles,
  public.jeweller_private_contacts,
  public.categories,
  public.products,
  public.product_images,
  public.inventory_movements,
  public.customer_addresses,
  public.carts,
  public.cart_items,
  public.orders,
  public.order_items,
  public.payments,
  public.shipments,
  public.return_requests,
  public.admin_audit_logs,
  public.marketplace_settings
from anon, authenticated;

-- Public catalog read-only access (RLS filters to active/approved records only)
grant select on
  public.categories,
  public.products,
  public.product_images,
  public.jeweller_profiles,
  public.marketplace_settings
to anon, authenticated;

-- Authenticated user access (strictly row-scoped by RLS)
-- Column-level UPDATE grant ensures authenticated clients can never target `role` or `account_status`
grant select on public.profiles to authenticated;
grant update (full_name, phone, avatar_url) on public.profiles to authenticated;

grant insert, update on public.jeweller_profiles to authenticated;
grant select, insert, update on public.jeweller_private_contacts to authenticated;

grant insert, update, delete on public.categories to authenticated;
grant insert, update, delete on public.products to authenticated;
grant insert, update, delete on public.product_images to authenticated;

grant select on public.inventory_movements to authenticated;
grant select, insert, update, delete on public.customer_addresses to authenticated;
grant select, insert, update, delete on public.carts to authenticated;
grant select, insert, update, delete on public.cart_items to authenticated;

grant select on
  public.orders,
  public.order_items,
  public.payments,
  public.shipments,
  public.return_requests,
  public.admin_audit_logs
to authenticated;

grant insert, update on public.marketplace_settings to authenticated;

-- Explicit RPC execute grants
grant execute on function public.get_nearby_products(
  double precision, double precision, text, text, text, numeric, numeric, boolean, double precision, integer, integer
) to anon, authenticated;

grant execute on function public.get_nearby_shops(
  double precision, double precision, text, integer
) to anon, authenticated;

grant execute on function public.enable_jeweller_role() to authenticated;
grant execute on function public.adjust_product_stock(uuid, integer, public.movement_type, text) to authenticated;
grant execute on function public.submit_return_request(uuid, public.return_claim_category, text, text, text[]) to authenticated;
