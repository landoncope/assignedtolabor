export type Role = "member" | "admin";
export type VideoStatus = "pending" | "approved" | "rejected" | "posted";

export type Profile = {
  id: string;
  email: string | null;
  display_name: string | null;
  role: Role;
  is_anonymous: boolean;
  /** Optional, typed by the person so their team lead can text them (2026-10-30). */
  phone: string | null;
  /** The upload goal and its clock; see src/lib/goals.ts. */
  upload_goal: UploadGoal | null;
  upload_goal_set_at: string | null;
  goal_reminded_for: string | null;
  /** Their own Instagram username, remembered for "collaborate with my account" at upload (2026-12-09). */
  instagram_handle: string | null;
  /** The release they agreed to (src/lib/release.ts) and when; null = not asked yet. */
  release_version: string | null;
  release_accepted_at: string | null;
  /** An email when a lead @s them on the bulletin board. */
  mention_emails: boolean;
  created_at: string;
};

export type Area = {
  id: string;
  name: string;
  language: string;
  instagram_handle: string | null;
  /** Set while the team's Instagram account is connected for posting (the token itself is never readable here). */
  instagram_user_id: string | null;
  instagram_connected_at: string | null;
  /** Instagram rejected the token and the connection was forgotten (2026-10-30); cleared by the next Connect. */
  instagram_lost_at: string | null;
  instagram_lost_reason: string | null;
  instagram_lost_notified_at: string | null;
  /** Usernames invited as collaborators on every one-tap post (2026-11-01); the lead can change them per post. */
  instagram_collaborators: string[];
  /** The team's page on this site, assignedtolabor.org/<slug>, and the form it shows (2026-11-12). See src/lib/team-page.ts. */
  slug: string | null;
  referral_form_url: string | null;
  referral_form_title: string | null;
  is_active: boolean;
  sort_order: number;
  created_at: string;
};

import type { Cue, Word } from "@/lib/caption-cues";
import type { CaptureMeta } from "@/lib/capture-meta";
import type { UploadGoal } from "@/lib/goals";

export type Script = { hook: string | null; body: string | null; cta: string | null };

export type Video = {
  id: string;
  user_id: string;
  area_id: string | null;
  language: string | null;
  storage_path: string | null;
  file_name: string | null;
  file_size: number | null;
  mime_type: string | null;
  duration_seconds: number | null;
  thumbnail: string | null;
  script: Script | null;
  uploader_name: string | null;
  uploader_note: string | null;
  status: VideoStatus;
  rejection_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  posted_by: string | null;
  posted_at: string | null;
  post_url: string | null;
  file_purged_at: string | null;
  capture_meta: CaptureMeta | null;
  /** One-tap Instagram publishing (null = never requested). See src/lib/instagram-publish.ts. */
  publish_state: PublishState | null;
  publish_requested_at: string | null;
  publish_requested_by: string | null;
  publish_container_id: string | null;
  publish_attempts: number;
  publish_error: string | null;
  post_caption: string | null;
  post_media_id: string | null;
  /** Collaborator invites sent with the post (usernames), if any. */
  post_collaborators: string[] | null;
  /** AI-suggested caption (null = not done yet). See src/lib/captions.ts. */
  transcript: string | null;
  transcript_language: string | null;
  transcript_confidence: number | null;
  ai_caption: string | null;
  ai_summary: string | null;
  caption_state: CaptionState | null;
  caption_attempts: number;
  caption_error: string | null;
  captioned_at: string | null;
  /** Captions drawn into the posted video (2026-11-01). See src/lib/caption-cues.ts and src/lib/render.ts. */
  transcript_words: Word[] | null;
  caption_cues: Cue[] | null;
  captions_on: boolean;
  headline: string | null;
  ai_headline: string | null;
  render_state: RenderState | null;
  render_path: string | null;
  render_key: string | null;
  render_error: string | null;
  render_attempts: number;
  render_started_at: string | null;
  render_meta: RenderMeta | null;
  /** The uploader's own Instagram username, when they asked to be a collaborator on the post (2026-12-09). */
  uploader_instagram: string | null;
  /** The release that covers this upload (src/lib/release.ts); null for uploads made before it was asked. */
  release_version: string | null;
  release_accepted_at: string | null;
  /** "Remove my video" (2026-12-09): asked by the uploader; `removed_at` = withdrawn, or a lead recorded the post is gone. */
  removal_requested_at: string | null;
  removal_reason: string | null;
  removal_notified_at: string | null;
  removed_at: string | null;
  removed_by: string | null;
  /**
   * Age and a parent's permission (2026-12-18). `minor`: the uploader declared a birth date of 13 to 17
   * (or a lead raised the question); such a video cannot be approved or posted until `parent_consent`
   * is "signed". The birth date itself and the parent's address are in tables no browser reads.
   */
  minor: boolean;
  age_declared_at: string | null;
  parent_consent: ParentConsent | null;
  parent_asked_at: string | null;
  parent_signed_name: string | null;
  parent_signed_at: string | null;
  parent_notified_state: string | null;
  /** The AI lead's recommendation (src/lib/ai-review.ts); it decides nothing. */
  ai_review: AiReview | null;
  ai_review_state: "done" | "failed" | "skipped" | null;
  ai_review_error: string | null;
  ai_reviewed_at: string | null;
  created_at: string;
};
/** needed: no parent has been emailed yet · sent: waiting for their answer · signed · declined · expired (nobody answered in 14 days). */
export type ParentConsent = "needed" | "sent" | "signed" | "declined" | "expired";
/** A minor's video that no parent has signed for: it waits, and nobody can approve or post it. */
export function waitingForParent(v: Pick<Video, "minor" | "parent_consent">): boolean {
  return v.minor && v.parent_consent !== "signed";
}
export type AiVerdict = "post" | "person" | "no";
export type AiCheck = "ok" | "concern" | "unknown";
/** What the AI lead said about one video. `saw` = how many frames of the picture it was shown. */
export type AiReview = { verdict: AiVerdict; reason: string; concerns: string[]; checks: Record<string, AiCheck>; model: string; saw: number; criteria: string };
export type PublishState = "queued" | "processing" | "published" | "failed";
export type RenderState = "queued" | "rendering" | "done" | "failed" | "skipped";
export type RenderMeta = {
  cues: number; headline: boolean; width: number; height: number; seconds: number | null; bytes: number; encodeMs: number; videoCopied: boolean; loudness: { input: number | null; target: number } | null; font: string; note?: string;
  /** Since 2026-12-18: what the file was (to read a slow render by) and how the encode was chosen (renderPlan in src/lib/render.ts). */
  /** `fetchMs`: how long the one download of the source took; null when it was read through the link (too large for /tmp, or the download failed). */
  source?: { width: number; height: number; fps: number | null; codec: string | null; fetchMs?: number | null };
  plan?: { preset: string; work: number; why: string };
};
export type CaptionState = "done" | "failed" | "skipped";

export type AreaSummary = Pick<Area, "id" | "name" | "language" | "instagram_handle" | "instagram_user_id" | "instagram_connected_at" | "instagram_lost_at" | "instagram_lost_reason" | "instagram_collaborators" | "slug" | "referral_form_url">;
/** The columns a page selects for a video's team. */
export const AREA_SUMMARY_COLS = "id, name, language, instagram_handle, instagram_user_id, instagram_connected_at, instagram_lost_at, instagram_lost_reason, instagram_collaborators, slug, referral_form_url";
export type VideoWithArea = Video & { area: AreaSummary | null };

export type ApplicationKind = "start" | "join";
export type ApplicationStatus = "pending" | "approved" | "declined";
/** A request to join a team (kind join) or to start one and lead it (kind start). */
export type TeamApplication = {
  id: string;
  user_id: string;
  kind: ApplicationKind;
  area_id: string | null;
  team_name: string | null;
  language: string | null;
  region: string | null;
  instagram_handle: string | null;
  note: string | null;
  /** Join requests only: the applicant would like to lead the team (an admin decides). */
  wants_lead: boolean;
  status: ApplicationStatus;
  decided_by: string | null;
  decided_at: string | null;
  decision_note: string | null;
  notified_at: string | null;
  outcome_notified_at: string | null;
  created_at: string;
};
/** A team's running totals as of a day (team_impact_reports); typed in by its leads or an admin for now. */
export type ImpactReport = { id: string; area_id: string; as_of: string; requests: number | null; referrals: number | null; baptisms: number | null; source: string; created_at: string };
/** A message on a team's board (team_posts). `mentions` are the user ids a lead @-ed. */
export type TeamPost = { id: string; area_id: string; author_id: string | null; author_name: string; author_is_lead: boolean; body: string; mentions: string[]; pinned: boolean; created_at: string };
/** A short story for the team about someone the channel reached (team_stories). */
export type TeamStory = { id: string; area_id: string; title: string; body: string; happened_on: string | null; created_at: string };

export const APPLICATION_STATUS_LABEL: Record<ApplicationStatus, string> = { pending: "Waiting for a decision", approved: "Approved", declined: "Declined" };

export function areaLabel(a: Pick<Area, "name" | "language"> | null | undefined): string {
  if (!a) return "No team";
  return a.name === a.language ? a.name : `${a.name} · ${a.language}`;
}

export const STATUS_LABEL: Record<VideoStatus, string> = {
  pending: "Awaiting review",
  approved: "Approved, ready to post",
  rejected: "Not selected",
  posted: "Posted",
};
