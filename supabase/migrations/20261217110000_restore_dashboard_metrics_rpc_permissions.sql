-- Reassert least-privilege access to the dashboard aggregate RPCs.
-- The functions still perform authorization checks internally.
revoke all on function public.get_platform_dashboard_metrics() from public;
revoke all on function public.get_platform_dashboard_metrics() from anon;
grant usage on schema public to authenticated;
grant execute on function public.get_platform_dashboard_metrics() to authenticated;

revoke all on function public.get_restaurant_dashboard_metrics(uuid) from public;
revoke all on function public.get_restaurant_dashboard_metrics(uuid) from anon;
grant execute on function public.get_restaurant_dashboard_metrics(uuid) to authenticated;

notify pgrst, 'reload schema';
