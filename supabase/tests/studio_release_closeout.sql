begin;
insert into public.studio_services(id,name,active,booking_mode)
values ('cccccccc-cccc-4ccc-cccc-cccccccccccc','Photography — Expiry fixture',true,'quote');
insert into public.studio_resources(id,name,kind)
values ('dddddddd-dddd-4ddd-dddd-dddddddddddd','Expiry test room','room');
insert into public.studio_bookings(id,service_id,guest_name,guest_contact,starts_at,ends_at,status,hold_expires_at,total_kobo,deposit_due_kobo)
values ('eeeeeeee-eeee-4eee-eeee-eeeeeeeeeeee','cccccccc-cccc-4ccc-cccc-cccccccccccc','Fixture','+2340000000000',
  now()-interval '1 minute',now()+interval '1 hour','held',now()-interval '1 minute',1000,500);
insert into public.studio_booking_resources(booking_id,resource_id,occupied_range,status)
values ('eeeeeeee-eeee-4eee-eeee-eeeeeeeeeeee','dddddddd-dddd-4ddd-dddd-dddddddddddd',
  tstzrange(now()-interval '1 minute',now()+interval '1 hour','[)'),'held');
do $$
begin
  perform public.studio_expire_holds();
  if not exists(select 1 from public.studio_bookings where id='eeeeeeee-eeee-4eee-eeee-eeeeeeeeeeee' and status='expired')
     or not exists(select 1 from public.studio_booking_resources where booking_id='eeeeeeee-eeee-4eee-eeee-eeeeeeeeeeee' and status='expired') then
    raise exception 'Expired booking or allocation remains held';
  end if;
  perform public.bds_take_quota('test-aggregate', interval '1 minute', 1);
  begin
    perform public.bds_take_quota('test-aggregate', interval '1 minute', 1);
    raise exception 'Aggregate quota did not block';
  exception when sqlstate 'PT429' then null;
  end;
end;
$$;
rollback;
