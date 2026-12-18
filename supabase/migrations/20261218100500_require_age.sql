-- Every upload from a browser needs a declared birth date (2026-12-18, Travis).
--
-- APPLY ONLY AFTER the upload flow that asks the birth date is live in production:
-- with this in place an upload from a page that did not ask is refused with a message
-- telling the person to reload. 20261218100000_parent_consent.sql left that door open
-- on purpose, because it was applied while the old flow was still deployed.
--
-- Two things change in guard_video_insert, nothing else:
--   * no declaration on file for the caller: refused;
--   * an anonymous session's declaration older than six hours: refused (the flow asks an
--     anonymous session at every upload and declares it just before the file goes up, so
--     an older one belongs to someone else who used this browser).
create or replace function public.guard_video_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  clean public.videos;
  a public.uploader_ages;
  anon boolean;
  yrs integer;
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
  clean.uploader_instagram := new.uploader_instagram;
  clean.release_version := new.release_version;
  clean.release_accepted_at := case when new.release_version is not null then now() end;
  -- the defaults of the NOT NULL columns
  clean.status := 'pending';
  clean.created_at := now();
  clean.publish_attempts := 0;
  clean.caption_attempts := 0;
  clean.render_attempts := 0;
  clean.ai_review_attempts := 0;
  clean.captions_on := true;
  clean.minor := false;
  -- the age the caller declared: required
  select * into a from public.uploader_ages where user_id = auth.uid();
  if found and a.blocked_until is not null and a.blocked_until > now() then
    raise exception 'You need to be 13 or older to send a video here.';
  end if;
  select coalesce(p.is_anonymous, true) into anon from public.profiles p where p.id = auth.uid();
  if a.user_id is null or a.birth_date is null
     or (coalesce(anon, true) and a.declared_at < now() - interval '6 hours') then
    raise exception 'Before sending a video we now ask your date of birth. Reload this page and start again.';
  end if;
  yrs := extract(year from age(current_date, a.birth_date))::int;
  if yrs < 13 then raise exception 'You need to be 13 or older to send a video here.'; end if;
  clean.age_declared_at := a.declared_at;
  if yrs < 18 then
    clean.minor := true;
    clean.parent_consent := 'needed';
    clean.uploader_instagram := null;
  end if;
  return clean;
end;
$$;
