-- AURIVON: Fix infinite recursion in products (and jeweller_profiles) UPDATE RLS policy
-- Replacing self-referencing subqueries in WITH CHECK with SECURITY DEFINER helpers.

create or replace function public.product_moderation_status(p_product_id uuid)
returns public.moderation_status
language sql
stable
security definer
set search_path = public
as $$
  select moderation_status from public.products where id = p_product_id;
$$;

drop policy if exists "Jewellers can update own products or admin moderates" on public.products;
create policy "Jewellers can update own products or admin moderates"
  on public.products for update
  using (seller_id = public.current_seller_id() or public.is_admin())
  with check (
    public.is_admin()
    or (
      seller_id = public.current_seller_id()
      and moderation_status = public.product_moderation_status(id)
    )
  );

create or replace function public.jeweller_verification_status(p_seller_id uuid)
returns public.verification_status
language sql
stable
security definer
set search_path = public
as $$
  select verification_status from public.jeweller_profiles where id = p_seller_id;
$$;

drop policy if exists "Jewellers can update own safe shop fields" on public.jeweller_profiles;
create policy "Jewellers can update own safe shop fields"
  on public.jeweller_profiles for update
  using (user_id = auth.uid() or public.is_admin())
  with check (
    public.is_admin()
    or (
      user_id = auth.uid()
      and verification_status = public.jeweller_verification_status(id)
    )
  );
