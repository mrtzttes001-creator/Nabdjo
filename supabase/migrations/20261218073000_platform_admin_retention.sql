-- Nabdjo platform administration and no-delete retention guard.
-- The platform administrator can manage restaurant metadata and manager credentials
-- only through the authenticated manage-restaurant-admin Edge Function.
-- Business records remain tenant-isolated and cannot be deleted through the Data API.

-- Remove the platform-level hard-delete policy and deny DELETE at the privilege layer.
drop policy if exists restaurants_delete_platform on public.restaurants;

revoke delete on public.profiles from anon, authenticated;
revoke delete on public.restaurants from anon, authenticated;
revoke delete on public.restaurant_memberships from anon, authenticated;
revoke delete on public.categories from anon, authenticated;
revoke delete on public.customers from anon, authenticated;
revoke delete on public.products from anon, authenticated;
revoke delete on public.sales from anon, authenticated;
revoke delete on public.sale_items from anon, authenticated;

-- Replace broad FOR ALL tenant policies with explicit read/create/update policies.
-- This ensures managers cannot delete categories, customers, or products.
drop policy if exists categories_access_tenant on public.categories;
create policy categories_read_tenant on public.categories
  for select to authenticated
  using (private.has_restaurant_membership(restaurant_id));
create policy categories_insert_tenant on public.categories
  for insert to authenticated
  with check (private.has_restaurant_membership(restaurant_id));
create policy categories_update_tenant on public.categories
  for update to authenticated
  using (private.has_restaurant_membership(restaurant_id))
  with check (private.has_restaurant_membership(restaurant_id));

drop policy if exists customers_access_tenant on public.customers;
create policy customers_read_tenant on public.customers
  for select to authenticated
  using (private.has_restaurant_membership(restaurant_id));
create policy customers_insert_tenant on public.customers
  for insert to authenticated
  with check (private.has_restaurant_membership(restaurant_id));
create policy customers_update_tenant on public.customers
  for update to authenticated
  using (private.has_restaurant_membership(restaurant_id))
  with check (private.has_restaurant_membership(restaurant_id));

drop policy if exists products_access_tenant on public.products;
create policy products_read_tenant on public.products
  for select to authenticated
  using (private.has_restaurant_membership(restaurant_id));
create policy products_insert_tenant on public.products
  for insert to authenticated
  with check (private.has_restaurant_membership(restaurant_id));
create policy products_update_tenant on public.products
  for update to authenticated
  using (private.has_restaurant_membership(restaurant_id))
  with check (private.has_restaurant_membership(restaurant_id));

-- Deliberately do not create DELETE policies for any application table.
