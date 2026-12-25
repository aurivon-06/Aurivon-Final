-- AURIVON: Rental Jewellery Option
-- Allows jewellers to opt specific pieces into per-day rental (days * X_Factor * cost)

alter table public.products
  add column if not exists rental_enabled boolean not null default false;

alter table public.order_items
  add column if not exists purchase_mode text not null default 'buy',
  add column if not exists rental_days integer;

alter table public.order_items
  drop constraint if exists order_items_purchase_mode_check;
alter table public.order_items
  add constraint order_items_purchase_mode_check
  check (purchase_mode in ('buy', 'rent'));

alter table public.order_items
  drop constraint if exists order_items_rental_days_check;
alter table public.order_items
  add constraint order_items_rental_days_check
  check (
    (purchase_mode = 'buy' and rental_days is null)
    or (purchase_mode = 'rent' and rental_days >= 1 and rental_days <= 30)
  );
