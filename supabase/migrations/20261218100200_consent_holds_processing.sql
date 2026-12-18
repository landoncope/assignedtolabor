-- A minor's video is not handed to the transcription and AI services before a parent
-- agrees (2026-12-18, follows 20261218100000_parent_consent.sql).
--
-- The caption sweep (src/lib/captions.ts) takes videos whose `caption_state` is null, and
-- within minutes of an upload sends the audio to the speech-to-text service and the
-- transcript to the AI model; the AI lead reads the result. For someone of 13 to 17 that
-- should wait for the parent like everything else. The lock trigger already sees every
-- write to a video, for every caller, so it also keeps the hold:
--   * a waiting minor's video the sweep has not started on is marked skipped, with the
--     reason below (the review page shows it under "No suggested caption");
--   * the moment a parent has signed (or a lead undoes "looks under 18") the mark is
--     lifted and the sweep takes the video on its next run.
-- A video a lead holds after the sweep already ran keeps its transcript: its uploader
-- declared an adult birth date. Nothing else about guard_minor_video changes.
create or replace function public.guard_minor_video()
returns trigger language plpgsql as $$
declare hold constant text := 'Waiting for a parent''s permission.';
begin
  if tg_op = 'UPDATE' and auth.uid() is not null and coalesce(current_setting('app.consent', true), '') <> 'on' then
    new.minor := old.minor;
    new.age_declared_at := old.age_declared_at;
    new.parent_consent := old.parent_consent;
    new.parent_asked_at := old.parent_asked_at;
    new.parent_signed_name := old.parent_signed_name;
    new.parent_signed_at := old.parent_signed_at;
    new.parent_notified_state := old.parent_notified_state;
  end if;
  if new.minor and new.parent_consent is distinct from 'signed'
     and (new.status in ('approved', 'posted') or new.publish_state is not null) then
    raise exception 'This video is waiting for a parent''s permission, so it cannot be approved or posted.';
  end if;
  if new.minor and new.parent_consent is distinct from 'signed' and new.status = 'pending' and new.caption_state is null then
    new.caption_state := 'skipped';
    new.caption_error := hold;
  elsif (not new.minor or new.parent_consent = 'signed') and new.caption_state = 'skipped' and new.caption_error = hold then
    new.caption_state := null;
    new.caption_error := null;
  end if;
  return new;
end;
$$;
