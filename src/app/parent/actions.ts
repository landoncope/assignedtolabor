"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { getViewer } from "@/lib/auth";
import { sendEmail } from "@/lib/email";
import {
  deleteVideoFiles, hashToken, loadByToken, maskEmail, newNonce, parentEmail, tokenFor,
  SENDS_PER_HOUR, SENDS_PER_UPLOADER_PER_DAY, SENDS_PER_VIDEO, type ConsentVideo,
} from "@/lib/parent-consent";
import { RELEASE_VERSION } from "@/lib/release";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * Parental consent (2026-12-18, Travis): the two ends of the email.
 *   askParent           the uploader (13 to 17) gives a parent's address; we email the link
 *   signParentRelease   the parent agrees, from the link, with no account
 *   declineParentRelease  the parent says no, or takes a yes back
 * The rules are in the database (20261218100000_parent_consent.sql); these check who is
 * asking, apply the sending limits and send the mail.
 */

export type AskResult = { ok: true; sentTo: string; sendsLeft: number } | { error: string };

const REFUSALS: Record<string, string> = {
  not_yours: "That video is not yours.",
  not_waiting: "This video is not waiting for a parent's permission.",
  bad_email: "That does not look like an email address.",
  own_email: "That is your own email address. We need your parent's or guardian's.",
  too_soon: "We sent it less than a minute ago. Give it a moment, and ask them to check their spam folder.",
  too_many: `We have already emailed about this video ${SENDS_PER_VIDEO} times. Ask your parent to search their inbox and spam folder for "Assigned To Labor".`,
  day_limit: "That is as many emails as we send to parents for one person in a day. Try again tomorrow.",
  busy: "We are sending a lot of email right now. Your video is safe; please try again in an hour.",
};

/**
 * Email the parent or guardian of the person who sent this video. `email` empty = send
 * again to the address already given. The caller owns the video (a signed-in account or
 * the anonymous session that uploaded it). This mails an address a stranger typed, so:
 * three sends per video a minute apart, a daily cap per uploader, an hourly cap for the
 * whole site, and nothing in the email is theirs but the first name.
 */
export async function askParent(videoId: string, nameRaw: string, emailRaw: string): Promise<AskResult> {
  const viewer = await getViewer();
  if (!viewer) return { error: "Your session has ended. Open My videos on the phone you sent the video from." };
  if (!/^[0-9a-f-]{36}$/.test(videoId)) return { error: "Video not found." };
  const email = (emailRaw ?? "").trim().toLowerCase();
  if (email && (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254)) return { error: REFUSALS.bad_email };
  // Through the caller's own session first: RLS shows a person their own videos only.
  const supabase = await createClient();
  const { data: mine } = await supabase.from("videos").select("id, user_id").eq("id", videoId).eq("user_id", viewer.userId).maybeSingle();
  if (!mine) return { error: REFUSALS.not_yours };

  const db = createAdminClient();
  const dayAgo = new Date(Date.now() - 86400_000).toISOString();
  const hourAgo = new Date(Date.now() - 3600_000).toISOString();
  const { data: myVideos } = await db.from("videos").select("id").eq("user_id", viewer.userId).eq("minor", true).limit(500);
  const ids = ((myVideos ?? []) as { id: string }[]).map((v) => v.id);
  const [{ count: mineToday }, { count: siteHour }] = await Promise.all([
    db.from("notifications").select("id", { count: "exact", head: true }).eq("kind", "parent_request").in("video_id", ids.length ? ids : [videoId]).gte("sent_at", dayAgo),
    db.from("notifications").select("id", { count: "exact", head: true }).eq("kind", "parent_request").gte("sent_at", hourAgo),
  ]);
  if ((mineToday ?? 0) >= SENDS_PER_UPLOADER_PER_DAY) return { error: "That is as many emails as we send to parents for one person in a day. Try again tomorrow." };
  if ((siteHour ?? 0) >= SENDS_PER_HOUR) {
    console.error(`[consent] parent emails paused: ${siteHour} in the last hour`);
    return { error: "We are sending a lot of email right now. Your video is safe; please try again in an hour." };
  }

  const nonce = newNonce();
  const { data: prepared, error: prepErr } = await db.rpc("consent_prepare", {
    vid: videoId, uploader: viewer.userId, p_name: (nameRaw ?? "").trim().slice(0, 120) || null, p_email: email,
    p_nonce: nonce, p_token_hash: hashToken(tokenFor(videoId, nonce)),
  });
  if (prepErr) { console.error(`[consent] prepare for ${videoId}: ${prepErr.message}`); return { error: "We could not save that. Please try again." }; }
  const p = prepared as { code: string; nonce?: string; email?: string; sends?: number };
  if (p.code !== "ok" || !p.nonce || !p.email) return { error: REFUSALS[p.code] ?? "We could not send that. Please try again." };

  // The link for this address. Should the server secret ever change, the stored hash no
  // longer matches what we can derive: issue a new link then.
  let token = tokenFor(videoId, p.nonce);
  const { data: stored } = await db.from("video_consents").select("token_hash").eq("video_id", videoId).maybeSingle();
  if ((stored as { token_hash: string | null } | null)?.token_hash !== hashToken(token)) {
    token = tokenFor(videoId, nonce);
    await db.from("video_consents").update({ token_nonce: nonce, token_hash: hashToken(token) }).eq("video_id", videoId);
  }

  const { data: row } = await db.from("videos").select("uploader_name, area_id, area:areas(name, language, instagram_handle)").eq("id", videoId).maybeSingle();
  const video = row as unknown as (Pick<ConsentVideo, "uploader_name" | "area"> & { area_id: string | null }) | null;
  // consent_prepare reserved this send (so that requests made at the same moment cannot each
  // pass the limits): from here every way out settles it, as sent or as given back.
  if (!video) { await db.rpc("consent_release", { vid: videoId }); return { error: "Video not found." }; }
  let providerId: string;
  try {
    providerId = await sendEmail(parentEmail(p.email, video, token, false));
  } catch (e) {
    await db.rpc("consent_release", { vid: videoId });
    console.error(`[consent] parent email for video ${videoId} failed: ${e instanceof Error ? e.message : String(e)}`);
    return { error: "We saved the address but could not send the email. Please try again." };
  }
  // The email is out. The bookkeeping that follows must not turn that into "could not send".
  const { error: markErr } = await db.rpc("consent_mark_sent", { vid: videoId });
  if (markErr) console.error(`[consent] sent the parent email for video ${videoId} but could not record it: ${markErr.message}`);
  // The log keeps a masked address: the real one lives only with the consent record, and goes when that says so.
  await db.from("notifications").insert({ kind: "parent_request", recipient: maskEmail(p.email) ?? "a parent", video_id: videoId, area_id: video.area_id, provider_id: providerId });
  for (const path of ["/my/videos", "/review", `/review/${videoId}`]) revalidatePath(path);
  return { ok: true, sentTo: maskEmail(p.email) ?? "your parent", sendsLeft: Math.max(0, SENDS_PER_VIDEO - ((p.sends ?? 0) + 1)) };
}

export type DecisionResult = { ok: true; outcome: "signed" | "declined" | "takedown" } | { error: string };

const CLOSED = "This request is no longer open.";

/** The parent agrees: their typed name and a tick. No account; the link's token is the key. */
export async function signParentRelease(token: string, nameRaw: string, agreed: boolean): Promise<DecisionResult> {
  const name = (nameRaw ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (name.length < 2) return { error: "Please type your full name." };
  if (!agreed) return { error: "Tick the box to say you are the parent or guardian and that you agree." };
  const db = createAdminClient();
  const found = await loadByToken(db, token ?? "");
  if (!found) return { error: "This link does not work any more. Ask your child to send it again from My videos." };
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || null;
  const { data, error } = await db.rpc("consent_sign", { p_token_hash: hashToken(token), p_name: name, p_version: RELEASE_VERSION, p_ip: ip, p_agent: h.get("user-agent") });
  if (error) { console.error(`[consent] sign for ${found.video.id}: ${error.message}`); return { error: "We could not record that. Please try again." }; }
  if (data === "signed") return { ok: true, outcome: "signed" };
  if (data !== "ok") return { error: data === "name" ? "Please type your full name." : CLOSED };
  for (const path of ["/my/videos", "/review", `/review/${found.video.id}`, `/parent/${token}`]) revalidatePath(path);
  return { ok: true, outcome: "signed" };
}

/**
 * The parent says no (the video is withdrawn and its file deleted at once), or takes a
 * yes back: before the post that is the same; after it, the team's leads are asked to
 * delete the post, exactly as when the uploader asks from My videos.
 */
export async function declineParentRelease(token: string): Promise<DecisionResult> {
  const db = createAdminClient();
  const found = await loadByToken(db, token ?? "");
  if (!found) return { error: "This link does not work any more." };
  const { data, error } = await db.rpc("consent_decline", { p_token_hash: hashToken(token) });
  if (error) { console.error(`[consent] decline for ${found.video.id}: ${error.message}`); return { error: "We could not record that. Please try again." }; }
  if (data === "busy") return { error: "This video is being posted right now. Try again in a few minutes and we will ask the team to take it down." };
  if (data !== "declined" && data !== "takedown") return { error: CLOSED };
  if (data === "declined") await deleteVideoFiles(db, found.video.id);
  for (const path of ["/my/videos", "/review", `/review/${found.video.id}`, `/parent/${token}`]) revalidatePath(path);
  return { ok: true, outcome: data };
}
