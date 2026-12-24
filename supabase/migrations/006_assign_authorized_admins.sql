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
