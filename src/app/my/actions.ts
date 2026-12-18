"use server";

import { revalidatePath } from "next/cache";
import { getViewer, requireUser } from "@/lib/auth";
import { escapeHtml as esc, sendEmail, siteUrl } from "@/lib/email";
import { daysAgo, formatDay, goalDef, isUploadGoal, type UploadGoal } from "@/lib/goals";
import { createAdminClient } from "@/lib/supabase/admin";
import { cleanInstagramHandle } from "@/lib/release";
import { createClient } from "@/lib/supabase/server";
import { areaLabel } from "@/lib/types";

type Result = { ok: true; count: number } | { error: string };
type Done = { ok: true } | { error: string };

/** Move videos an anonymous session uploaded with this account's email address into the account. */
export async function claimUploads(): Promise<Result> {
  await requireUser("/my");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("claim_uploads");
  if (error) return { error: error.message };
  revalidatePath("/my");
  return { ok: true, count: Number(data ?? 0) };
}

export async function declineUploads(): Promise<Result> {
  await requireUser("/my");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("decline_uploads");
  if (error) return { error: error.message };
  revalidatePath("/my");
  return { ok: true, count: Number(data ?? 0) };
}

/**
 * Choose, change or remove (null) the upload goal. The profiles trigger restarts the
 * clock and clears the reminder bookkeeping whenever the goal changes.
 */
export async function setUploadGoal(goal: UploadGoal | null): Promise<Done> {
  const v = await requireUser("/my");
  if (goal !== null && !isUploadGoal(goal)) return { error: "Pick one of the goals." };
  if (goal && !v.email) return { error: "Add an email address to your account first, so the reminders have somewhere to go." };
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ upload_goal: goal }).eq("id", v.userId);
  if (error) return { error: error.message };
  revalidatePath("/my");
  return { ok: true };
}

/** Name and optional phone number (what a team lead sees, and how they can text). */
export async function saveProfile(form: FormData): Promise<Done> {
  const v = await requireUser("/my");
  const display_name = String(form.get("display_name") ?? "").trim().slice(0, 80) || null;
  const phone = String(form.get("phone") ?? "").trim().slice(0, 24) || null;
  if (phone && !/^\+?[\d\s().-]{6,24}$/.test(phone)) return { error: "That doesn't look like a phone number. Digits, spaces and a leading + are fine." };
  // Their own Instagram account (offered as a collaborator on their next upload) and whether a mention on the bulletin board emails them.
  const igRaw = String(form.get("instagram_handle") ?? "").trim();
  const instagram_handle = igRaw ? cleanInstagramHandle(igRaw) : null;
  if (igRaw && !instagram_handle) return { error: "That doesn't look like an Instagram username: letters, numbers, periods and underscores." };
  const mention_emails = form.get("mention_emails") === "on";
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ display_name, phone, instagram_handle, mention_emails }).eq("id", v.userId);
  if (error) return { error: error.message };
  revalidatePath("/my");
  revalidatePath("/my/profile");
  return { ok: true };
}

/* ───────────── the team's invite link (2026-12-18) ───────────── */

/**
 * A lead (or an admin) takes someone off the team. The invite link lets in anyone who
 * has it, so there has to be a way out. Through the session, so RLS decides who may.
 */
export async function removeTeamMember(areaId: string, userId: string): Promise<Done> {
  const v = await requireUser("/my");
  if (userId === v.userId) return { error: "To leave a team yourself, use the Teams page." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("area_members").delete().eq("area_id", areaId).eq("user_id", userId).select("user_id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "Only a lead of this team can do that." };
  revalidatePath("/my");
  return { ok: true };
}

/** A new invite link for the team, which ends every link shared before. Leads and admins (the database decides). */
export async function resetInviteLink(areaId: string): Promise<Done> {
  await requireUser("/my");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("reset_team_invite", { aid: areaId });
  if (error || !data) return { error: error?.message ?? "Could not reset the link." };
  revalidatePath("/my");
  return { ok: true };
}

/**
 * A lead (or an admin) sends a member a reminder email from the site: who it is from,
 * an optional line from them, when the member's last video was, and the recorder link.
 * At most one per member per team per day. Logged in `notifications` as goal_nudge.
 */
export async function nudgeMember(areaId: string, userId: string, noteRaw: string): Promise<Done> {
  const v = await requireUser("/my");
  if (!(v.isAdmin || v.managedAreaIds.includes(areaId))) return { error: "You don't lead that team." };
  if (userId === v.userId) return { error: "That's you." };
  const note = (noteRaw ?? "").trim().slice(0, 600);
  const db = createAdminClient();
  const [{ data: mem }, { data: leadRow }, { data: area }] = await Promise.all([
    db.from("area_members").select("user_id").eq("area_id", areaId).eq("user_id", userId).maybeSingle(),
    db.from("area_managers").select("user_id").eq("area_id", areaId).eq("user_id", userId).maybeSingle(),
    db.from("areas").select("name, language").eq("id", areaId).maybeSingle(),
  ]);
  if (!area) return { error: "Team not found." };
  if (!mem && !leadRow) return { error: "They are not on this team." };
  const { data: person } = await db.from("profiles").select("email, display_name, upload_goal").eq("id", userId).maybeSingle();
  const to = (person as { email: string | null } | null)?.email;
  if (!to) return { error: "They have no email address on file." };
  const dayAgo = new Date(Date.now() - 86400_000).toISOString();
  const { count } = await db.from("notifications").select("id", { count: "exact", head: true }).eq("kind", "goal_nudge").eq("recipient", to).eq("area_id", areaId).gte("sent_at", dayAgo);
  if (count) return { error: "A reminder already went to them from this team in the last day." };
  const { data: last } = await db.from("videos").select("created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  const team = areaLabel(area as { name: string; language: string });
  const from = v.profile.display_name ?? v.email ?? "Your team lead";
  const goal = goalDef((person as { upload_goal: string | null }).upload_goal);
  const lastAt = (last as { created_at: string } | null)?.created_at;
  const site = `<a href="${siteUrl}" style="color:#6b6b70">${siteUrl.replace(/^https?:\/\//, "")}</a>`;
  const paragraphs = [
    `${esc(from)}, who leads the ${esc(team)} team, sent you this reminder.`,
    ...(note ? [`&ldquo;${esc(note)}&rdquo;`] : []),
    lastAt ? `Your last video was ${daysAgo(new Date(lastAt))} (${formatDay(new Date(lastAt))}).` : "You have not sent a video yet.",
    ...(goal ? [`Your goal is ${goal.label.toLowerCase()}, ${goal.every}.`] : []),
    "Recording one takes about two minutes.",
  ];
  try {
    const id = await sendEmail({
      to, subject: `A reminder from the ${team} team`, heading: `${from} would love another video from you`, paragraphs,
      cta: { label: "Record a video", href: `${siteUrl}/upload` },
      footer: `You are receiving this because you are on the ${esc(team)} team at ${site}.`,
    });
    await db.from("notifications").insert({ kind: "goal_nudge", recipient: to, area_id: areaId, provider_id: id });
  } catch (e) {
    return { error: `Could not send: ${e instanceof Error ? e.message : String(e)}` };
  }
  return { ok: true };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const leads = (v: { isAdmin: boolean; managedAreaIds: string[] }, areaId: string) => v.isAdmin || v.managedAreaIds.includes(areaId);

/**
 * A team's running totals as of a day (2026-11-12): how many people asked to meet the
 * missionaries through the channel, how many were sent on, how many were baptized. Its
 * leads and admins; saving again for the same day corrects that day's figures.
 */
export async function saveImpact(areaId: string, form: FormData): Promise<Done> {
  const v = await requireUser("/my");
  if (!leads(v, areaId)) return { error: "Only the team's leads can update its figures." };
  const figures: Record<string, number | null> = {};
  for (const key of ["requests", "referrals", "baptisms"]) {
    const raw = String(form.get(key) ?? "").replace(/[,\s]/g, "");
    if (!raw) { figures[key] = null; continue; }
    if (!/^\d{1,8}$/.test(raw)) return { error: "The figures are whole numbers." };
    figures[key] = Number(raw);
  }
  if (Object.values(figures).every((x) => x === null)) return { error: "Fill in at least one figure." };
  const today = new Date().toISOString().slice(0, 10);
  const as_of = String(form.get("as_of") ?? "").trim() || today;
  // A day ahead is allowed: the lead's evening can be tomorrow in UTC.
  if (!DAY.test(as_of) || Number.isNaN(Date.parse(as_of)) || Date.parse(as_of) > Date.now() + 86400_000) return { error: "Pick a date that is not in the future." };
  const supabase = await createClient();
  const { error } = await supabase.from("team_impact_reports").upsert({ area_id: areaId, as_of, ...figures, source: "manual", created_by: v.userId }, { onConflict: "area_id,as_of" });
  if (error) return { error: error.message };
  revalidatePath("/my");
  revalidatePath("/admin");
  return { ok: true };
}

/** Add a story for the team (storyId null) or correct one. Its leads and admins. */
export async function saveStory(areaId: string, storyId: string | null, form: FormData): Promise<Done> {
  const v = await requireUser("/my");
  if (!leads(v, areaId)) return { error: "Only the team's leads can add stories." };
  const title = String(form.get("title") ?? "").trim().slice(0, 120);
  const body = String(form.get("body") ?? "").trim().slice(0, 4000);
  const happened_on = String(form.get("happened_on") ?? "").trim() || null;
  if (!title || !body) return { error: "A story needs a title and a few words." };
  if (happened_on && (!DAY.test(happened_on) || Number.isNaN(Date.parse(happened_on)))) return { error: "That date doesn't look right." };
  const supabase = await createClient();
  const { error } = storyId
    ? await supabase.from("team_stories").update({ title, body, happened_on, updated_at: new Date().toISOString() }).eq("id", storyId).eq("area_id", areaId)
    : await supabase.from("team_stories").insert({ area_id: areaId, title, body, happened_on, created_by: v.userId });
  if (error) return { error: error.message };
  revalidatePath("/my");
  revalidatePath("/admin");
  return { ok: true };
}

export async function deleteStory(areaId: string, storyId: string): Promise<Done> {
  const v = await requireUser("/my");
  if (!leads(v, areaId)) return { error: "Only the team's leads can remove stories." };
  const supabase = await createClient();
  const { error } = await supabase.from("team_stories").delete().eq("id", storyId).eq("area_id", areaId);
  if (error) return { error: error.message };
  revalidatePath("/my");
  revalidatePath("/admin");
  return { ok: true };
}

/**
 * "Remove my video" (2026-12-09, Travis). The database function decides (it must be the
 * caller's own video): one not yet posted is withdrawn at once, and its files are deleted
 * here; a posted one becomes a request the team's leads are emailed about, since only the
 * Instagram app can delete a Reel. An anonymous upload session may take back its own.
 */
export async function requestRemoval(videoId: string, reasonRaw: string): Promise<{ ok: true; outcome: "withdrawn" | "requested" | "nothing" } | { error: string }> {
  const v = await getViewer();
  if (!v) return { error: "Sign in again to do this." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("request_video_removal", { vid: videoId, reason: (reasonRaw ?? "").trim().slice(0, 500) || null });
  if (error) return { error: error.message };
  const outcome = data as "withdrawn" | "requested" | "nothing";
  if (outcome === "withdrawn") {
    // The files go now, not at the weekly purge: the person took their video back.
    const db = createAdminClient();
    const { data: row } = await db.from("videos").select("user_id, storage_path, render_path").eq("id", videoId).maybeSingle();
    const r = row as { user_id: string; storage_path: string | null; render_path: string | null } | null;
    const paths = r && r.user_id === v.userId ? [r.storage_path, r.render_path].filter((p): p is string => !!p) : [];
    if (paths.length) {
      const { error: rmErr } = await db.storage.from("videos").remove(paths);
      if (rmErr) console.error(`[my] withdrew video ${videoId} but its files remain (the purge will take them): ${rmErr.message}`);
      else await db.from("videos").update({ file_purged_at: new Date().toISOString(), storage_path: null, render_path: null }).eq("id", videoId);
    }
  }
  for (const p of ["/my/videos", "/my", "/review"]) revalidatePath(p);
  return { ok: true, outcome };
}

/* ───────────── the bulletin board (2026-12-09; called the team board until 2026-12-18) ───────────── */

const BOARD_MAX = 1500;
const BOARD_POSTS_PER_HOUR = 12;
const MENTION_EMAIL_GAP_MINUTES = 60;

/**
 * Write on a team's board. The row goes in through the caller's session, so the
 * database decides who may and stamps the author and the mentions (only a lead's post
 * mentions anyone, and only people on the team). Each person mentioned then gets one
 * email, unless they switched those off or had one from this team in the last hour.
 */
export async function postToBoard(areaId: string, bodyRaw: string, mentionIds: string[]): Promise<{ ok: true; note: string | null } | { error: string }> {
  const v = await requireUser("/my");
  const body = (bodyRaw ?? "").trim();
  if (!body) return { error: "Write something first." };
  if (body.length > BOARD_MAX) return { error: `That is ${body.length} characters; the board takes ${BOARD_MAX}.` };
  const ids = [...new Set((mentionIds ?? []).filter((x) => /^[0-9a-f-]{36}$/.test(x)))].slice(0, 20);
  const supabase = await createClient();
  const hourAgo = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await supabase.from("team_posts").select("id", { count: "exact", head: true }).eq("area_id", areaId).eq("author_id", v.userId).gte("created_at", hourAgo);
  if ((count ?? 0) >= BOARD_POSTS_PER_HOUR) return { error: "That is a lot of messages in an hour. Try again a little later." };
  const { data: row, error } = await supabase.from("team_posts").insert({ area_id: areaId, author_id: v.userId, body, mentions: ids }).select("id, author_name, mentions").single();
  if (error) return { error: /row-level security/i.test(error.message) ? "Only people on this team can write on its board." : error.message };
  revalidatePath("/my");
  const post = row as { id: string; author_name: string; mentions: string[] };
  if (!post.mentions.length) return { ok: true, note: null };

  // The emails. The service role reads the addresses; a lead already sees them in the lead's view.
  const db = createAdminClient();
  const [{ data: area }, { data: people }] = await Promise.all([
    db.from("areas").select("name, language").eq("id", areaId).maybeSingle(),
    db.from("profiles").select("id, email, display_name, mention_emails").in("id", post.mentions),
  ]);
  const team = area ? areaLabel(area as { name: string; language: string }) : "your";
  const site = `<a href="${siteUrl}" style="color:#6b6b70">${siteUrl.replace(/^https?:\/\//, "")}</a>`;
  const since = new Date(Date.now() - MENTION_EMAIL_GAP_MINUTES * 60_000).toISOString();
  const quoted = esc(body.length > 600 ? `${body.slice(0, 600)}…` : body).replace(/\n/g, "<br>");
  const sent: string[] = [], quiet: string[] = [];
  for (const p of (people ?? []) as { id: string; email: string | null; display_name: string | null; mention_emails: boolean }[]) {
    const who = p.display_name ?? "They";
    if (!p.email || !p.mention_emails) { quiet.push(who); continue; }
    const { count: recent } = await db.from("notifications").select("id", { count: "exact", head: true }).eq("kind", "board_mention").eq("recipient", p.email).eq("area_id", areaId).gte("sent_at", since);
    if (recent) { quiet.push(who); continue; }
    try {
      const id = await sendEmail({
        to: p.email, subject: `${post.author_name} mentioned you on the ${team} bulletin board`, heading: `${post.author_name} mentioned you`,
        paragraphs: [`On the ${esc(team)} team's bulletin board:`, `&ldquo;${quoted}&rdquo;`],
        cta: { label: "Open the bulletin board", href: `${siteUrl}/my#board-${areaId}` },
        footer: `You are receiving this because you are on the ${esc(team)} team at ${site}. To stop emails about mentions, untick the box under <a href="${siteUrl}/my/profile" style="color:#6b6b70">Your details</a>.`,
      });
      await db.from("notifications").insert({ kind: "board_mention", recipient: p.email, area_id: areaId, provider_id: id });
      sent.push(who);
    } catch (e) {
      console.error(`[board] mention email to ${p.id} failed: ${e instanceof Error ? e.message : String(e)}`);
      quiet.push(who);
    }
  }
  const note = [sent.length ? `Emailed ${sent.join(", ")}.` : "", quiet.length ? `${quiet.join(", ")} will see it on the board (no email: switched off, or one went out in the last hour).` : ""].filter(Boolean).join(" ");
  return { ok: true, note: note || null };
}

/** Remove a message: its author, or a lead of the team (RLS decides). */
export async function deleteBoardPost(areaId: string, postId: string): Promise<Done> {
  await requireUser("/my");
  const supabase = await createClient();
  const { data, error } = await supabase.from("team_posts").delete().eq("id", postId).eq("area_id", areaId).select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "You can't remove that message, or it is already gone." };
  revalidatePath("/my");
  return { ok: true };
}

/** Pin or unpin a message: leads of the team (RLS decides; the words cannot change). */
export async function pinBoardPost(areaId: string, postId: string, pinned: boolean): Promise<Done> {
  const v = await requireUser("/my");
  if (!leads(v, areaId)) return { error: "Only the team's leads can pin a message." };
  const supabase = await createClient();
  const { error } = await supabase.from("team_posts").update({ pinned: !!pinned }).eq("id", postId).eq("area_id", areaId);
  if (error) return { error: error.message };
  revalidatePath("/my");
  return { ok: true };
}
