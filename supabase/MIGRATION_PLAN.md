# AURIVON Safe Database Migration Plan

> **Audit Status:** Pre-migration read-only audit **COMPLETED**.
> **Execution Status:** **NOT EXECUTED YET** — waiting for explicit approval to run in Supabase SQL Editor.

## Verified Audit Findings

1. **Authorised Admin Accounts (`auth.users`):**
   - Verified in audit (`verified=true, providers=google`):
     - `prasangborkute12@gmail.com` (`57b7b9da-f911-4e8e-97d1-c86c2caa158a`)
     - `aryagurav2006@gmail.com` (`4e70c4ea-ee57-4a47-9d77-b43e27b79591`)
     - `vedantgaykwad008@gmail.com` (`09723eb3-880b-4e0f-b558-de812068e0bf`)
     - `pathrabearya@gmail.com` (`d8ee868d-01fc-4a44-a167-9386934f1c44`)
   - Newly added (verify existence in `auth.users` via `000b_verify_admin_accounts_readonly.sql` before running `006`):
     - `harshlokhandeshorts@gmail.com`
2. **Excluded Account Verified in `auth.users`:**
   - `connectaurivon@gmail.com` (`8497041b-926a-4d0a-bf34-1a4267f1444a`) — explicitly excluded from `ADMIN` privileges.
3. **Existing `public.profiles` & Trigger:**
   - `public.profiles` exists (`id`, `email`, `display_name`, `phone`, `avatar_path`, `account_status`, `created_at`, `updated_at`) with `on_auth_user_created => handle_new_user()`.
   - Kept in `public` and extended additively (`role`, `full_name`, `avatar_url`) so all existing UUIDs stay intact.
4. **Storage Policies & Buckets:**
   - Existing buckets (`private-custom-references`, `private-kyc-documents`, `public-jewellery-media`) and 0 conflicting `storage.objects` policies.
5. **Colliding Legacy Tables in `public` (9 tables):**
   - `categories`, `products`, `product_images`, `inventory_movements`, `customer_addresses`, `orders`, `order_items`, `payments`, `shipments` — moved non-destructively to `archive_legacy` schema before creating the new artificial-jewellery tables.

## Ordered Execution Steps (Once You Approve)

1. [`000c_archive_colliding_legacy_tables.sql`](file:///c:/Users/prasa/OneDrive/Desktop/Aurivon/supabase/migrations/000c_archive_colliding_legacy_tables.sql) — Moves the 9 colliding legacy tables to `archive_legacy` (zero data deleted).
2. [`001_initial_schema.sql`](file:///c:/Users/prasa/OneDrive/Desktop/Aurivon/supabase/migrations/001_initial_schema.sql) — Extends `public.profiles` additively and creates new AURIVON tables, indexes, and triggers.
3. [`002_rls_and_security.sql`](file:///c:/Users/prasa/OneDrive/Desktop/Aurivon/supabase/migrations/002_rls_and_security.sql) — Enables strict RLS, private contact isolation, and storage buckets/policies.
4. [`003_geo_and_inventory.sql`](file:///c:/Users/prasa/OneDrive/Desktop/Aurivon/supabase/migrations/003_geo_and_inventory.sql) — Creates PostGIS nearby search RPCs, atomic stock update RPC, and 3-hour return policy RPC.
5. [`004_seed_categories.sql`](file:///c:/Users/prasa/OneDrive/Desktop/Aurivon/supabase/migrations/004_seed_categories.sql) — Seeds the 11 artificial/fashion jewellery categories and configurable marketplace settings.
6. [`005_backfill_existing_users.sql`](file:///c:/Users/prasa/OneDrive/Desktop/Aurivon/supabase/migrations/005_backfill_existing_users.sql) — Idempotently backfills `profiles.role`, `full_name`, and `avatar_url` for all existing `auth.users` preserving exact UUIDs.
7. [`006_assign_authorized_admins.sql`](file:///c:/Users/prasa/OneDrive/Desktop/Aurivon/supabase/migrations/006_assign_authorized_admins.sql) — Assigns `ADMIN` strictly to the 4 verified accounts, excludes `connectaurivon@gmail.com`, and logs all 4 assignments in `public.admin_audit_logs`.
