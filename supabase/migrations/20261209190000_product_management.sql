alter table public.products
  add column if not exists description text not null default '',
  add column if not exists discount_price numeric,
  add column if not exists image_url text,
  add column if not exists stock_quantity numeric not null default 0,
  add column if not exists is_available boolean not null default true,
  add column if not exists is_featured boolean not null default false,
  add column if not exists updated_at timestamptz not null default now();

update public.products
set stock_quantity = coalesce(stock, 0)
where stock_quantity = 0 and stock is not null;

insert into public.products (
  name,
  description,
  category,
  price,
  stock,
  stock_quantity,
  is_available,
  is_featured
)
select catalog.name,
       catalog.description,
       catalog.category,
       catalog.price,
       0,
       0,
       true,
       false
from (
  values
    ('Kaju Katli', 'Rich and delicious cashew sweet', 'Premium Sweets', 900),
    ('Motichoor Laddu', 'Traditional motichoor laddu', 'Laddu', 480),
    ('Mysore Pak', 'Authentic ghee-rich Mysore Pak', 'Traditional Sweets', 550),
    ('Gulab Jamun', 'Soft and juicy gulab jamun', 'Traditional Sweets', 400),
    ('Badusha', 'Crispy and sweet traditional treat', 'Traditional Sweets', 400),
    ('Milk Peda', 'Fresh and creamy milk peda', 'Milk Sweets', 500)
) as catalog(name, description, category, price)
where not exists (
  select 1
  from public.products existing
  where lower(btrim(existing.name)) = lower(catalog.name)
);

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.products'::regclass
      and conname = 'products_discount_price_valid'
  ) then
    alter table public.products
      add constraint products_discount_price_valid
      check (
        discount_price is null
        or (discount_price >= 0 and discount_price <= price)
      );
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.products'::regclass
      and conname = 'products_stock_quantity_nonnegative'
  ) then
    alter table public.products
      add constraint products_stock_quantity_nonnegative
      check (stock_quantity >= 0);
  end if;
end;
$$;

create or replace function public.set_products_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_products_updated_at on public.products;
create trigger set_products_updated_at
before update on public.products
for each row
execute function public.set_products_updated_at();

alter table public.products enable row level security;

drop policy if exists "Admin can delete products" on public.products;
drop policy if exists "Admin can insert products" on public.products;
drop policy if exists "Admin can update products" on public.products;
drop policy if exists "Public can view products" on public.products;
drop policy if exists "Admins can manage products" on public.products;

create policy "Public can view products"
on public.products
for select
to anon, authenticated
using (true);

create policy "Admins can manage products"
on public.products
for insert
to authenticated
with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "Admins can update products"
on public.products
for update
to authenticated
using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "Admins can delete products"
on public.products
for delete
to authenticated
using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'product-images',
  'product-images',
  true,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp']::text[]
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Anyone can view product images" on storage.objects;
drop policy if exists "Admins can upload product images" on storage.objects;
drop policy if exists "Admins can update product images" on storage.objects;
drop policy if exists "Admins can delete product images" on storage.objects;

create policy "Anyone can view product images"
on storage.objects
for select
to public
using (bucket_id = 'product-images');

create policy "Admins can upload product images"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'product-images'
  and (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
);

create policy "Admins can update product images"
on storage.objects
for update
to authenticated
using (
  bucket_id = 'product-images'
  and (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
)
with check (
  bucket_id = 'product-images'
  and (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
);

create policy "Admins can delete product images"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'product-images'
  and (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
);
