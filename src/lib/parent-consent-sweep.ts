import type { SupabaseClient } from "@supabase/supabase-js";
import { escapeHtml as esc, siteUrl, type Outgoing } from "@/lib/email";
import {
  CONSENT_COLS, CONSENT_VIDEO_COLS, deleteVideoFiles, EXPIRE_AFTER_DAYS, hashToken, maskEmail, parentEmail, REMIND_AFTER_DAYS, tokenFor,
  type ConsentRow, type ConsentVideo,
} from "@/lib/parent-consent";
import { areaLabel } from "@/lib/types";

/**
 * The timed half of parental consent (2026-12-18), run by the notification sweep
 * (/api/cron/notify, every 5 minutes):
 *   0. a waiting video a lead did not select keeps no parent's address and no working link;
 *   1. one reminder to a parent who has not answered three days after the first email;
 *   2. a video nobody answered for in 14 days (or whose uploader never gave a parent's
 *      email in 14 days) is withdrawn and its file deleted;
 *   3. the uploader hears what happened: a parent agreed, said no, nobody answered, or a
 *      team lead thinks they are under 18 and a parent's email is needed.
 * `only` restricts all three to those videos (tests on a local build read the live
 * database). With `dry` nothing is sent or changed; the plan says what would be.
 */
export type Deliver = (kind: string, m: Outgoing, refs: { video_id?: string; area_id?: string | null; logAs?: string }, mark: () => Promise<void>) => Promise<void>;
type Plan = { kind: string; to: string; subject: string }[];

const DAY = 86400_000;
const CONTACT = "landoncope@gmail.com";
const site = `<a href="${siteUrl}" style="color:#6b6b70">${siteUrl.replace(/^https?:\/\//, "")}</a>`;
const FOOTER = `You are receiving this because you sent a video to ${site} and it needed a parent's permission.`;

export async function sweepConsent(db: SupabaseClient, opts: { dry: boolean; only: string[] | null; deliver: Deliver; plan: Plan }): Promise<void> {
  const { dry, only, deliver, plan } = opts;
  const now = Date.now();

  // 0. A waiting video that left the queue another way (a lead did not select it) leaves no
  //    parent's address and no working link behind; should a lead move it back to review,
  //    the uploader asks again from My videos.
  let oq = db.from("video_consents").select("video_id").in("status", ["needed", "sent"]).not("parent_email", "is", null).limit(200);
  if (only) oq = oq.in("video_id", only);
  const { data: openRows } = await oq;
  const openIds = ((openRows ?? []) as { video_id: string }[]).map((c) => c.video_id);
  if (openIds.length) {
    const { data: goneRows } = await db.from("videos").select("id").in("id", openIds).eq("status", "rejected");
    const gone = ((goneRows ?? []) as { id: string }[]).map((v) => v.id);
    if (gone.length && !dry) {
      await db.from("video_consents").update({ status: "needed", parent_email: null, parent_name: null, token_nonce: null, token_hash: null, sends: 0, first_sent_at: null, sent_at: null, reminded_at: null }).in("video_id", gone);
      await db.from("videos").update({ parent_consent: "needed", parent_asked_at: null }).in("id", gone).eq("minor", true).eq("parent_consent", "sent");
    }
  }

  // 1. The reminder to the parent.
  let rq = db.from("video_consents").select(CONSENT_COLS).eq("status", "sent").is("reminded_at", null).not("parent_email", "is", null)
    .lt("first_sent_at", new Date(now - REMIND_AFTER_DAYS * DAY).toISOString()).limit(100);
  if (only) rq = rq.in("video_id", only);
  const { data: toRemind } = await rq;
  const remind = (toRemind ?? []) as ConsentRow[];
  if (remind.length) {
    const { data: vids } = await db.from("videos").select(`${CONSENT_VIDEO_COLS}, area_id`).in("id", remind.map((c) => c.video_id));
    const byId = new Map(((vids ?? []) as unknown as (ConsentVideo & { area_id: string | null })[]).map((v) => [v.id, v]));
    for (const c of remind) {
      const v = byId.get(c.video_id);
      if (!v || v.status !== "pending" || !v.minor || v.parent_consent !== "sent" || !c.parent_email || !c.token_nonce) continue;
      const token = tokenFor(v.id, c.token_nonce);
      if (hashToken(token) !== c.token_hash) { console.error(`[consent] video ${v.id}: the stored link no longer matches (server secret changed?); no reminder sent`); continue; }
      await deliver("parent_reminder", parentEmail(c.parent_email, v, token, true), { video_id: v.id, area_id: v.area_id, logAs: maskEmail(c.parent_email) ?? "a parent" },
        async () => { await db.from("video_consents").update({ reminded_at: new Date().toISOString() }).eq("video_id", v.id); });
    }
  }

  // 2. Nobody answered: withdrawn EXPIRE_AFTER_DAYS after the first email, or after the
  //    upload (or a lead's "looks under 18") when no parent's email was ever given.
  let wq = db.from("videos").select("id, created_at").eq("minor", true).eq("status", "pending").in("parent_consent", ["needed", "sent"])
    .lt("created_at", new Date(now - EXPIRE_AFTER_DAYS * DAY).toISOString()).limit(200);
  if (only) wq = wq.in("id", only);
  const { data: old } = await wq;
  const candidates = (old ?? []) as { id: string; created_at: string }[];
  if (candidates.length) {
    const { data: cons } = await db.from("video_consents").select("video_id, first_sent_at, flagged_at").in("video_id", candidates.map((v) => v.id));
    const byVideo = new Map(((cons ?? []) as { video_id: string; first_sent_at: string | null; flagged_at: string | null }[]).map((c) => [c.video_id, c]));
    for (const v of candidates) {
      const c = byVideo.get(v.id);
      const since = new Date(c?.first_sent_at ?? c?.flagged_at ?? v.created_at).getTime();
      if (now - since < EXPIRE_AFTER_DAYS * DAY) continue;
      if (dry) { plan.push({ kind: "parent_expire", to: `video ${v.id}`, subject: `withdraw: no parent's permission in ${EXPIRE_AFTER_DAYS} days` }); continue; }
      const { data: done, error } = await db.rpc("consent_expire", { vid: v.id });
      if (error) { console.error(`[consent] expire ${v.id}: ${error.message}`); continue; }
      if (done) { plan.push({ kind: "parent_expire", to: `video ${v.id}`, subject: "withdrawn" }); await deleteVideoFiles(db, v.id); }
    }
  }

  // 3. The uploader hears. `parent_notified_state` is the last thing they were told.
  let tq = db.from("videos")
    .select("id, area_id, status, parent_consent, parent_notified_state, parent_signed_name, area:areas(name, language), profile:profiles!videos_user_id_fkey(email, is_anonymous)")
    .eq("minor", true).not("parent_consent", "is", null).order("created_at", { ascending: false }).limit(500);
  if (only) tq = tq.in("id", only);
  const { data: told } = await tq;
  type Row = { id: string; area_id: string | null; status: string; parent_consent: string; parent_notified_state: string | null; parent_signed_name: string | null; area: { name: string; language: string } | null; profile: { email: string | null; is_anonymous: boolean } | null };
  const rows = ((told ?? []) as unknown as Row[]).filter((r) => r.parent_notified_state !== r.parent_consent);
  const open = rows.filter((r) => (r.parent_consent === "needed" || r.parent_consent === "sent") && !r.parent_notified_state && r.status === "pending");
  const flagged = new Set<string>();
  if (open.length) {
    const { data: fl } = await db.from("video_consents").select("video_id").in("video_id", open.map((r) => r.id)).not("flagged_at", "is", null);
    for (const f of (fl ?? []) as { video_id: string }[]) flagged.add(f.video_id);
  }
  for (const r of rows) {
    const state = r.parent_consent === "signed" || r.parent_consent === "declined" || r.parent_consent === "expired" ? r.parent_consent : flagged.has(r.id) ? "flagged" : null;
    if (!state || r.parent_notified_state === state) continue;
    const mark = async () => { await db.from("videos").update({ parent_notified_state: state }).eq("id", r.id); };
    const email = r.profile?.email;
    if (!email || r.profile?.is_anonymous) { if (!dry) await mark(); continue; }
    const team = esc(areaLabel(r.area));
    const m: Outgoing = state === "signed"
      ? { to: email, subject: "Your parent said yes", heading: "Your parent agreed",
          paragraphs: [`${r.parent_signed_name ? `<b>${esc(r.parent_signed_name)}</b>` : "Your parent or guardian"} gave permission for your video.`, `It is now with the ${team} team, who decide whether to share it. We email you when they do.`],
          cta: { label: "See my videos", href: `${siteUrl}/my/videos` } }
      : state === "declined"
        ? { to: email, subject: "About the video you sent", heading: "Your video was withdrawn",
            paragraphs: ["A parent or guardian did not give permission for your video (or took it back), so it will not be shared, and its file has been deleted.", "You are welcome to talk it over with them and record another."],
            cta: { label: "See my videos", href: `${siteUrl}/my/videos` } }
        : state === "expired"
          ? { to: email, subject: "About the video you sent", heading: "Your video was withdrawn",
              paragraphs: [`We did not hear from a parent or guardian within ${EXPIRE_AFTER_DAYS} days, so your video was withdrawn and its file deleted.`, "You are welcome to record another and ask them again: sitting with them while they open our email is the quickest way."],
              cta: { label: "Record another", href: `${siteUrl}/upload` } }
          : { to: email, subject: "Your video needs a parent's OK", heading: "A parent's OK is needed",
              paragraphs: [
                `The ${team} team's lead thinks you may be under 18. If you are, a parent or guardian has to say yes before your video can be shared.`,
                "Open My videos and give us their email. We send them a link to watch your video and agree; it takes them about a minute.",
                `If nobody answers within ${EXPIRE_AFTER_DAYS} days the video is withdrawn. If you are 18 or older, write to ${CONTACT} and we will put it back in review.`,
              ],
              cta: { label: "Open My videos", href: `${siteUrl}/my/videos` } };
    await deliver(`parent_${state}`, { ...m, footer: FOOTER }, { video_id: r.id, area_id: r.area_id }, mark);
  }
}
