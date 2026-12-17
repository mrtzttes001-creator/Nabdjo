-- Nabdjo MVP schema
-- Run this migration once in the Supabase SQL Editor or with the Supabase CLI.
-- All timestamps are stored as timestamptz (UTC internally) and displayed in Asia/Amman by the client.

create extension if not exists pgcrypto;

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  role text not null default 'restaurant_manager'
    check (role in ('platform_admin', 'restaurant_manager')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.restaurants (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default (
    'NBJ-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
  ),
  name text not null check (length(trim(name)) between 2 and 90),
  restaurant_type text not null default 'مطعم عام',
  status text not null default 'active' check (status in ('active', 'paused')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.restaurant_memberships (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'restaurant_admin' check (role in ('restaurant_admin')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (restaurant_id, user_id)
);

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 50),
  created_at timestamptz not null default now(),
  unique (restaurant_id, name),
  unique (restaurant_id, id)
);

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 90),
  phone text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (restaurant_id, id)
);

create unique index if not exists customers_unique_phone_per_restaurant
  on public.customers (restaurant_id, phone)
  where phone is not null and phone <> '';

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  category_id uuid,
  name text not null check (length(trim(name)) between 2 and 90),
  description text,
  price numeric(12,3) not null check (price > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (restaurant_id, id),
  constraint products_category_same_restaurant
    foreign key (restaurant_id, category_id)
    references public.categories (restaurant_id, id)
);

create unique index if not exists products_unique_name_per_restaurant
  on public.products (restaurant_id, lower(name));

create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  customer_id uuid,
  payment_method text not null default 'cash'
    check (payment_method in ('cash', 'card', 'other')),
  notes text,
  total_amount numeric(12,3) not null check (total_amount >= 0),
  created_at timestamptz not null default now(),
  unique (restaurant_id, id),
  constraint sales_customer_same_restaurant
    foreign key (restaurant_id, customer_id)
    references public.customers (restaurant_id, id)
);

create table if not exists public.sale_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null,
  sale_id uuid not null,
  product_id uuid not null,
  quantity numeric(12,3) not null check (quantity > 0),
  unit_price numeric(12,3) not null check (unit_price >= 0),
  line_total numeric(14,3) generated always as (quantity * unit_price) stored,
  created_at timestamptz not null default now(),
  constraint sale_items_sale_same_restaurant
    foreign key (restaurant_id, sale_id)
    references public.sales (restaurant_id, id) on delete cascade,
  constraint sale_items_product_same_restaurant
    foreign key (restaurant_id, product_id)
    references public.products (restaurant_id, id)
);

create index if not exists memberships_user_idx on public.restaurant_memberships (user_id, is_active);
create index if not exists categories_restaurant_idx on public.categories (restaurant_id);
create index if not exists customers_restaurant_created_idx on public.customers (restaurant_id, created_at desc);
create index if not exists products_restaurant_active_idx on public.products (restaurant_id, is_active);
create index if not exists sales_restaurant_created_idx on public.sales (restaurant_id, created_at desc);
create index if not exists sale_items_restaurant_sale_idx on public.sale_items (restaurant_id, sale_id);

-- Privileged helpers live in a non-exposed schema. They are not callable by anon users.
create or replace function private.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'platform_admin'
  );
$$;

create or replace function private.has_restaurant_access(p_restaurant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    private.is_platform_admin()
    or exists (
      select 1
      from public.restaurant_memberships rm
      join public.restaurants r on r.id = rm.restaurant_id
      where rm.restaurant_id = p_restaurant_id
        and rm.user_id = (select auth.uid())
        and rm.is_active = true
        and r.status = 'active'
    );
$$;

revoke all on function private.is_platform_admin() from public, anon;
revoke all on function private.has_restaurant_access(uuid) from public, anon;
grant execute on function private.is_platform_admin() to authenticated;
grant execute on function private.has_restaurant_access(uuid) to authenticated;

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(coalesce(new.email, ''), '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function private.handle_new_user() from public, anon, authenticated;
drop trigger if exists on_auth_user_created_nabdjo on auth.users;
create trigger on_auth_user_created_nabdjo
  after insert on auth.users
  for each row execute function private.handle_new_user();

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke all on function public.set_updated_at() from public, anon, authenticated;
drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
drop trigger if exists restaurants_set_updated_at on public.restaurants;
create trigger restaurants_set_updated_at before update on public.restaurants
  for each row execute function public.set_updated_at();
drop trigger if exists customers_set_updated_at on public.customers;
create trigger customers_set_updated_at before update on public.customers
  for each row execute function public.set_updated_at();
drop trigger if exists products_set_updated_at on public.products;
create trigger products_set_updated_at before update on public.products
  for each row execute function public.set_updated_at();

-- Atomic sale creation. Prices are taken from the restaurant's current product records,
-- and the server records the original timestamp with now(). The browser cannot supply created_at.
create or replace function public.create_sale(
  p_restaurant_id uuid,
  p_customer_id uuid,
  p_payment_method text,
  p_notes text,
  p_items jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_sale_id uuid;
  v_item jsonb;
  v_product_id uuid;
  v_quantity numeric(12,3);
  v_price numeric(12,3);
  v_total numeric(12,3) := 0;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;

  if not private.has_restaurant_access(p_restaurant_id) then
    raise exception 'You do not have access to this restaurant';
  end if;

  if p_payment_method not in ('cash', 'card', 'other') then
    raise exception 'Invalid payment method';
  end if;

  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) < 1
     or jsonb_array_length(p_items) > 100 then
    raise exception 'A sale must contain between 1 and 100 items';
  end if;

  if p_customer_id is not null and not exists (
    select 1 from public.customers c
    where c.id = p_customer_id and c.restaurant_id = p_restaurant_id
  ) then
    raise exception 'Customer does not belong to this restaurant';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) as entries(value)
  loop
    v_product_id := (v_item ->> 'product_id')::uuid;
    v_quantity := (v_item ->> 'quantity')::numeric;

    if v_quantity is null or v_quantity <= 0 or v_quantity > 10000 then
      raise exception 'Invalid item quantity';
    end if;

    select p.price into v_price
    from public.products p
    where p.id = v_product_id
      and p.restaurant_id = p_restaurant_id
      and p.is_active = true;

    if not found then
      raise exception 'Product is unavailable or does not belong to this restaurant';
    end if;

    v_total := v_total + (v_price * v_quantity);
  end loop;

  insert into public.sales (restaurant_id, customer_id, payment_method, notes, total_amount)
  values (p_restaurant_id, p_customer_id, p_payment_method, nullif(trim(coalesce(p_notes, '')), ''), v_total)
  returning id into v_sale_id;

  for v_item in select value from jsonb_array_elements(p_items) as entries(value)
  loop
    v_product_id := (v_item ->> 'product_id')::uuid;
    v_quantity := (v_item ->> 'quantity')::numeric;

    select p.price into v_price
    from public.products p
    where p.id = v_product_id
      and p.restaurant_id = p_restaurant_id
      and p.is_active = true;

    insert into public.sale_items (restaurant_id, sale_id, product_id, quantity, unit_price)
    values (p_restaurant_id, v_sale_id, v_product_id, v_quantity, v_price);
  end loop;

  return v_sale_id;
end;
$$;

revoke all on function public.create_sale(uuid, uuid, text, text, jsonb) from public, anon;
grant execute on function public.create_sale(uuid, uuid, text, text, jsonb) to authenticated;

-- Every exposed table has RLS enabled. No tenant_id is trusted from browser state alone.
alter table public.profiles enable row level security;
alter table public.restaurants enable row level security;
alter table public.restaurant_memberships enable row level security;
alter table public.categories enable row level security;
alter table public.customers enable row level security;
alter table public.products enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;

drop policy if exists profiles_read_self_or_platform on public.profiles;
create policy profiles_read_self_or_platform on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or private.is_platform_admin());

drop policy if exists profiles_update_own_name on public.profiles;
create policy profiles_update_own_name on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

drop policy if exists restaurants_read_authorized on public.restaurants;
create policy restaurants_read_authorized on public.restaurants
  for select to authenticated
  using (private.has_restaurant_access(id));

drop policy if exists restaurants_insert_platform on public.restaurants;
create policy restaurants_insert_platform on public.restaurants
  for insert to authenticated
  with check (private.is_platform_admin());

drop policy if exists restaurants_update_platform on public.restaurants;
create policy restaurants_update_platform on public.restaurants
  for update to authenticated
  using (private.is_platform_admin())
  with check (private.is_platform_admin());

drop policy if exists restaurants_delete_platform on public.restaurants;
create policy restaurants_delete_platform on public.restaurants
  for delete to authenticated
  using (private.is_platform_admin());

drop policy if exists memberships_read_self_or_platform on public.restaurant_memberships;
create policy memberships_read_self_or_platform on public.restaurant_memberships
  for select to authenticated
  using (user_id = (select auth.uid()) or private.is_platform_admin());

drop policy if exists categories_access_tenant on public.categories;
create policy categories_access_tenant on public.categories
  for all to authenticated
  using (private.has_restaurant_access(restaurant_id))
  with check (private.has_restaurant_access(restaurant_id));

drop policy if exists customers_access_tenant on public.customers;
create policy customers_access_tenant on public.customers
  for all to authenticated
  using (private.has_restaurant_access(restaurant_id))
  with check (private.has_restaurant_access(restaurant_id));

drop policy if exists products_access_tenant on public.products;
create policy products_access_tenant on public.products
  for all to authenticated
  using (private.has_restaurant_access(restaurant_id))
  with check (private.has_restaurant_access(restaurant_id));

drop policy if exists sales_read_tenant on public.sales;
create policy sales_read_tenant on public.sales
  for select to authenticated
  using (private.has_restaurant_access(restaurant_id));

drop policy if exists sales_insert_tenant on public.sales;
create policy sales_insert_tenant on public.sales
  for insert to authenticated
  with check (private.has_restaurant_access(restaurant_id));

drop policy if exists sale_items_read_tenant on public.sale_items;
create policy sale_items_read_tenant on public.sale_items
  for select to authenticated
  using (private.has_restaurant_access(restaurant_id));

drop policy if exists sale_items_insert_tenant on public.sale_items;
create policy sale_items_insert_tenant on public.sale_items
  for insert to authenticated
  with check (private.has_restaurant_access(restaurant_id));

-- Least-privilege grants: profiles cannot change their own role; memberships are read-only in the client.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (full_name) on public.profiles to authenticated;

revoke all on public.restaurants from anon, authenticated;
grant select, insert, update, delete on public.restaurants to authenticated;

revoke all on public.restaurant_memberships from anon, authenticated;
grant select on public.restaurant_memberships to authenticated;

revoke all on public.categories from anon, authenticated;
grant select, insert, update, delete on public.categories to authenticated;

revoke all on public.customers from anon, authenticated;
grant select, insert, update, delete on public.customers to authenticated;

revoke all on public.products from anon, authenticated;
grant select, insert, update, delete on public.products to authenticated;

revoke all on public.sales from anon, authenticated;
grant select, insert on public.sales to authenticated;

revoke all on public.sale_items from anon, authenticated;
grant select, insert on public.sale_items to authenticated;

-- Required for Supabase's Data API to expose the intended public tables.
grant usage on schema public to authenticated;
