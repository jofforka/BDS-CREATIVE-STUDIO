-- Preserve payment records while releasing reservations past their deadline.
create function public.studio_expire_holds()
returns integer language sql set search_path = '' as $$
  with due as materialized (
    select id from public.studio_bookings
    where status = 'held' and hold_expires_at <= now()
    order by hold_expires_at, id limit 500 for update skip locked
  ), expired as (
    update public.studio_bookings booking set status = 'expired'
    from due where booking.id = due.id returning booking.id
  ), allocations as (
    update public.studio_booking_resources allocation set status = 'expired'
    from expired where allocation.booking_id = expired.id
  )
  select count(*)::integer from expired;
$$;
revoke all on function public.studio_expire_holds() from public, anon, authenticated;

do $$
begin
  if exists(select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('bds-expire-booking-holds', '* * * * *', 'select public.studio_expire_holds()');
  end if;
end;
$$;

-- Use aggregate quotas because a guest can rotate the contact number supplied in a form.
create table public.bds_endpoint_quota (
  endpoint text primary key,
  window_start timestamptz not null,
  hits integer not null check (hits > 0)
);
alter table public.bds_endpoint_quota enable row level security;
revoke all on public.bds_endpoint_quota from public, anon, authenticated;

create function public.bds_take_quota(p_endpoint text, p_window interval, p_limit integer)
returns void language plpgsql set search_path = '' as $$
declare
  window_start_at timestamptz := date_bin(p_window, statement_timestamp(), '2000-01-01 UTC'::timestamptz);
  used integer;
begin
  insert into public.bds_endpoint_quota as quota(endpoint,window_start,hits)
  values (p_endpoint,window_start_at,1)
  on conflict(endpoint) do update set window_start = greatest(quota.window_start, excluded.window_start),
    hits = case when quota.window_start >= excluded.window_start then quota.hits + 1 else 1 end
    where quota.window_start < excluded.window_start or quota.hits < p_limit
  returning hits into used;
  if used is null then raise sqlstate 'PT429' using message = 'Request limit reached. Try again shortly.'; end if;
end;
$$;
revoke all on function public.bds_take_quota(text,interval,integer) from public, anon, authenticated;

create function public.studio_limit_enquiry_volume()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.bds_take_quota('booking-enquiry', interval '1 minute', 30);
  return new;
end;
$$;
revoke all on function public.studio_limit_enquiry_volume() from public, anon, authenticated;
create trigger studio_limit_enquiry_volume before insert on public.studio_enquiries
for each row execute function public.studio_limit_enquiry_volume();
revoke execute on function public.studio_submit_request(uuid,uuid,text,text,text,timestamptz,text,text)
  from public, anon, authenticated;

alter table public.academy_certificates add column publicly_verifiable boolean not null default false;

create function public.academy_set_certificate_sharing(p_code text, p_share boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or p_share is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  update public.academy_certificates set publicly_verifiable = p_share
    where verification_code = p_code and student_id = auth.uid() and revoked_at is null;
  if not found then raise exception 'Certificate unavailable' using errcode = '42501'; end if;
  return p_share;
end;
$$;
revoke all on function public.academy_set_certificate_sharing(text,boolean) from public, anon, authenticated;
grant execute on function public.academy_set_certificate_sharing(text,boolean) to authenticated;

create or replace function public.academy_verify_certificate(p_code text)
returns table(is_valid boolean, issued_on date)
language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_code is null or p_code !~ '^[a-f0-9]{32}([a-f0-9]{4})?$' then return; end if;
  perform public.bds_take_quota('certificate-lookup', interval '1 minute', 120);
  return query
    select true, (certificate.issued_at at time zone 'Africa/Lagos')::date
    from public.academy_certificates certificate
    join public.academy_courses course on course.id = certificate.course_id
    where certificate.verification_code = p_code and certificate.publicly_verifiable
      and certificate.revoked_at is null and course.status = 'published';
end;
$$;
grant execute on function public.academy_verify_certificate(text) to anon, authenticated;
