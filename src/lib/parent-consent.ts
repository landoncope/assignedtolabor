import { createHash, createHmac, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { escapeHtml, siteUrl, type Outgoing } from "@/lib/email";
import { areaLabel } from "@/lib/types";

/**
 * A parent's permission for a minor's video (2026-12-18, Travis). Server only.
 *
 * Someone of 13 to 17 sends a video; it waits, unapprovable, until a parent or guardian
 * agrees from a link we email them. The states and their rules live in the database
 * (supabase/migrations/20261218100000_parent_consent.sql: consent_prepare,
 * consent_mark_sent, consent_sign, consent_decline, consent_expire); this file holds
 * the link's token, the emails and the limits.
 *
 * The link: /parent/<token>. The token is derived from a random nonce kept with the
 * consent record and a server secret, and only its hash is stored beside it. So a copy
 * of the database opens no link, yet the reminder can carry the same link as the first
 * email. A new address gets a new nonce, which ends the old address's link.
 */
export const SENDS_PER_VIDEO = 3;
export const SEND_GAP_SECONDS = 60;
/** Emails to parents one uploader can cause in a day, across their videos. */
export const SENDS_PER_UPLOADER_PER_DAY = 6;
/** Across the whole site: these share Resend's daily quota with sign-in links, and the address is typed by a stranger. */
export const SENDS_PER_HOUR = 30;
export const REMIND_AFTER_DAYS = 3;
export const EXPIRE_AFTER_DAYS = 14;

type Db = SupabaseClient;

export function newNonce(): string {
  return randomBytes(18).toString("base64url");
}

function secret(): string {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");
  return key;
}

/** The token in a parent's link, from the consent record's nonce. */
export function tokenFor(videoId: string, nonce: string): string {
  return createHmac("sha256", secret()).update(`parent-consent:${videoId}:${nonce}`).digest("base64url");
}

/** What is stored, and how a link is looked up. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function parentLink(token: string): string {
  return `${siteUrl}/parent/${token}`;
}

/** "m•••@example.com": enough for the person who typed it to recognise it, and nothing a browser can copy. */
export function maskEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const at = email.lastIndexOf("@");
  if (at < 1) return null;
  return `${email[0]}•••${email.slice(at)}`;
}

/** The first name the uploader gave, tidied for use in a sentence; "Your child" when there is none. */
export function childName(raw: string | null | undefined, fallback = "Your child"): string {
  const n = (raw ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
  return n || fallback;
}

export type ConsentVideo = {
  id: string; user_id: string; status: string; minor: boolean; parent_consent: string | null; uploader_name: string | null; created_at: string;
  storage_path: string | null; file_purged_at: string | null; thumbnail: string | null; duration_seconds: number | null;
  post_url: string | null; removal_requested_at: string | null; removed_at: string | null; publish_state: string | null;
  area: { name: string; language: string; instagram_handle: string | null } | null;
};
export type ConsentRow = {
  video_id: string; status: string | null; parent_name: string | null; parent_email: string | null; token_nonce: string | null; token_hash: string | null;
  sends: number; first_sent_at: string | null; sent_at: string | null; reminded_at: string | null; decided_at: string | null; signed_name: string | null;
  flagged_at: string | null; revoked_at: string | null; release_version: string | null;
};
export const CONSENT_COLS = "video_id, status, parent_name, parent_email, token_nonce, token_hash, sends, first_sent_at, sent_at, reminded_at, decided_at, signed_name, flagged_at, revoked_at, release_version";
export const CONSENT_VIDEO_COLS = "id, user_id, status, minor, parent_consent, uploader_name, created_at, storage_path, file_purged_at, thumbnail, duration_seconds, post_url, removal_requested_at, removed_at, publish_state, area:areas(name, language, instagram_handle)";

/** The consent record and its video for the token in a link, or null. Service role. */
export async function loadByToken(db: Db, token: string): Promise<{ consent: ConsentRow; video: ConsentVideo } | null> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
  const { data: consent } = await db.from("video_consents").select(CONSENT_COLS).eq("token_hash", hashToken(token)).maybeSingle();
  if (!consent) return null;
  const { data: video } = await db.from("videos").select(CONSENT_VIDEO_COLS).eq("id", (consent as ConsentRow).video_id).maybeSingle();
  if (!video) return null;
  return { consent: consent as ConsentRow, video: video as unknown as ConsentVideo };
}

/**
 * The files of a video that will never be posted (a parent said no, nobody answered,
 * permission was taken back): deleted now, not at the weekly purge.
 */
export async function deleteVideoFiles(db: Db, videoId: string): Promise<void> {
  const { data: row } = await db.from("videos").select("storage_path, render_path").eq("id", videoId).maybeSingle();
  const r = row as { storage_path: string | null; render_path: string | null } | null;
  const paths = [r?.storage_path, r?.render_path].filter((p): p is string => !!p);
  if (!paths.length) return;
  const { error } = await db.storage.from("videos").remove(paths);
  if (error) { console.error(`[consent] withdrew video ${videoId} but its files remain (the purge will take them): ${error.message}`); return; }
  await db.from("videos").update({ file_purged_at: new Date().toISOString(), storage_path: null, render_path: null }).eq("id", videoId);
}

const where = (area: ConsentVideo["area"]) => {
  const handle = (area?.instagram_handle ?? "").replace(/^@/, "");
  return `${area ? `the <b>${escapeHtml(areaLabel(area))}</b> channel` : "a channel"} of Assigned To Labor${handle ? ` (Instagram: @${escapeHtml(handle)})` : ""}`;
};
const PARENT_FOOTER = `You are receiving this because someone gave this address as their parent's or guardian's at <a href="${siteUrl}" style="color:#6b6b70">${siteUrl.replace(/^https?:\/\//, "")}</a>. If that is a mistake, ignore this email: nothing is shared without your agreement, we send one reminder at most, and the address is deleted with the request.`;

/** The email to the parent: the first one, and the one reminder. The only words in it that a visitor typed are the child's first name. */
export function parentEmail(to: string, video: Pick<ConsentVideo, "uploader_name" | "area">, token: string, reminder: boolean): Outgoing {
  const named = !!(video.uploader_name ?? "").trim();
  const child = escapeHtml(childName(video.uploader_name));
  const who = named ? `<b>${child}</b>` : "Your child";
  return {
    to,
    subject: reminder ? `A reminder: ${named ? childName(video.uploader_name) : "your child"} is waiting for your OK` : `${named ? childName(video.uploader_name) : "Your child"} needs your OK to share a video`,
    heading: reminder ? "Still waiting for your answer" : "Your permission is needed",
    paragraphs: [
      `${who} recorded a short video about their faith for ${where(video.area)}, a volunteer project that shares short videos of faith in Jesus Christ on social media.`,
      "Because they are under 18, <b>nothing is shared unless a parent or legal guardian agrees.</b> Please watch the video and tell us yes or no. It takes about a minute, and you do not need an account.",
      reminder
        ? `We asked a few days ago and have not heard. If we still have no answer ${EXPIRE_AFTER_DAYS} days after the first email, the video is withdrawn and deleted. This is the only reminder.`
        : `If you do nothing, the video is not shared, and after ${EXPIRE_AFTER_DAYS} days it is withdrawn and deleted.`,
    ],
    cta: { label: "Watch the video and decide", href: parentLink(token) },
    footer: PARENT_FOOTER,
  };
}
