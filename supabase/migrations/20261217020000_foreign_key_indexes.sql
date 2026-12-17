-- Add covering indexes for tenant-scoped foreign keys flagged by Supabase database linter.
create index if not exists products_category_restaurant_fk_idx
  on public.products (restaurant_id, category_id)
  where category_id is not null;

create index if not exists sale_items_product_restaurant_fk_idx
  on public.sale_items (restaurant_id, product_id);

create index if not exists sales_customer_restaurant_fk_idx
  on public.sales (restaurant_id, customer_id)
  where customer_id is not null;
