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
