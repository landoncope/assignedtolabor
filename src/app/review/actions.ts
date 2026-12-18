"use server";

import { revalidatePath } from "next/cache";
import { requireManager } from "@/lib/auth";
import { isCueList, retextCues } from "@/lib/caption-cues";
import { cleanHeadline } from "@/lib/headline";
import { captionsConfigured, retimeVideo, RETIME_COLS, type RetimeRow } from "@/lib/captions";
import { parseCollaborators } from "@/lib/instagram";
import { MAX_CAPTION, removeConnection, startPublish, type PublishOutcome } from "@/lib/instagram-publish";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/** Reviewer actions. RLS enforces area membership; these just shape the write. */

/**
 * A video from someone of 13 to 17 waits for a parent's signed permission (2026-12-18):
 * nobody approves or posts it before. The database refuses too, for every caller
 * (guard_minor_video); this says why in plain words first.
 */
const WAITING_FOR_PARENT = "This video is from someone under 18 and is waiting for a parent's permission. It cannot be approved or posted until a parent agrees.";
const held = (row: { minor?: boolean | null; parent_consent?: string | null } | null) => !!row?.minor && row.parent_consent !== "signed";

export async function approveVideo(videoId: string) {
  const v = await requireManager(`/review/${videoId}`);
  const supabase = await createClient();
  const { data: row } = await supabase.from("videos").select("minor, parent_consent").eq("id", videoId).maybeSingle();
  if (held(row)) return { error: WAITING_FOR_PARENT };
  const { error } = await supabase.from("videos")
    .update({ status: "approved", reviewed_by: v.userId, reviewed_at: new Date().toISOString(), rejection_note: null })
    .eq("id", videoId).eq("status", "pending");
  if (error) return { error: error.message };
  revalidatePath("/review"); revalidatePath(`/review/${videoId}`);
  return { ok: true };
}

export async function rejectVideo(videoId: string, note: string) {
  const v = await requireManager(`/review/${videoId}`);
  const supabase = await createClient();
  const { error } = await supabase.from("videos")
    .update({ status: "rejected", reviewed_by: v.userId, reviewed_at: new Date().toISOString(), rejection_note: note.trim() || null })
    .eq("id", videoId).in("status", ["pending", "approved"]);
  if (error) return { error: error.message };
  revalidatePath("/review"); revalidatePath(`/review/${videoId}`);
  return { ok: true };
}

export async function markPosted(videoId: string, postUrl: string) {
  const v = await requireManager(`/review/${videoId}`);
  const supabase = await createClient();
  const { data: row } = await supabase.from("videos").select("minor, parent_consent").eq("id", videoId).maybeSingle();
  if (held(row)) return { error: WAITING_FOR_PARENT };
  const { error } = await supabase.from("videos")
    .update({ status: "posted", posted_by: v.userId, posted_at: new Date().toISOString(), post_url: postUrl.trim() || null })
    .eq("id", videoId).eq("status", "approved");
  if (error) return { error: error.message };
  revalidatePath("/review"); revalidatePath(`/review/${videoId}`);
  return { ok: true };
}

export async function reopenVideo(videoId: string) {
  await requireManager(`/review/${videoId}`);
  const supabase = await createClient();
  // A video its uploader withdrew stays withdrawn (its file is gone, and it was their call).
  const { data: row } = await supabase.from("videos").select("removal_requested_at, minor, parent_consent").eq("id", videoId).maybeSingle();
  // So does one a parent said no to, or nobody answered for (2026-12-18).
  if (row?.minor && (row.parent_consent === "declined" || row.parent_consent === "expired")) return { error: "A parent's permission was not given for this video, so it cannot go back to review. Its file has been deleted." };
  if (row?.removal_requested_at) return { error: "The person who sent this video withdrew it." };
  const { error } = await supabase.from("videos")
    .update({ status: "pending", reviewed_by: null, reviewed_at: null, rejection_note: null })
    .eq("id", videoId).in("status", ["approved", "rejected"]);
  if (error) return { error: error.message };
  revalidatePath("/review"); revalidatePath(`/review/${videoId}`);
  return { ok: true };
}

/**
 * A posted video that was not posted after all (two were marked by hand by mistake on
 * 2026-10-29, while the team's connection was dead): back to Ready to post, with the
 * posting bookkeeping cleared so the uploader is told when it really is posted. Only
 * while the file is still there: the purge deletes it seven days after the posting
 * date, mistaken or not. Nothing on Instagram is touched.
 */
export async function unpostVideo(videoId: string) {
  await requireManager(`/review/${videoId}`);
  const supabase = await createClient();
  const { data: row } = await supabase.from("videos").select("status, file_purged_at, removal_requested_at, removed_at").eq("id", videoId).maybeSingle();
  if (!row) return { error: "Video not found." };
  if (row.status !== "posted") return { error: "This video is not marked posted." };
  if (row.removal_requested_at || row.removed_at) return { error: "The person who sent this video asked for it to be taken down, so it cannot go back to Ready to post." };
  if (row.file_purged_at) return { error: "The file was deleted seven days after it was marked posted, so there is nothing left to post." };
  const { error } = await supabase.from("videos")
    .update({ status: "approved", posted_by: null, posted_at: null, post_url: null, post_media_id: null, publish_state: null, publish_error: null, publish_container_id: null, uploader_notified_status: null })
    .eq("id", videoId).eq("status", "posted");
  if (error) return { error: error.message };
  revalidatePath("/review"); revalidatePath(`/review/${videoId}`);
  return { ok: true };
}

/**
 * The Reel is gone from Instagram (2026-12-09): the lead deleted it in the app, usually
 * because the person who sent the video asked ("Remove my video"). Only records it;
 * this site cannot delete a post. The uploader is emailed on the next notification
 * sweep when they had asked.
 */
export async function markRemoved(videoId: string) {
  const v = await requireManager(`/review/${videoId}`);
  const supabase = await createClient();
  const { data, error } = await supabase.from("videos")
    .update({ removed_at: new Date().toISOString(), removed_by: v.userId })
    .eq("id", videoId).eq("status", "posted").is("removed_at", null).select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "This video is not a posted one, or it is already recorded as taken down." };
  revalidatePath("/review"); revalidatePath(`/review/${videoId}`); revalidatePath("/my/videos");
  return { ok: true };
}

/** Admins (or the area's manager) can move a video to a different area. */
export async function assignArea(videoId: string, areaId: string | null) {
  await requireManager(`/review/${videoId}`);
  const supabase = await createClient();
  const { error } = await supabase.from("videos").update({ area_id: areaId }).eq("id", videoId);
  if (error) return { error: error.message };
  revalidatePath("/review"); revalidatePath(`/review/${videoId}`);
  return { ok: true };
}

/**
 * Approve or decline a team application. The database function checks who may
 * decide (leads for join requests to their teams, admins for new teams and for
 * approving someone as a lead) and creates the membership or the team in the same
 * transaction.
 */
export async function decideApplication(id: string, approve: boolean, note: string, asLead = false) {
  await requireManager("/review/requests");
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_team_application", { app_id: id, approve, note: note.trim() || null, as_lead: asLead });
  if (error) return { error: error.message };
  for (const p of ["/review/requests", "/review", "/admin", "/my/teams"]) revalidatePath(p);
  return { ok: true };
}

/**
 * Approve or decline a team lead application (admins; the database function checks).
 * Approving makes the applicant a lead of `areaId`, or creates a team named
 * `newTeamName` for `newTeamLanguage` (their language by default) and makes them its
 * lead. The applicant hears by email on the next notification sweep.
 */
export async function decideLeadApplication(id: string, approve: boolean, note: string, areaId: string | null, newTeamName: string | null, newTeamLanguage: string | null) {
  await requireManager("/review/requests");
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_lead_application", {
    app_id: id, approve, note: note.trim() || null,
    target_area: areaId, new_team_name: newTeamName?.trim() || null, new_team_language: newTeamLanguage?.trim() || null,
  });
  if (error) return { error: error.message };
  for (const p of ["/review/requests", "/review", "/admin", "/my/teams", "/lead"]) revalidatePath(p);
  return { ok: true };
}

/**
 * Permanently delete a video: the row (RLS decides who may) and then the file.
 * The uploader's account is untouched. Nothing is emailed.
 */
export async function deleteVideo(videoId: string) {
  await requireManager(`/review/${videoId}`);
  const supabase = await createClient();
  const { data, error } = await supabase.from("videos").delete().eq("id", videoId).select("storage_path, render_path");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "You can't delete this video, or it is already gone." };
  const paths = [data[0].storage_path, data[0].render_path].filter((p): p is string => typeof p === "string" && p.length > 0);
  if (paths.length) {
    const { error: rmErr } = await createAdminClient().storage.from("videos").remove(paths);
    if (rmErr) console.error(`[review] deleted video ${videoId} but its files ${paths.join(", ")} remain: ${rmErr.message}`);
  }
  revalidatePath("/review");
  return { ok: true };
}

/**
 * One tap: approve the video (if it is still pending) and post it to the team's
 * connected Instagram account. The caption is what the lead sees in the box, the
 * script by default. Instagram processes the file for a minute or so; the page polls
 * /api/videos/[id]/publish-status, and the publish cron finishes it if the page is gone.
 * `collaboratorsRaw` (2026-11-01): up to three usernames Instagram invites as collaborators.
 */
export async function postToInstagram(videoId: string, captionRaw: string, collaboratorsRaw = ""): Promise<{ ok: true; outcome: PublishOutcome } | { error: string }> {
  const v = await requireManager(`/review/${videoId}`);
  const caption = captionRaw.trim();
  if (caption.length > MAX_CAPTION) return { error: `The caption is ${caption.length} characters; Instagram allows ${MAX_CAPTION}.` };
  const collab = parseCollaborators(collaboratorsRaw ?? "");
  if ("error" in collab) return { error: collab.error };
  const supabase = await createClient();
  const { data: row } = await supabase.from("videos").select("status, publish_state, removal_requested_at, minor, parent_consent").eq("id", videoId).maybeSingle();
  if (!row) return { error: "Video not found." };
  if (held(row)) return { error: WAITING_FOR_PARENT };
  if (row.removal_requested_at) return { error: "The person who sent this video asked for it to be removed." };
  if (row.status === "posted") return { error: "This video is already posted." };
  if (row.status === "rejected") return { error: "This video was not selected. Move it back to review first." };
  if (row.publish_state === "processing") return { error: "This video is already on its way to Instagram." };
  const now = new Date().toISOString();
  const { error } = await supabase.from("videos").update({
    ...(row.status === "pending" ? { status: "approved", reviewed_by: v.userId, reviewed_at: now, rejection_note: null } : {}),
    publish_state: "queued", publish_requested_at: now, publish_requested_by: v.userId, publish_error: null, post_caption: caption || null,
    post_collaborators: collab.usernames.length ? collab.usernames : null,
  }).eq("id", videoId);
  if (error) return { error: error.message };
  const outcome = await startPublish(createAdminClient(), videoId);
  revalidatePath("/review"); revalidatePath(`/review/${videoId}`);
  return { ok: true, outcome };
}

/**
 * The captions drawn into the video (2026-11-01): on or off, the headline ("" = none), and
 * the words of each caption line (the timings stay). Through the caller's session, so RLS
 * decides who may; the render step reads these when the post is made.
 */
export async function saveCaptions(videoId: string, input: { captionsOn: boolean; headline: string; texts: string[] }) {
  await requireManager(`/review/${videoId}`);
  // "top line\nmain title", or one line; "" is no headline.
  const headline = cleanHeadline(input.headline ?? "");
  const supabase = await createClient();
  const { data: row, error: readErr } = await supabase.from("videos").select("caption_cues").eq("id", videoId).maybeSingle();
  if (readErr) return { error: readErr.message };
  if (!row) return { error: "Video not found." };
  const cues = isCueList(row.caption_cues) ? retextCues(row.caption_cues, (input.texts ?? []).map((t) => String(t ?? ""))) : row.caption_cues;
  const { error } = await supabase.from("videos").update({ captions_on: !!input.captionsOn, headline, caption_cues: cues }).eq("id", videoId);
  if (error) return { error: error.message };
  revalidatePath(`/review/${videoId}`);
  return { ok: true };
}

/** Time the words now (a few seconds at the transcription service) so the lead can check the captions before posting. */
export async function prepareCaptions(videoId: string) {
  const v = await requireManager(`/review/${videoId}`);
  if (!captionsConfigured()) return { error: "Transcription is not set up on this server." };
  const supabase = await createClient();
  const { data: mine } = await supabase.from("videos").select("id, area_id").eq("id", videoId).maybeSingle();
  if (!mine) return { error: "Video not found." };
  if (!(v.isAdmin || (mine.area_id && v.managedAreaIds.includes(mine.area_id)))) return { error: "You don't lead this video's team." };
  const db = createAdminClient();
  const { data: row } = await db.from("videos").select(RETIME_COLS).eq("id", videoId).maybeSingle();
  if (!row) return { error: "Video not found." };
  const r0 = row as unknown as RetimeRow;
  // An empty word list marks an earlier failure; asking by hand asks the service again.
  const r = await retimeVideo(db, Array.isArray(r0.transcript_words) && r0.transcript_words.length === 0 ? { ...r0, transcript_words: null } : r0).catch((e: unknown) => ({ cues: null, error: e instanceof Error ? e.message : String(e) }));
  revalidatePath(`/review/${videoId}`);
  if (!r.cues) return { error: `Could not prepare the captions: ${r.error ?? "no speech was found"}` };
  return { ok: true };
}

/** The render failed: post the original file as it is (no captions, no headline, the sound as recorded). */
export async function skipRender(videoId: string): Promise<{ ok: true; outcome: PublishOutcome } | { error: string }> {
  const v = await requireManager(`/review/${videoId}`);
  const supabase = await createClient();
  const { data: row } = await supabase.from("videos").select("status, publish_state").eq("id", videoId).maybeSingle();
  if (!row) return { error: "Video not found." };
  if (row.status !== "approved") return { error: "Only an approved video can be posted." };
  if (row.publish_state === "processing") return { error: "This video is already on its way to Instagram." };
  const now = new Date().toISOString();
  const { error } = await supabase.from("videos").update({ render_state: "skipped", render_error: null, publish_state: "queued", publish_requested_at: now, publish_requested_by: v.userId, publish_error: null }).eq("id", videoId);
  if (error) return { error: error.message };
  const outcome = await startPublish(createAdminClient(), videoId);
  revalidatePath("/review"); revalidatePath(`/review/${videoId}`);
  return { ok: true, outcome };
}

/** The usernames a team invites as collaborators on every post (prefilled on each one-tap post). Leads of the team and admins. */
export async function setInstagramCollaborators(areaId: string, raw: string) {
  const v = await requireManager("/review");
  if (!(v.isAdmin || v.managedAreaIds.includes(areaId))) return { error: "You don't lead that team." };
  const collab = parseCollaborators(raw ?? "");
  if ("error" in collab) return { error: collab.error };
  const { error } = await createAdminClient().from("areas").update({ instagram_collaborators: collab.usernames }).eq("id", areaId);
  if (error) return { error: error.message };
  revalidatePath("/review"); revalidatePath("/admin");
  return { ok: true as const, usernames: collab.usernames };
}

/** Forget a team's Instagram token. Leads of the team and admins may. */
export async function disconnectInstagram(areaId: string) {
  const v = await requireManager("/review");
  if (!(v.isAdmin || v.managedAreaIds.includes(areaId))) return { error: "You don't lead that team." };
  try { await removeConnection(createAdminClient(), { areaId }); } catch (e) { return { error: e instanceof Error ? e.message : String(e) }; }
  revalidatePath("/review"); revalidatePath("/admin");
  return { ok: true as const };
}
