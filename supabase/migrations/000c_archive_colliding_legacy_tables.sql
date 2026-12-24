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
