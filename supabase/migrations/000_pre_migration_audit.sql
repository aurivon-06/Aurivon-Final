-- AURIVON Pre-Migration Read-Only Audit & Non-Destructive Legacy Archival Template
-- DO NOT RUN DESTRUCTIVE COMMANDS. Run Part A (SELECT queries) first in Supabase SQL Editor
-- to inspect existing production objects before applying 001..005.

-- =====================================================================
-- PART A: READ-ONLY INSPECTION QUERIES
-- =====================================================================

-- 1. Existing tables in public schema
select tablename
from pg_tables
where schemaname = 'public'
order by tablename;

-- 2. Existing custom enum types in public schema
select t.typname as enum_name
from pg_type t
join pg_namespace n on n.oid = t.typnamespace
where n.nspname = 'public' and t.typtype = 'e'
order by t.typname;

-- 3. Existing triggers on auth.users and public schema
select event_object_schema, event_object_table, trigger_name, action_statement
from information_schema.triggers
where event_object_schema in ('auth', 'public')
order by event_object_schema, event_object_table, trigger_name;

-- 4. Existing functions in public schema
select routine_name
from information_schema.routines
where routine_schema = 'public'
order by routine_name;

-- 5. Existing RLS policies
select schemaname, tablename, policyname, cmd
from pg_policies
where schemaname in ('public', 'storage')
order by schemaname, tablename, policyname;

-- 6. Existing storage buckets
select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets
order by id;

-- =====================================================================
-- PART B: NON-DESTRUCTIVE ARCHIVAL TEMPLATE (Run ONLY if collisions found)
-- Moves conflicting legacy gold-marketplace tables to an `archive_legacy` schema
-- without deleting any data, users, or UUIDs.
-- =====================================================================
-- create schema if not exists archive_legacy;
-- alter table if exists public.products set schema archive_legacy;
-- alter table if exists public.categories set schema archive_legacy;
-- alter table if exists public.orders set schema archive_legacy;
-- alter table if exists public.order_items set schema archive_legacy;
-- alter table if exists public.payments set schema archive_legacy;
-- alter table if exists public.carts set schema archive_legacy;
-- alter table if exists public.cart_items set schema archive_legacy;
-- alter table if exists public.customer_addresses set schema archive_legacy;
