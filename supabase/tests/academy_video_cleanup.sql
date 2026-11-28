begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa','cleanup-admin@example.test','{}'),
 ('bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb','cleanup-student@example.test','{}');
update public.academy_profiles set role='admin' where user_id='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
insert into public.studio_admin_memberships(user_id) values ('aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa');
insert into storage.objects(bucket_id,name,created_at) values
 ('bds-learning','old.mp4',now()-interval '25 hours'),
 ('bds-learning','linked.mp4',now()),
 ('bds-learning','recent.mp4',now());
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',true);
do $$
declare
  course uuid := public.academy_save_course_draft('cleanup-fixture','Cleanup fixture','Photography','Test content',array['Module']);
  module uuid;
begin
  select id into strict module from public.academy_modules where course_id=course;
  insert into public.academy_lessons(module_id,title,body,position,video_asset_id)
    values(module,'Linked lesson','Test',0,'linked.mp4');
  begin
    insert into public.academy_lessons(module_id,title,body,position,video_asset_id)
      values(module,'Late attachment','Test',1,'old.mp4');
    raise exception 'Expected stale attachment rejection';
  exception when raise_exception then
    if sqlerrm not like 'Upload a new copy%' then raise; end if;
  end;
end;
$$;
update storage.objects set created_at=now()-interval '25 hours' where name='linked.mp4';
set local role authenticated;
do $$
begin
  if (select array_agg(object_path) from public.academy_list_unattached_videos()) is distinct from array['old.mp4'] then
    raise exception 'Unexpected cleanup candidates';
  end if;
  -- This directly exercises RLS on a disposable local database, not the live Storage service.
  delete from storage.objects where bucket_id='bds-learning' and name in ('linked.mp4','recent.mp4');
  if found then raise exception 'A protected video was removable'; end if;
  delete from storage.objects where bucket_id='bds-learning' and name='old.mp4';
  if not found then raise exception 'Old unattached video was not removable'; end if;
end;
$$;
select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',true);
do $$
begin
  if exists(select 1 from public.academy_list_unattached_videos()) then raise exception 'Student can list cleanup candidates'; end if;
end;
$$;
rollback;
