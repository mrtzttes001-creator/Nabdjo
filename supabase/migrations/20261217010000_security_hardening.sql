-- Nabdjo security hardening: role boundaries and customer-data isolation.
-- Apply AFTER 20261217000000_initial_schema.sql.
-- Database policies enforce privacy; this is not browser-only hiding.

create or replace function private.has_restaurant_membership(p_restaurant_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.restaurant_memberships rm
    join public.restaurants r on r.id = rm.restaurant_id
    where rm.restaurant_id = p_restaurant_id
      and rm.user_id = (select auth.uid())
      and rm.is_active = true and r.status = 'active'
  );
$$;
revoke all on function private.has_restaurant_membership(uuid) from public, anon;
grant execute on function private.has_restaurant_membership(uuid) to authenticated;

create or replace function private.has_restaurant_access(p_restaurant_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_platform_admin() or private.has_restaurant_membership(p_restaurant_id);
$$;
revoke all on function private.has_restaurant_access(uuid) from public, anon;
grant execute on function private.has_restaurant_access(uuid) to authenticated;

-- The platform administrator may not enumerate user profiles or memberships.
drop policy if exists profiles_read_self_or_platform on public.profiles;
drop policy if exists profiles_read_self_only on public.profiles;
create policy profiles_read_self_only on public.profiles
  for select to authenticated using (id = (select auth.uid()));

drop policy if exists memberships_read_self_or_platform on public.restaurant_memberships;
drop policy if exists memberships_read_self_only on public.restaurant_memberships;
create policy memberships_read_self_only on public.restaurant_memberships
  for select to authenticated using (user_id = (select auth.uid()));

-- Only an active tenant member can read or mutate operating data.
drop policy if exists categories_access_tenant on public.categories;
create policy categories_access_tenant on public.categories
  for all to authenticated
  using (private.has_restaurant_membership(restaurant_id))
  with check (private.has_restaurant_membership(restaurant_id));

drop policy if exists customers_access_tenant on public.customers;
create policy customers_access_tenant on public.customers
  for all to authenticated
  using (private.has_restaurant_membership(restaurant_id))
  with check (private.has_restaurant_membership(restaurant_id));

drop policy if exists products_access_tenant on public.products;
create policy products_access_tenant on public.products
  for all to authenticated
  using (private.has_restaurant_membership(restaurant_id))
  with check (private.has_restaurant_membership(restaurant_id));

drop policy if exists sales_read_tenant on public.sales;
create policy sales_read_tenant on public.sales
  for select to authenticated
  using (private.has_restaurant_membership(restaurant_id));

-- Sale creation is only permitted through the server function below.
drop policy if exists sales_insert_tenant on public.sales;
drop policy if exists sale_items_read_tenant on public.sale_items;
create policy sale_items_read_tenant on public.sale_items
  for select to authenticated
  using (private.has_restaurant_membership(restaurant_id));
drop policy if exists sale_items_insert_tenant on public.sale_items;

-- The browser has read-only access to sales and sale items.
revoke insert, update, delete on public.sales from anon, authenticated;
revoke insert, update, delete on public.sale_items from anon, authenticated;
grant select on public.sales to authenticated;
grant select on public.sale_items to authenticated;

create or replace function public.create_sale(
  p_restaurant_id uuid, p_customer_id uuid, p_payment_method text, p_notes text, p_items jsonb
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_sale_id uuid;
  v_item jsonb;
  v_product_id uuid;
  v_quantity numeric(12,3);
  v_price numeric(12,3);
  v_total numeric(12,3) := 0;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  if not private.has_restaurant_membership(p_restaurant_id) then
    raise exception 'Active restaurant membership required';
  end if;
  if p_payment_method is null or p_payment_method not in ('cash', 'card', 'other') then
    raise exception 'Invalid payment method';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 100 then
    raise exception 'A sale must contain between 1 and 100 items';
  end if;
  if p_customer_id is not null and not exists (
    select 1 from public.customers c where c.id = p_customer_id and c.restaurant_id = p_restaurant_id
  ) then raise exception 'Customer does not belong to this restaurant'; end if;

  for v_item in select value from jsonb_array_elements(p_items) as entries(value)
  loop
    v_product_id := (v_item ->> 'product_id')::uuid;
    v_quantity := (v_item ->> 'quantity')::numeric;
    if v_quantity is null or v_quantity <= 0 or v_quantity > 10000 then
      raise exception 'Invalid item quantity';
    end if;
    select p.price into v_price from public.products p
    where p.id = v_product_id and p.restaurant_id = p_restaurant_id and p.is_active = true;
    if not found then raise exception 'Product unavailable or outside this restaurant'; end if;
    v_total := v_total + (v_price * v_quantity);
  end loop;

  insert into public.sales (restaurant_id, customer_id, payment_method, notes, total_amount)
  values (p_restaurant_id, p_customer_id, p_payment_method, nullif(trim(coalesce(p_notes, '')), ''), v_total)
  returning id into v_sale_id;

  for v_item in select value from jsonb_array_elements(p_items) as entries(value)
  loop
    v_product_id := (v_item ->> 'product_id')::uuid;
    v_quantity := (v_item ->> 'quantity')::numeric;
    select p.price into v_price from public.products p
    where p.id = v_product_id and p.restaurant_id = p_restaurant_id and p.is_active = true;
    insert into public.sale_items (restaurant_id, sale_id, product_id, quantity, unit_price)
    values (p_restaurant_id, v_sale_id, v_product_id, v_quantity, v_price);
  end loop;
  return v_sale_id;
end;
$$;
revoke all on function public.create_sale(uuid, uuid, text, text, jsonb) from public, anon;
grant execute on function public.create_sale(uuid, uuid, text, text, jsonb) to authenticated;
