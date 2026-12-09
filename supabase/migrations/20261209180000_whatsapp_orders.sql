create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  customer_name text not null
    check (char_length(btrim(customer_name)) between 2 and 120),
  customer_phone text not null
    check (customer_phone ~ '^[0-9]{7,15}$'),
  delivery_address text not null
    check (char_length(btrim(delivery_address)) between 10 and 1000),
  special_instructions text
    check (
      special_instructions is null
      or char_length(special_instructions) <= 500
    ),
  items jsonb not null
    check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) > 0),
  total_amount numeric(12, 2) not null
    check (total_amount > 0),
  status text not null default 'Pending'
    check (
      status in (
        'Pending',
        'Confirmed',
        'Processing',
        'Shipped',
        'Delivered',
        'Cancelled'
      )
    ),
  created_at timestamptz not null default now()
);

alter table public.orders enable row level security;

revoke all on table public.orders from anon, authenticated;
grant insert on table public.orders to anon, authenticated;
grant select, update on table public.orders to authenticated;

drop policy if exists "Customers can create pending orders" on public.orders;
create policy "Customers can create pending orders"
  on public.orders
  for insert
  to anon, authenticated
  with check (
    status = 'Pending'
    and char_length(btrim(customer_name)) between 2 and 120
    and customer_phone ~ '^[0-9]{7,15}$'
    and char_length(btrim(delivery_address)) between 10 and 1000
    and (
      special_instructions is null
      or char_length(special_instructions) <= 500
    )
    and jsonb_typeof(items) = 'array'
    and jsonb_array_length(items) > 0
    and total_amount > 0
  );

drop policy if exists "Admins can view orders" on public.orders;
create policy "Admins can view orders"
  on public.orders
  for select
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists "Admins can update orders" on public.orders;
create policy "Admins can update orders"
  on public.orders
  for update
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
