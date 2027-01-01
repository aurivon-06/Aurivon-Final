-- AURIVON: Additive Migration 011 — Push Subscriptions, Notifications, Outbox & Preferences
-- Non-destructively archives legacy colliding notification* tables to `archive_legacy`
-- before creating clean AURIVON notification tables, indexes, triggers, and RLS policies.

begin;

-- 1. Archive legacy notification tables if present (zero rows deleted)
create schema if not exists archive_legacy;

alter table if exists public.notification_outbox set schema archive_legacy;
alter table if exists public.notification_preferences set schema archive_legacy;
alter table if exists public.notifications set schema archive_legacy;

-- 2. Push Subscriptions (FCM tokens per user device)
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  fcm_token text not null unique,
  device_label text,
  platform text not null default 'web' check (platform in ('web', 'android', 'ios', 'desktop')),
  is_active boolean not null default true,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_push_subscriptions_user_active
  on public.push_subscriptions (user_id, is_active);

drop trigger if exists trg_push_subscriptions_updated_at on public.push_subscriptions;
create trigger trg_push_subscriptions_updated_at
  before update on public.push_subscriptions
  for each row execute function public.set_updated_at();

-- 3. In-app Notification History
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  event_type text not null,
  title text not null,
  message text not null,
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user_created
  on public.notifications (user_id, created_at desc);

create index if not exists idx_notifications_user_unread
  on public.notifications (user_id, created_at desc)
  where read_at is null;

-- 4. Durable Notification Outbox (server-only)
create table if not exists public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  event_id text not null unique,
  event_type text not null,
  recipient_user_id uuid not null references public.profiles(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'processing', 'sent', 'failed', 'skipped')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  processed_at timestamptz,
  error_message text,
  created_at timestamptz not null default now()
);

create index if not exists idx_notification_outbox_pending
  on public.notification_outbox (status, next_attempt_at)
  where status in ('pending', 'failed');

-- 5. Notification Preferences (per user)
create table if not exists public.notification_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  push_enabled boolean not null default true,
  order_updates boolean not null default true,
  payment_updates boolean not null default true,
  promotional_updates boolean not null default false,
  platform_updates boolean not null default true,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_notification_preferences_updated_at on public.notification_preferences;
create trigger trg_notification_preferences_updated_at
  before update on public.notification_preferences
  for each row execute function public.set_updated_at();

-- 6. Row Level Security
alter table public.push_subscriptions enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_outbox enable row level security;
alter table public.notification_preferences enable row level security;

-- push_subscriptions: strictly user-owned
drop policy if exists "Users manage own push subscriptions" on public.push_subscriptions;
create policy "Users manage own push subscriptions"
  on public.push_subscriptions for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- notifications: users can view and mark read only their own notifications
drop policy if exists "Users view own notifications" on public.notifications;
create policy "Users view own notifications"
  on public.notifications for select
  using (user_id = auth.uid());

drop policy if exists "Users mark own notifications read" on public.notifications;
create policy "Users mark own notifications read"
  on public.notifications for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- notification_preferences: strictly user-owned
drop policy if exists "Users manage own notification preferences" on public.notification_preferences;
create policy "Users manage own notification preferences"
  on public.notification_preferences for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- notification_outbox: zero client policies (service_role only)

-- 7. Least-privilege table & column grants
revoke truncate on
  public.push_subscriptions,
  public.notifications,
  public.notification_outbox,
  public.notification_preferences
from anon, authenticated;

grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant select, insert, update on public.notification_preferences to authenticated;

grant all privileges on
  public.push_subscriptions,
  public.notifications,
  public.notification_outbox,
  public.notification_preferences
to service_role;

-- 8. Idempotent server-side notification enqueue helper (service_role only)
create or replace function public.enqueue_notification_event(
  p_event_id text,
  p_event_type text,
  p_recipient_user_id uuid,
  p_title text,
  p_message text,
  p_data jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_outbox_id uuid;
begin
  if p_event_id is null or p_event_id = '' or p_recipient_user_id is null then
    return null;
  end if;

  insert into public.notification_outbox (
    event_id,
    event_type,
    recipient_user_id,
    payload,
    status
  ) values (
    p_event_id,
    p_event_type,
    p_recipient_user_id,
    jsonb_build_object(
      'title', p_title,
      'message', p_message,
      'data', coalesce(p_data, '{}'::jsonb)
    ),
    'pending'
  )
  on conflict (event_id) do nothing
  returning id into v_outbox_id;

  -- Only insert in-app notification if this event_id has not been recorded before
  if v_outbox_id is not null then
    insert into public.notifications (
      user_id,
      event_type,
      title,
      message,
      data
    ) values (
      p_recipient_user_id,
      p_event_type,
      p_title,
      p_message,
      coalesce(p_data, '{}'::jsonb)
    );
  end if;

  return v_outbox_id;
end;
$$;

revoke execute on function public.enqueue_notification_event(
  text, text, uuid, text, text, jsonb
) from public, anon, authenticated;
grant execute on function public.enqueue_notification_event(
  text, text, uuid, text, text, jsonb
) to service_role;

-- 9. Durable DB triggers for low stock, return requests, and seller onboarding
create or replace function public.trg_notify_product_low_stock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_seller_user_id uuid;
begin
  if new.availability_status in ('low_stock', 'out_of_stock')
     and (tg_op = 'INSERT' or old.availability_status is distinct from new.availability_status) then
    select jp.user_id into v_seller_user_id
    from public.jeweller_profiles jp
    where jp.id = new.seller_id;

    if v_seller_user_id is not null then
      perform public.enqueue_notification_event(
        format('low_stock:%s:%s:%s', new.id, new.availability_status, new.quantity),
        'seller_low_stock',
        v_seller_user_id,
        case when new.quantity = 0 then 'Out of Stock Alert' else 'Low Stock Alert' end,
        format('%s has %s unit(s) remaining.', new.name, new.quantity),
        jsonb_build_object('productId', new.id, 'url', '/jeweller/inventory')
      );
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_products_notify_low_stock on public.products;
create trigger trg_products_notify_low_stock
  after insert or update of availability_status, quantity on public.products
  for each row execute function public.trg_notify_product_low_stock();

create or replace function public.trg_notify_return_request_created()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_seller_user_id uuid;
  v_admin record;
begin
  select jp.user_id into v_seller_user_id
  from public.jeweller_profiles jp
  where jp.id = new.seller_id;

  if v_seller_user_id is not null then
    perform public.enqueue_notification_event(
      format('seller_return:%s', new.id),
      'seller_return_request',
      v_seller_user_id,
      'Return Request Received',
      'A customer submitted a return/complaint request for an item from your shop.',
      jsonb_build_object('returnId', new.id, 'orderId', new.order_id, 'url', '/jeweller/dashboard')
    );
  end if;

  for v_admin in
    select id from public.profiles where role in ('ADMIN', 'SUPER_ADMIN') and account_status = 'active'
  loop
    perform public.enqueue_notification_event(
      format('admin_return:%s:%s', new.id, v_admin.id),
      'admin_return_request',
      v_admin.id,
      'New Return Request',
      'A customer return request is awaiting admin review.',
      jsonb_build_object('returnId', new.id, 'orderId', new.order_id, 'url', '/admin/orders')
    );
  end loop;

  return new;
end;
$$;

drop trigger if exists trg_return_requests_notify on public.return_requests;
create trigger trg_return_requests_notify
  after insert on public.return_requests
  for each row execute function public.trg_notify_return_request_created();

create or replace function public.trg_notify_seller_onboarding()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin record;
begin
  for v_admin in
    select id from public.profiles where role in ('ADMIN', 'SUPER_ADMIN') and account_status = 'active'
  loop
    perform public.enqueue_notification_event(
      format('admin_seller_onboarding:%s:%s', new.id, v_admin.id),
      'admin_seller_onboarding',
      v_admin.id,
      'New Jeweller Application',
      format('%s submitted a shop onboarding profile for verification.', new.shop_name),
      jsonb_build_object('sellerId', new.id, 'url', '/admin/jewellers')
    );
  end loop;
  return new;
end;
$$;

drop trigger if exists trg_jeweller_profiles_notify_onboarding on public.jeweller_profiles;
create trigger trg_jeweller_profiles_notify_onboarding
  after insert on public.jeweller_profiles
  for each row execute function public.trg_notify_seller_onboarding();

commit;
