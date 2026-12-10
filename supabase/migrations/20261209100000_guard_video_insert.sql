-- A video row written from a browser carries only what an uploader may say (2026-12-09).
--
-- Found while reading the upload path for new features: the insert policy checked the
-- owner and nothing else, and the update guard pinned a list of columns that had not
-- kept up with the posting ones. So any session, an anonymous one included, could
-- insert a row already `approved` with `publish_state = 'queued'` (or queue its own
-- pending video by update), and the publish cron would have posted it to the team's
-- Instagram account unreviewed; `storage_path` and `render_path` could name another
-- person's file. Proven in a rolled-back transaction; no row in the table shows it was
-- ever used (every decided, queued or posted video has its reviewer, and every file is
-- in its owner's folder).
--
-- Both guards now work from a list of what IS allowed, so a column added later is
-- closed to uploaders until someone opens it here. scripts/dev/videos-guard-check.sh
-- checks the rules in a rolled-back transaction.

-- Inserts by a signed-in session (anyone with a user id: the service role and
-- migrations have none and pass through): only the descriptive columns are kept,
-- everything else starts at its default, and the file must be in the caller's folder.
-- A NOT NULL column added to the table later needs its default set here too, or
-- browser uploads fail loudly (which is the point).
create or replace function public.guard_video_insert()
returns trigger language plpgsql as $$
declare clean public.videos;
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.storage_path is not null and split_part(new.storage_path, '/', 1) <> auth.uid()::text then
    raise exception 'not allowed: that file is not in your folder';
  end if;
  clean.id := new.id;
  clean.user_id := new.user_id;
  clean.area_id := new.area_id;
  clean.language := new.language;
  clean.storage_path := new.storage_path;
  clean.file_name := new.file_name;
  clean.file_size := new.file_size;
  clean.mime_type := new.mime_type;
  clean.duration_seconds := new.duration_seconds;
  clean.thumbnail := new.thumbnail;
  clean.script := new.script;
  clean.uploader_name := new.uploader_name;
  clean.uploader_note := new.uploader_note;
  clean.capture_meta := new.capture_meta;
  -- the defaults of the NOT NULL columns
  clean.status := 'pending';
  clean.created_at := now();
  clean.publish_attempts := 0;
  clean.caption_attempts := 0;
  clean.render_attempts := 0;
  clean.captions_on := true;
  return clean;
end;
$$;
drop trigger if exists videos_guard_insert on public.videos;
create trigger videos_guard_insert before insert on public.videos
  for each row execute function public.guard_video_insert();

-- Updates: reviewers (the team's leads, admins) and the server change what they like,
-- as before. An uploader may correct the descriptive fields of their own video while it
-- is still pending, and nothing else: the row keeps every other column as it was.
create or replace function public.guard_video_update()
returns trigger language plpgsql as $$
declare keep public.videos;
begin
  if auth.uid() is null or current_setting('app.claiming', true) = 'on' then
    return new;
  end if;
  if public.can_manage_area(old.area_id) or public.is_admin() then
    return new;
  end if;
  if old.user_id = auth.uid() and old.status = 'pending' then
    keep := old;
    keep.area_id := coalesce(new.area_id, old.area_id);
    keep.language := new.language;
    keep.script := new.script;
    keep.uploader_name := new.uploader_name;
    keep.uploader_note := new.uploader_note;
    keep.thumbnail := new.thumbnail;
    keep.duration_seconds := new.duration_seconds;
    return keep;
  end if;
  raise exception 'not allowed';
end;
$$;
