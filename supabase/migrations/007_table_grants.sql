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

-- Service-role full backend access for Edge Functions (bypasses RLS)
grant usage on schema public to service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant all privileges on all routines in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant all on routines to service_role;
