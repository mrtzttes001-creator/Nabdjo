-- Narrow aggregate RPCs for the Nabdjo platform and restaurant dashboards.
-- These functions intentionally return aggregate activity only; customer names and contact details are never returned.

create or replace function public.get_platform_dashboard_metrics()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_today date := (pg_catalog.now() at time zone 'Asia/Amman')::date;
  v_result jsonb;
begin
  if not private.is_platform_admin() then
    raise exception 'Platform administrator access required' using errcode = '42501';
  end if;

  select pg_catalog.jsonb_build_object(
    'total_restaurants', (select count(*)::integer from public.restaurants),
    'active_restaurants', (select count(*)::integer from public.restaurants where status = 'active'),
    'paused_restaurants', (select count(*)::integer from public.restaurants where status <> 'active'),
    'today_sales', (
      select count(*)::integer
      from public.sales s
      where (s.created_at at time zone 'Asia/Amman')::date = v_today
    ),
    'today_customers', (
      select count(distinct coalesce(s.customer_id::text, 'guest:' || s.id::text))::integer
      from public.sales s
      where (s.created_at at time zone 'Asia/Amman')::date = v_today
    ),
    'today_revenue', (
      select coalesce(sum(s.total_amount), 0)::numeric(14,3)
      from public.sales s
      where (s.created_at at time zone 'Asia/Amman')::date = v_today
    ),
    'total_sales', (select count(*)::integer from public.sales),
    'total_revenue', (select coalesce(sum(s.total_amount), 0)::numeric(14,3) from public.sales s),
    'total_products', (select count(*)::integer from public.products where is_active = true),
    'sales_last_7_days', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'day', pg_catalog.to_char(days.day, 'YYYY-MM-DD'),
          'sales', coalesce(daily.sales_count, 0),
          'revenue', coalesce(daily.revenue, 0)
        ) order by days.day
      )
      from pg_catalog.generate_series(v_today - 6, v_today, interval '1 day') as days(day)
      left join (
        select
          (s.created_at at time zone 'Asia/Amman')::date as sale_day,
          count(*)::integer as sales_count,
          coalesce(sum(s.total_amount), 0)::numeric(14,3) as revenue
        from public.sales s
        where (s.created_at at time zone 'Asia/Amman')::date between v_today - 6 and v_today
        group by (s.created_at at time zone 'Asia/Amman')::date
      ) daily on daily.sale_day = days.day::date
    ), '[]'::jsonb),
    'recent_activity', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'sale_id', right(activity.id::text, 6),
          'restaurant_name', r.name,
          'total_amount', activity.total_amount,
          'payment_method', activity.payment_method,
          'created_at', activity.created_at
        ) order by activity.created_at desc
      )
      from (
        select s.id, s.restaurant_id, s.total_amount, s.payment_method, s.created_at
        from public.sales s
        order by s.created_at desc
        limit 8
      ) activity
      join public.restaurants r on r.id = activity.restaurant_id
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$function$;

create or replace function public.get_restaurant_dashboard_metrics(p_restaurant_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_today date := (pg_catalog.now() at time zone 'Asia/Amman')::date;
  v_result jsonb;
begin
  if p_restaurant_id is null or not private.has_restaurant_membership(p_restaurant_id) then
    raise exception 'Active restaurant membership required' using errcode = '42501';
  end if;

  select pg_catalog.jsonb_build_object(
    'today_sales', (
      select count(*)::integer
      from public.sales s
      where s.restaurant_id = p_restaurant_id
        and (s.created_at at time zone 'Asia/Amman')::date = v_today
    ),
    'today_customers', (
      select count(distinct coalesce(s.customer_id::text, 'guest:' || s.id::text))::integer
      from public.sales s
      where s.restaurant_id = p_restaurant_id
        and (s.created_at at time zone 'Asia/Amman')::date = v_today
    ),
    'today_revenue', (
      select coalesce(sum(s.total_amount), 0)::numeric(14,3)
      from public.sales s
      where s.restaurant_id = p_restaurant_id
        and (s.created_at at time zone 'Asia/Amman')::date = v_today
    ),
    'total_sales', (
      select count(*)::integer from public.sales s where s.restaurant_id = p_restaurant_id
    ),
    'total_revenue', (
      select coalesce(sum(s.total_amount), 0)::numeric(14,3)
      from public.sales s where s.restaurant_id = p_restaurant_id
    ),
    'average_ticket', (
      select coalesce(avg(s.total_amount), 0)::numeric(14,3)
      from public.sales s where s.restaurant_id = p_restaurant_id
    ),
    'sold_units', (
      select coalesce(sum(si.quantity), 0)::numeric(14,3)
      from public.sale_items si
      where si.restaurant_id = p_restaurant_id
    ),
    'active_products', (
      select count(*)::integer from public.products p
      where p.restaurant_id = p_restaurant_id and p.is_active = true
    ),
    'sales_last_7_days', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'day', pg_catalog.to_char(days.day, 'YYYY-MM-DD'),
          'sales', coalesce(daily.sales_count, 0),
          'revenue', coalesce(daily.revenue, 0)
        ) order by days.day
      )
      from pg_catalog.generate_series(v_today - 6, v_today, interval '1 day') as days(day)
      left join (
        select
          (s.created_at at time zone 'Asia/Amman')::date as sale_day,
          count(*)::integer as sales_count,
          coalesce(sum(s.total_amount), 0)::numeric(14,3) as revenue
        from public.sales s
        where s.restaurant_id = p_restaurant_id
          and (s.created_at at time zone 'Asia/Amman')::date between v_today - 6 and v_today
        group by (s.created_at at time zone 'Asia/Amman')::date
      ) daily on daily.sale_day = days.day::date
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$function$;

revoke all on function public.get_platform_dashboard_metrics() from public;
revoke all on function public.get_platform_dashboard_metrics() from anon;
grant execute on function public.get_platform_dashboard_metrics() to authenticated;

revoke all on function public.get_restaurant_dashboard_metrics(uuid) from public;
revoke all on function public.get_restaurant_dashboard_metrics(uuid) from anon;
grant execute on function public.get_restaurant_dashboard_metrics(uuid) to authenticated;
