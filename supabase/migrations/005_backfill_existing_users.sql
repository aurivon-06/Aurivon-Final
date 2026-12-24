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
