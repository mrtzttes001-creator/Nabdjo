-- Restaurant self-registration applications: no restaurant is created before approval.
alter table public.restaurants
  add column if not exists owner_name text,
  add column if not exists owner_phone text,
  add column if not exists governorate text,
  add column if not exists logo_url text;

create table if not exists public.restaurant_applications (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid references auth.users(id) on update cascade,
  owner_name text not null check (char_length(trim(owner_name)) between 2 and 90),
  email text not null,
  owner_phone text not null check (char_length(trim(owner_phone)) between 7 and 25),
  restaurant_name text not null check (char_length(trim(restaurant_name)) between 2 and 90),
  restaurant_type text not null check (char_length(trim(restaurant_type)) between 2 and 60),
  governorate text not null check (governorate in (
    'عمان','إربد','الزرقاء','البلقاء','المفرق','جرش','عجلون',
    'مادبا','الكرك','الطفيلة','معان','العقبة'
  )),
  logo_path text,
  logo_url text,
  status text not null default 'awaiting_email'
    check (status in ('awaiting_email','pending_review','approved','rejected')),
  email_verified_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id),
  review_note text,
  approved_restaurant_id uuid references public.restaurants(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists restaurant_applications_active_email_uidx
  on public.restaurant_applications (lower(email))
  where status in ('awaiting_email','pending_review','approved');
create index if not exists restaurant_applications_status_created_idx
  on public.restaurant_applications (status, created_at desc);

create table if not exists public.restaurant_application_rate_limits (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  created_at timestamptz not null default now()
);
create index if not exists restaurant_application_rate_limits_ip_time_idx
  on public.restaurant_application_rate_limits (ip_hash, created_at desc);

alter table public.restaurant_applications enable row level security;
alter table public.restaurant_application_rate_limits enable row level security;
revoke all on public.restaurant_applications from public, anon, authenticated;
revoke all on public.restaurant_application_rate_limits from public, anon, authenticated;
grant all on public.restaurant_applications to service_role;
grant all on public.restaurant_application_rate_limits to service_role;
grant usage, select on sequence public.restaurant_application_rate_limits_id_seq to service_role;

drop trigger if exists restaurant_applications_set_updated_at on public.restaurant_applications;
create trigger restaurant_applications_set_updated_at
  before update on public.restaurant_applications
  for each row execute function public.set_updated_at();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('restaurant-branding','restaurant-branding',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.approve_restaurant_application(
  p_application_id uuid, p_reviewed_by uuid, p_decision text, p_review_note text default null
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_application public.restaurant_applications%rowtype;
  v_restaurant_id uuid;
  v_confirmed_at timestamptz;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then raise exception 'Service role required'; end if;
  if p_decision not in ('approve','reject') then raise exception 'Invalid review decision'; end if;

  select * into v_application from public.restaurant_applications
  where id = p_application_id for update;
  if not found then raise exception 'Application not found'; end if;
  if v_application.status <> 'pending_review'
     or v_application.email_verified_at is null
     or v_application.owner_user_id is null then
    raise exception 'Only email-verified applications awaiting review can be processed';
  end if;

  if p_decision = 'reject' then
    update public.restaurant_applications
      set status='rejected', reviewed_at=now(), reviewed_by=p_reviewed_by,
          review_note=nullif(trim(coalesce(p_review_note,'')),'')
      where id=p_application_id;
    return jsonb_build_object('success',true,'status','rejected');
  end if;

  select u.email_confirmed_at into v_confirmed_at from auth.users u
    where u.id=v_application.owner_user_id and lower(u.email)=lower(v_application.email);
  if v_confirmed_at is null then raise exception 'Owner email has not been verified'; end if;
  if exists (select 1 from public.restaurant_memberships rm where rm.user_id=v_application.owner_user_id and rm.is_active=true) then
    raise exception 'This account already belongs to an active restaurant';
  end if;

  insert into public.restaurants (name,restaurant_type,status,owner_name,owner_phone,governorate,logo_url)
  values (v_application.restaurant_name,v_application.restaurant_type,'active',v_application.owner_name,
          v_application.owner_phone,v_application.governorate,v_application.logo_url)
  returning id into v_restaurant_id;

  update public.profiles set full_name=v_application.owner_name, role='restaurant_manager'
    where id=v_application.owner_user_id;
  if not found then raise exception 'Owner profile is not ready'; end if;

  insert into public.restaurant_memberships (restaurant_id,user_id,role,is_active)
    values (v_restaurant_id,v_application.owner_user_id,'restaurant_admin',true);
  insert into public.categories (restaurant_id,name) values
    (v_restaurant_id,'الشاورما'),(v_restaurant_id,'الدجاج والبروستد'),(v_restaurant_id,'البرغر'),
    (v_restaurant_id,'البيتزا'),(v_restaurant_id,'المقبلات'),(v_restaurant_id,'المشروبات');

  update public.restaurant_applications set status='approved', reviewed_at=now(), reviewed_by=p_reviewed_by,
    review_note=nullif(trim(coalesce(p_review_note,'')),''),
    approved_restaurant_id=v_restaurant_id where id=p_application_id;

  return jsonb_build_object('success',true,'status','approved','restaurant_id',v_restaurant_id);
end;
$$;
revoke all on function public.approve_restaurant_application(uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.approve_restaurant_application(uuid,uuid,text,text) to service_role;
