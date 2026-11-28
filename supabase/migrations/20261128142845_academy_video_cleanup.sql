-- Reclaim old unattached uploads through the Storage API only.
create index academy_lessons_video_asset_idx on public.academy_lessons(video_asset_id)
where video_asset_id is not null;

create function academy_private.academy_can_clean_learning_uploads()
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
    and academy_private.academy_is_admin()
    and public.studio_workspace_permission('owner');
$$;
revoke all on function academy_private.academy_can_clean_learning_uploads() from public, anon, authenticated;
grant execute on function academy_private.academy_can_clean_learning_uploads() to authenticated;

-- Leave an hour between the end of the attachment window and cleanup eligibility.
create function academy_private.academy_guard_video_attachment()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.video_asset_id is not distinct from old.video_asset_id then
    return new;
  end if;
  if new.video_asset_id is not null then
    perform 1 from storage.objects as object
    where object.bucket_id = 'bds-learning' and object.name = new.video_asset_id
      and object.created_at > statement_timestamp() - interval '23 hours'
    for key share;
    if not found then
      raise exception 'Upload a new copy of this video before attaching it.';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function academy_private.academy_guard_video_attachment() from public, anon, authenticated;
create trigger academy_guard_video_attachment before insert or update of video_asset_id
on public.academy_lessons for each row execute function academy_private.academy_guard_video_attachment();

create policy bds_learning_owner_delete_old_orphans on storage.objects for delete to authenticated using (
  bucket_id = 'bds-learning'
  and (select academy_private.academy_can_clean_learning_uploads())
  and created_at < statement_timestamp() - interval '24 hours'
  and not exists(select 1 from public.academy_lessons lesson where lesson.video_asset_id = objects.name)
);

create function public.academy_list_unattached_videos()
returns table(object_path text) language sql stable security definer set search_path = '' as $$
  select object.name
  from storage.objects object
  where academy_private.academy_can_clean_learning_uploads()
    and object.bucket_id = 'bds-learning'
    and object.created_at < statement_timestamp() - interval '24 hours'
    and not exists(select 1 from public.academy_lessons lesson where lesson.video_asset_id = object.name)
  order by object.created_at, object.name limit 50;
$$;
revoke all on function public.academy_list_unattached_videos() from public, anon, authenticated;
grant execute on function public.academy_list_unattached_videos() to authenticated;
