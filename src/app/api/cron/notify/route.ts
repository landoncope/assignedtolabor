import { NextResponse, type NextRequest } from "next/server";
import { escapeHtml as esc, sendEmail, siteUrl, type Outgoing } from "@/lib/email";
import { daysAgo, formatDay, goalStatus, reminderDue } from "@/lib/goals";
import { IMPACT_COLS, impactSentence } from "@/lib/impact";
import { sweepConsent } from "@/lib/parent-consent-sweep";
import { createAdminClient } from "@/lib/supabase/admin";
import { areaLabel, type ImpactReport } from "@/lib/types";

/**
 * Notification sweep (Vercel cron, every 5 minutes, bearer CRON_SECRET).
 *  1. Managers of an area get one email listing new pending videos (admins if the
 *     area has no managers or the video has no area).
 *  2. Uploaders with a confirmed email hear when a video is posted or not selected.
 *  3. People made a manager, or invited by email, are told.
 *  4. Team requests: the people who decide (leads for join requests, admins for
 *     new-team proposals) get one email per sweep; applicants hear the outcome.
 *  5. Team lead applications: admins hear when one is complete (answers plus video);
 *     the applicant hears the decision. (The "part 2" email is sent at once by the
 *     application itself, not here.)
 *  6. Upload goals (2026-10-30): a reminder shortly before the next video is due, one
 *     per due date; the due date moves with every upload (src/lib/goals.ts).
 *  7. A team whose Instagram token was rejected (2026-10-30): its leads (admins when it
 *     has none) are told once to connect again.
 *  8. "Remove my video" (2026-12-09): the leads of the team hear that an uploader asked
 *     for a post to be taken down; the uploader hears when a lead records it is down.
 *  9. A parent's permission for a minor's video (2026-12-18, src/lib/parent-consent-sweep.ts):
 *     one reminder to the parent after three days, the video withdrawn after fourteen
 *     with no answer, and the uploader told what happened. A video waiting for a parent
 *     is not in the leads' new-video email (1.) until the parent has signed.
 *     `?only=<video ids>` runs just this part, for those videos (tests on a local build).
 * 10. Invite links (2026-12-18): the leads of a team hear who joined through its link,
 *     at most one email per lead per DIGEST_MIN_MINUTES.
 * Paragraphs are HTML, so everything a person typed goes through escapeHtml (`esc`).
 * Each item is marked as notified only after its email is accepted by Resend, so a
 * failed send is retried on the next run. `?dry=1` returns the plan without sending.
 */
const DIGEST_MIN_MINUTES = 30;
// The default footer says "because of your role". These go to people who have none.
const site = `<a href="${siteUrl}" style="color:#6b6b70">${siteUrl.replace(/^https?:\/\//, "")}</a>`;
const FOOTER_UPLOADER = `You are receiving this because you sent a video to ${site} and asked to hear what became of it.`;
const FOOTER_TEAM_REQUEST = `You are receiving this because you asked to join or start a team at ${site}.`;
const FOOTER_LEAD_APPLICANT = `You are receiving this because you applied to lead a team at ${site}.`;
const FOOTER_GOAL = `You are receiving this because you set an upload goal at ${site}. Change or remove it on <a href="${siteUrl}/my" style="color:#6b6b70">your dashboard</a>.`;

export async function GET(request: NextRequest) {
  const auth = request.headers.get("authorization") ?? "";
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const dry = request.nextUrl.searchParams.get("dry") === "1";
  const onlyParam = request.nextUrl.searchParams.get("only");
  const only = onlyParam === null ? null : onlyParam.split(",").map((x) => x.trim()).filter((x) => /^[0-9a-f-]{36}$/.test(x));
  const db = createAdminClient();
  const plan: { kind: string; to: string; subject: string }[] = [];
  const failures: string[] = [];

  // `logAs`: what the log keeps instead of the address (a parent's is kept masked).
  async function deliver(kind: string, m: Outgoing, refs: { video_id?: string; area_id?: string | null; logAs?: string }, mark: () => Promise<void>) {
    plan.push({ kind, to: refs.logAs ?? m.to, subject: m.subject });
    if (dry) return;
    try {
      const id = await sendEmail(m);
      await db.from("notifications").insert({ kind, recipient: refs.logAs ?? m.to, video_id: refs.video_id ?? null, area_id: refs.area_id ?? null, provider_id: id });
      await mark();
    } catch (e) {
      failures.push(`${kind} -> ${m.to}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  // A run for named videos is the parental-consent part alone (see 9. above).
  if (only) {
    await sweepConsent(db, { dry, only, deliver, plan });
    return NextResponse.json({ ok: failures.length === 0, dry, only, planned: plan.length, plan, failures });
  }

  type Person = { id: string; email: string | null };
  const { data: adminRows } = await db.from("profiles").select("id, email").eq("role", "admin").not("email", "is", null);
  const admins = (adminRows ?? []) as Person[];

  // 1. New videos, grouped per recipient.
  const { data: fresh } = await db
    .from("videos")
    .select("id, area_id, uploader_name, created_at, area:areas(id, name, language)")
    .is("managers_notified_at", null)
    .eq("status", "pending")
    // A minor's video is news for the leads once a parent has signed, not before (2026-12-18);
    // the week then counts from the signature.
    .or("minor.eq.false,parent_consent.eq.signed")
    .or(`created_at.gte.${new Date(Date.now() - 7 * 86400_000).toISOString()},parent_signed_at.gte.${new Date(Date.now() - 7 * 86400_000).toISOString()}`)
    .order("created_at");
  type Fresh = { id: string; area_id: string | null; uploader_name: string | null; created_at: string; area: { id: string; name: string; language: string } | null };
  // During a rush (100 uploads in an hour) a digest every sweep is noise and burns the
  // email quota that sign-in links share. A recipient gets at most one new-videos digest
  // per DIGEST_MIN_MINUTES; their videos stay pending and ride the next one.
  const since = new Date(Date.now() - DIGEST_MIN_MINUTES * 60_000).toISOString();
  const { data: recentDigests } = await db.from("notifications").select("recipient").eq("kind", "new_videos").gte("sent_at", since);
  const throttled = new Set(((recentDigests ?? []) as { recipient: string }[]).map((n) => n.recipient));
  const deferred = new Set<string>();
  const byRecipient = new Map<string, Fresh[]>();
  for (const v of (fresh ?? []) as unknown as Fresh[]) {
    let recipients: Person[] = [];
    if (v.area_id) {
      const { data: mgrs } = await db.from("area_managers").select("profile:profiles(id, email)").eq("area_id", v.area_id);
      recipients = ((mgrs ?? []) as unknown as { profile: Person | null }[]).map((m) => m.profile).filter((p): p is Person => !!p?.email);
    }
    if (recipients.length === 0) recipients = admins;
    if (recipients.some((p) => throttled.has(p.email!))) { deferred.add(v.id); continue; }
    for (const p of recipients) byRecipient.set(p.email!, [...(byRecipient.get(p.email!) ?? []), v]);
  }
  for (const [to, vids] of byRecipient) {
    const lines = vids.map((v) => `<b>${esc(areaLabel(v.area))}</b> from ${esc(v.uploader_name ?? "Anonymous")}`);
    await deliver(
      "new_videos",
      {
        to,
        subject: vids.length === 1 ? "A new video is waiting for review" : `${vids.length} new videos are waiting for review`,
        heading: vids.length === 1 ? "A new video is waiting" : `${vids.length} new videos are waiting`,
        paragraphs: [`Sent to your team${vids.length === 1 ? "" : "s"}:`, lines.join("<br>")],
        cta: { label: "Open the review queue", href: `${siteUrl}/review` },
      },
      { video_id: vids.length === 1 ? vids[0].id : undefined, area_id: vids.length === 1 ? vids[0].area_id : undefined },
      async () => { await db.from("videos").update({ managers_notified_at: new Date().toISOString() }).in("id", vids.map((v) => v.id)); },
    );
  }
  // Videos whose email went out earlier this run for another recipient, or with nobody to tell: mark so they never loop.
  if (!dry && fresh?.length) {
    const told = new Set([...byRecipient.values()].flat().map((v) => v.id));
    const untold = (fresh as unknown as Fresh[]).filter((v) => !told.has(v.id) && !deferred.has(v.id)).map((v) => v.id);
    if (untold.length) await db.from("videos").update({ managers_notified_at: new Date().toISOString() }).in("id", untold);
  }

  // 2. Outcomes for uploaders with a confirmed email.
  const { data: outcomes } = await db
    .from("videos")
    .select("id, status, post_url, rejection_note, uploader_notified_status, post_collaborators, uploader_instagram, removal_requested_at, area:areas(name, language), profile:profiles!videos_user_id_fkey(email, is_anonymous)")
    .in("status", ["posted", "rejected"])
    // only the ones not yet told about their current status, so the 200 are never used up by old rows
    .or("uploader_notified_status.is.null,and(status.eq.posted,uploader_notified_status.neq.posted),and(status.eq.rejected,uploader_notified_status.neq.rejected)")
    .limit(200);
  type Outcome = { id: string; status: "posted" | "rejected"; post_url: string | null; rejection_note: string | null; uploader_notified_status: string | null; post_collaborators: string[] | null; uploader_instagram: string | null; removal_requested_at: string | null; area: { name: string; language: string } | null; profile: { email: string | null; is_anonymous: boolean } | null };
  for (const v of (outcomes ?? []) as unknown as Outcome[]) {
    if (v.uploader_notified_status === v.status) continue;
    const email = v.profile?.email;
    if (!email || v.profile?.is_anonymous) {
      if (!dry) await db.from("videos").update({ uploader_notified_status: v.status }).eq("id", v.id);
      continue;
    }
    const m: Outgoing = v.status === "posted"
      ? { to: email, subject: "Your video has been shared", heading: "Your video is out in the world",
          paragraphs: [
            `The ${esc(areaLabel(v.area))} team posted your video.`,
            ...(v.post_url && /^https?:\/\//i.test(v.post_url) ? [`<a href="${esc(v.post_url)}">See the post</a>`] : []),
            // They asked to be a collaborator at upload, and the post went out with the invite (2026-12-09).
            ...(v.uploader_instagram && (v.post_collaborators ?? []).includes(v.uploader_instagram) ? [`Instagram has sent <b>@${esc(v.uploader_instagram)}</b> an invitation to be a collaborator. Accept it in the Instagram app (look under notifications) and the Reel shows on your profile too.`] : []),
            "If you ever want it taken down, ask from My videos.",
          ],
          cta: { label: "See my videos", href: `${siteUrl}/my/videos` } }
      : { to: email, subject: "About the video you shared", heading: "Thank you for sharing your video",
          paragraphs: [`The ${esc(areaLabel(v.area))} team decided not to post this one.`, ...(v.rejection_note ? [`Their note: ${esc(v.rejection_note)}`] : []), "You are always welcome to record another."],
          cta: { label: "Record another", href: `${siteUrl}/upload` } };
    await deliver("outcome", { ...m, footer: FOOTER_UPLOADER }, { video_id: v.id }, async () => { await db.from("videos").update({ uploader_notified_status: v.status }).eq("id", v.id); });
  }

  // 3. New managers and invites.
  const { data: added } = await db.from("area_managers").select("area_id, user_id, area:areas(name, language), profile:profiles(email)").is("notified_at", null);
  type Added = { area_id: string; user_id: string; area: { name: string; language: string } | null; profile: { email: string | null } | null };
  for (const a of (added ?? []) as unknown as Added[]) {
    const mark = async () => { await db.from("area_managers").update({ notified_at: new Date().toISOString() }).eq("area_id", a.area_id).eq("user_id", a.user_id); };
    if (!a.profile?.email) { if (!dry) await mark(); continue; }
    await deliver("manager_added", {
      to: a.profile.email, subject: `You are now a lead for ${areaLabel(a.area)}`, heading: `You are now a lead for ${areaLabel(a.area)}`,
      paragraphs: ["Videos sent to this team will show up in your review queue, and you will get an email when new ones arrive. People who ask to join the team wait for you under Requests."],
      cta: { label: "Open the review queue", href: `${siteUrl}/review` },
    }, { area_id: a.area_id }, mark);
  }
  const { data: invites } = await db.from("manager_invites").select("email, area_id, area:areas(name, language)").is("notified_at", null);
  type Invite = { email: string; area_id: string; area: { name: string; language: string } | null };
  for (const i of (invites ?? []) as unknown as Invite[]) {
    await deliver("manager_invited", {
      to: i.email, subject: `You have been invited to lead ${areaLabel(i.area)}`, heading: "You have been invited to be a team lead",
      paragraphs: [`Sign in with this email address (${esc(i.email)}) and the ${esc(areaLabel(i.area))} review queue will be waiting for you.`],
      cta: { label: "Sign in", href: `${siteUrl}/login` },
    }, { area_id: i.area_id }, async () => { await db.from("manager_invites").update({ notified_at: new Date().toISOString() }).eq("email", i.email).eq("area_id", i.area_id); });
  }

  // 4. Team requests, grouped per decider.
  const { data: newApps } = await db
    .from("team_applications")
    .select("id, kind, area_id, team_name, language, region, note, wants_lead, area:areas(name, language), profile:profiles!team_applications_user_id_fkey(email, display_name)")
    .eq("status", "pending")
    .is("notified_at", null)
    .order("created_at");
  type NewApp = { id: string; kind: "start" | "join"; area_id: string | null; team_name: string | null; language: string | null; region: string | null; note: string | null; wants_lead: boolean; area: { name: string; language: string } | null; profile: { email: string | null; display_name: string | null } | null };
  const who = (p: NewApp["profile"]) => (p?.display_name ? `${p.display_name} (${p.email ?? "no email"})` : p?.email ?? "Someone");
  const appsByRecipient = new Map<string, NewApp[]>();
  for (const a of (newApps ?? []) as unknown as NewApp[]) {
    let recipients: Person[] = [];
    if (a.kind === "join" && a.area_id) {
      const { data: mgrs } = await db.from("area_managers").select("profile:profiles(id, email)").eq("area_id", a.area_id);
      recipients = ((mgrs ?? []) as unknown as { profile: Person | null }[]).map((m) => m.profile).filter((p): p is Person => !!p?.email);
    }
    if (recipients.length === 0) recipients = admins;
    for (const p of recipients) appsByRecipient.set(p.email!, [...(appsByRecipient.get(p.email!) ?? []), a]);
  }
  for (const [to, list] of appsByRecipient) {
    const lines = list.map((a) => a.kind === "join"
      ? `<b>${esc(who(a.profile))}</b> wants to join ${esc(areaLabel(a.area))}${a.wants_lead ? " <b>and lead it</b> (an admin decides that)" : ""}${a.note ? `: “${esc(a.note)}”` : ""}`
      : `<b>${esc(who(a.profile))}</b> wants to start a team: ${esc(a.team_name ?? "")} · ${esc(a.language ?? "")}${a.region ? ` · ${esc(a.region)}` : ""}${a.note ? `: “${esc(a.note)}”` : ""}`);
    await deliver(
      "team_application",
      {
        to,
        subject: list.length === 1 ? (list[0].kind === "join" ? "Someone wants to join your team" : "Someone wants to start a team") : `${list.length} team requests are waiting`,
        heading: list.length === 1 ? "A team request is waiting" : `${list.length} team requests are waiting`,
        paragraphs: [lines.join("<br>")],
        cta: { label: "Review the requests", href: `${siteUrl}/review/requests` },
      },
      { area_id: list.length === 1 ? list[0].area_id : undefined },
      async () => { await db.from("team_applications").update({ notified_at: new Date().toISOString() }).in("id", list.map((a) => a.id)); },
    );
  }
  if (!dry && newApps?.length) {
    const told = new Set([...appsByRecipient.values()].flat().map((a) => a.id));
    const untold = (newApps as unknown as NewApp[]).filter((a) => !told.has(a.id)).map((a) => a.id);
    if (untold.length) await db.from("team_applications").update({ notified_at: new Date().toISOString() }).in("id", untold);
  }

  // 5. Outcomes for applicants.
  const { data: decided } = await db
    .from("team_applications")
    .select("id, kind, status, area_id, user_id, team_name, decision_note, area:areas(name, language), profile:profiles!team_applications_user_id_fkey(email)")
    .in("status", ["approved", "declined"])
    .is("outcome_notified_at", null)
    .limit(200);
  type Decided = { id: string; kind: "start" | "join"; status: "approved" | "declined"; area_id: string | null; user_id: string; team_name: string | null; decision_note: string | null; area: { name: string; language: string } | null; profile: { email: string | null } | null };
  for (const a of (decided ?? []) as unknown as Decided[]) {
    const mark = async () => { await db.from("team_applications").update({ outcome_notified_at: new Date().toISOString() }).eq("id", a.id); };
    const email = a.profile?.email;
    if (!email) { if (!dry) await mark(); continue; }
    const team = a.area ? areaLabel(a.area) : a.team_name ?? "the team";
    const note = a.decision_note ? [`Their note: ${esc(a.decision_note)}`] : [];
    let m: Outgoing;
    if (a.kind === "join" && a.status === "approved") {
      const { data: leadRow } = a.area_id ? await db.from("area_managers").select("user_id").eq("area_id", a.area_id).eq("user_id", a.user_id).maybeSingle() : { data: null };
      m = leadRow
        ? { to: email, subject: `You are now a lead for ${team}`, heading: `You are now a lead for ${team}`,
            paragraphs: ["An admin made you a team lead.", "Videos sent to the team land in your review queue, and people asking to join it wait for you under Team requests.", ...note],
            cta: { label: "Open the review queue", href: `${siteUrl}/review` } }
        : { to: email, subject: `You are on the ${team} team`, heading: `Welcome to ${team}`,
            paragraphs: ["The team lead added you.", "When you record a video, pick the team on the language step and it goes straight to the lead.", ...note],
            cta: { label: "Record a video", href: `${siteUrl}/upload` } };
    } else if (a.kind === "join") {
      m = { to: email, subject: `About your request to join ${team}`, heading: `About your request to join ${team}`,
        paragraphs: ["The team lead did not add you this time.", ...note, "You are welcome to record videos on your own, and to ask again later."],
        cta: { label: "Record a video", href: `${siteUrl}/upload` } };
    } else if (a.status === "approved") {
      m = { to: email, subject: `Your team ${team} is ready`, heading: `${team} is ready, and you lead it`,
        paragraphs: ["Videos sent to your team land in your review queue. People who ask to join wait for you under Team requests, and you decide.", ...note],
        cta: { label: "Open the review queue", href: `${siteUrl}/review` } };
    } else {
      m = { to: email, subject: `About your proposal for ${team}`, heading: `About your proposal for ${team}`,
        paragraphs: ["The admins did not create this team for now.", ...note, "You can still record videos and join an existing team."],
        cta: { label: "See the teams", href: `${siteUrl}/my/teams` } };
    }
    await deliver("application_outcome", { ...m, footer: FOOTER_TEAM_REQUEST }, { area_id: a.area_id }, mark);
  }

  // 6. Finished team lead applications, to every admin.
  const { data: leadApps } = await db
    .from("lead_applications")
    .select("id, full_name, email, language, audience")
    .eq("status", "submitted")
    .is("admins_notified_at", null)
    .order("submitted_at");
  type LeadApp = { id: string; full_name: string; email: string; language: string; audience: string };
  const newLeadApps = (leadApps ?? []) as LeadApp[];
  if (newLeadApps.length) {
    const markLeadApps = async () => { await db.from("lead_applications").update({ admins_notified_at: new Date().toISOString() }).in("id", newLeadApps.map((a) => a.id)); };
    const lines = newLeadApps.map((a) => `<b>${esc(a.full_name)}</b> (${esc(a.email)}) · ${esc(a.language)} · wants to reach ${esc(a.audience)}`);
    for (const p of admins) {
      await deliver(
        "lead_application",
        {
          to: p.email!,
          subject: newLeadApps.length === 1 ? "A team lead application is waiting" : `${newLeadApps.length} team lead applications are waiting`,
          heading: newLeadApps.length === 1 ? "A team lead application is waiting" : `${newLeadApps.length} team lead applications are waiting`,
          paragraphs: ["Their answers and their video are ready for you:", lines.join("<br>")],
          cta: { label: "Review the applications", href: `${siteUrl}/review/requests` },
        },
        {},
        markLeadApps,
      );
    }
    if (!dry && admins.length === 0) await markLeadApps();
  }

  // 7. Decisions, to the applicants.
  const { data: leadDecided } = await db
    .from("lead_applications")
    .select("id, email, status, user_id, area_id, decision_note, area:areas(name, language)")
    .in("status", ["approved", "declined"])
    .is("outcome_notified_at", null)
    .limit(200);
  type LeadDecided = { id: string; email: string; status: "approved" | "declined"; user_id: string | null; area_id: string | null; decision_note: string | null; area: { name: string; language: string } | null };
  for (const a of (leadDecided ?? []) as unknown as LeadDecided[]) {
    const mark = async () => { await db.from("lead_applications").update({ outcome_notified_at: new Date().toISOString() }).eq("id", a.id); };
    // No account ever confirmed the address: it is unproven, so nothing is sent to it.
    if (!a.user_id) { if (!dry) await mark(); continue; }
    const note = a.decision_note ? [`Their note: ${esc(a.decision_note)}`] : [];
    const team = a.area ? areaLabel(a.area) : "your team";
    const m: Outgoing = a.status === "approved"
      ? { to: a.email, subject: `You are now a lead for ${team}`, heading: `You are now a lead for ${team}`,
          paragraphs: ["The admins approved your application.", "Videos sent to your team land in your review queue, and you will get an email when new ones arrive. People who ask to join the team wait for you under Team requests.", ...note],
          cta: { label: "Open the review queue", href: `${siteUrl}/review` } }
      : { to: a.email, subject: "About your team lead application", heading: "Thank you for applying",
          paragraphs: ["The admins did not approve your application to lead a team this time.", ...note, "You are always welcome to record videos of your own, and to apply again later."],
          cta: { label: "Record a video", href: `${siteUrl}/upload` } };
    await deliver("lead_outcome", { ...m, footer: FOOTER_LEAD_APPLICANT }, { area_id: a.area_id }, mark);
  }

  // 8. Upload goal reminders: one per due date, shortly before it, to people with a goal
  //    and a confirmed address. `goal_reminded_for` is the due date already sent for.
  const { data: goalRows } = await db
    .from("profiles")
    .select("id, email, display_name, upload_goal, upload_goal_set_at, goal_reminded_for")
    .not("upload_goal", "is", null)
    .not("email", "is", null)
    .eq("is_anonymous", false);
  type GoalRow = { id: string; email: string; display_name: string | null; upload_goal: string; upload_goal_set_at: string | null; goal_reminded_for: string | null };
  const goalPeople = (goalRows ?? []) as GoalRow[];
  if (goalPeople.length) {
    const { data: uploads } = await db.from("videos").select("user_id, created_at").in("user_id", goalPeople.map((p) => p.id)).order("created_at", { ascending: false });
    const lastUpload = new Map<string, string>();
    for (const u of (uploads ?? []) as { user_id: string; created_at: string }[]) if (!lastUpload.has(u.user_id)) lastUpload.set(u.user_id, u.created_at);
    // What each person's channel has led to (2026-11-12): one line in the reminder, read
    // only when a reminder is actually going out.
    let impactLines: Map<string, string[]> | null = null;
    const impactFor = async (userId: string): Promise<string[]> => {
      if (!impactLines) {
        impactLines = new Map();
        const ids = goalPeople.map((x) => x.id);
        const [{ data: mem }, { data: led }, { data: reps }, { data: teams }] = await Promise.all([
          db.from("area_members").select("area_id, user_id").in("user_id", ids),
          db.from("area_managers").select("area_id, user_id").in("user_id", ids),
          db.from("team_impact_reports").select(IMPACT_COLS).order("as_of", { ascending: false }).limit(1000),
          db.from("areas").select("id, name, language").eq("is_active", true),
        ]);
        const latest = new Map<string, ImpactReport>();
        for (const r of (reps ?? []) as ImpactReport[]) if (!latest.has(r.area_id)) latest.set(r.area_id, r);
        const names = new Map(((teams ?? []) as { id: string; name: string; language: string }[]).map((t) => [t.id, t.name]));
        const seen = new Set<string>();
        for (const row of [...((mem ?? []) as { area_id: string; user_id: string }[]), ...((led ?? []) as { area_id: string; user_id: string }[])]) {
          const key = `${row.user_id}:${row.area_id}`;
          const report = latest.get(row.area_id), name = names.get(row.area_id);
          if (seen.has(key) || !report || !name) continue;
          seen.add(key);
          const line = impactSentence(esc(name), report);
          if (line) impactLines.set(row.user_id, [...(impactLines.get(row.user_id) ?? []), line]);
        }
      }
      return impactLines.get(userId) ?? [];
    };
    for (const p of goalPeople) {
      const s = goalStatus(p.upload_goal, p.upload_goal_set_at, lastUpload.get(p.id) ?? null);
      if (!s || !reminderDue(s, p.goal_reminded_for)) continue;
      const due = s.dueAt;
      const overdue = s.state === "overdue";
      const led = await impactFor(p.id);
      await deliver("goal_reminder", {
        to: p.email,
        subject: overdue ? "Your next video is due" : "Your next video is nearly due",
        heading: overdue ? "Time for your next video" : "Your next video is nearly due",
        paragraphs: [
          `You chose to send a video ${s.goal.label.toLowerCase()} (${s.goal.every}).`,
          s.sinceIsUpload ? `Your last one was ${daysAgo(s.since)} (${formatDay(s.since)}).` : `You set the goal on ${formatDay(s.since)} and have not sent one since.`,
          `The next one ${overdue ? "was due" : "is due"} ${formatDay(due)}. Recording it takes about two minutes.`,
          ...led,
        ],
        cta: { label: "Record a video", href: `${siteUrl}/upload` },
        footer: FOOTER_GOAL,
      }, {}, async () => { await db.from("profiles").update({ goal_reminded_for: due.toISOString() }).eq("id", p.id); });
    }
  }

  // 9. Instagram connections Instagram has rejected: tell the team's leads once.
  const { data: lostRows } = await db
    .from("areas")
    .select("id, name, language, instagram_handle, instagram_lost_at, instagram_lost_reason")
    .not("instagram_lost_at", "is", null)
    .is("instagram_lost_notified_at", null)
    .is("instagram_user_id", null);
  type Lost = { id: string; name: string; language: string; instagram_handle: string | null; instagram_lost_at: string; instagram_lost_reason: string | null };
  for (const a of (lostRows ?? []) as Lost[]) {
    const mark = async () => { await db.from("areas").update({ instagram_lost_notified_at: new Date().toISOString() }).eq("id", a.id); };
    const { data: mgrs } = await db.from("area_managers").select("profile:profiles(id, email)").eq("area_id", a.id);
    let recipients = ((mgrs ?? []) as unknown as { profile: Person | null }[]).map((m) => m.profile).filter((p): p is Person => !!p?.email);
    if (recipients.length === 0) recipients = admins;
    if (recipients.length === 0) { if (!dry) await mark(); continue; }
    const team = areaLabel(a);
    const handle = (a.instagram_handle ?? "").replace(/^@/, "");
    let sent = 0;
    for (const p of recipients) {
      await deliver("instagram_lost", {
        to: p.email!,
        subject: `Instagram disconnected the ${team} account`,
        heading: `Instagram disconnected the ${team} account`,
        paragraphs: [
          `On ${esc(new Date(a.instagram_lost_at).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" }))} Instagram stopped accepting our connection to ${handle ? `<b>@${esc(handle)}</b>` : "the team's account"}. ${esc(a.instagram_lost_reason ?? "")}`,
          "Until it is connected again, one-tap posting is off for this team and the dashboard cannot show the account's numbers. Nothing already posted is affected.",
          `To reconnect: log in to ${handle ? `@${esc(handle)}` : "the team's Instagram account"} in a browser, open the Review page and tap Connect Instagram under Instagram accounts (Instagram asks for the account's password, then Allow).`,
        ],
        cta: { label: "Open the Review page", href: `${siteUrl}/review#instagram` },
      }, { area_id: a.id }, async () => { sent += 1; if (sent === recipients.length) await mark(); });
    }
  }

  // 10. "Remove my video": posts an uploader asked to have taken down, to the team's leads
  //     (admins when it has none), one email per lead per sweep.
  const { data: removalRows } = await db
    .from("videos")
    .select("id, area_id, uploader_name, post_url, removal_requested_at, removal_reason, area:areas(name, language, instagram_handle)")
    .eq("status", "posted")
    .not("removal_requested_at", "is", null)
    .is("removed_at", null)
    .is("removal_notified_at", null)
    .order("removal_requested_at");
  type Removal = { id: string; area_id: string | null; uploader_name: string | null; post_url: string | null; removal_requested_at: string; removal_reason: string | null; area: { name: string; language: string; instagram_handle: string | null } | null };
  const removalsByRecipient = new Map<string, Removal[]>();
  for (const r of (removalRows ?? []) as unknown as Removal[]) {
    let recipients: Person[] = [];
    if (r.area_id) {
      const { data: mgrs } = await db.from("area_managers").select("profile:profiles(id, email)").eq("area_id", r.area_id);
      recipients = ((mgrs ?? []) as unknown as { profile: Person | null }[]).map((m) => m.profile).filter((p): p is Person => !!p?.email);
    }
    if (recipients.length === 0) recipients = admins;
    for (const p of recipients) removalsByRecipient.set(p.email!, [...(removalsByRecipient.get(p.email!) ?? []), r]);
  }
  for (const [to, list] of removalsByRecipient) {
    const lines = list.map((r) => {
      const handle = (r.area?.instagram_handle ?? "").replace(/^@/, "");
      const post = r.post_url && /^https?:\/\//i.test(r.post_url) ? ` <a href="${esc(r.post_url)}">the post</a>` : " the post";
      return `<b>${esc(r.uploader_name ?? "Someone")}</b> asked for${post}${handle ? ` on @${esc(handle)}` : ""} (${esc(areaLabel(r.area))}) to be taken down${r.removal_reason ? `: “${esc(r.removal_reason)}”` : "."} <a href="${siteUrl}/review/${r.id}">Record it here</a>`;
    });
    await deliver(
      "removal_request",
      {
        to,
        subject: list.length === 1 ? "Someone asked for their video to be taken down" : `${list.length} people asked for their videos to be taken down`,
        heading: list.length === 1 ? "A post needs taking down" : `${list.length} posts need taking down`,
        paragraphs: [
          lines.join("<br><br>"),
          "Only the Instagram app can delete a post: open it there logged in to the team&rsquo;s account, tap the three dots, then Delete. Then record it on the video&rsquo;s review page, and we tell the person it is down.",
          "They gave us permission to share the video and may take it back at any time, so please do this soon.",
        ],
        cta: { label: "Open the review queue", href: `${siteUrl}/review?status=posted` },
      },
      { video_id: list.length === 1 ? list[0].id : undefined, area_id: list.length === 1 ? list[0].area_id : undefined },
      async () => { await db.from("videos").update({ removal_notified_at: new Date().toISOString() }).in("id", list.map((r) => r.id)); },
    );
  }
  if (!dry && removalRows?.length && removalsByRecipient.size === 0) await db.from("videos").update({ removal_notified_at: new Date().toISOString() }).in("id", (removalRows as unknown as Removal[]).map((r) => r.id));

  // 11. ... and the uploader, once a lead has recorded that the post is gone.
  const { data: goneRows } = await db
    .from("videos")
    .select("id, area_id, area:areas(name, language, instagram_handle), profile:profiles!videos_user_id_fkey(email, is_anonymous)")
    .eq("status", "posted")
    .not("removal_requested_at", "is", null)
    .not("removed_at", "is", null)
    .is("removal_done_notified_at", null)
    .limit(200);
  type Gone = { id: string; area_id: string | null; area: { name: string; language: string; instagram_handle: string | null } | null; profile: { email: string | null; is_anonymous: boolean } | null };
  for (const g of (goneRows ?? []) as unknown as Gone[]) {
    const mark = async () => { await db.from("videos").update({ removal_done_notified_at: new Date().toISOString() }).eq("id", g.id); };
    const email = g.profile?.email;
    if (!email || g.profile?.is_anonymous) { if (!dry) await mark(); continue; }
    const handle = (g.area?.instagram_handle ?? "").replace(/^@/, "");
    await deliver("removal_done", {
      to: email, subject: "Your video has been taken down", heading: "Your video has been taken down",
      paragraphs: [
        `The ${esc(areaLabel(g.area))} team deleted the post${handle ? ` from @${esc(handle)}` : ""}, as you asked.`,
        "Copies that other people saved or shared before then are beyond our reach. Thank you for having shared it.",
      ],
      cta: { label: "See my videos", href: `${siteUrl}/my/videos` },
      footer: FOOTER_UPLOADER,
    }, { video_id: g.id, area_id: g.area_id }, mark);
  }

  // 12. A parent's permission: the reminder, the withdrawal after two weeks, and the word to the uploader.
  await sweepConsent(db, { dry, only: null, deliver, plan });

  // 13. People who joined a team through its invite link (2026-12-18): nobody approved
  //     them, so the team's leads (admins when it has none) are told who. One email per
  //     lead per DIGEST_MIN_MINUTES: a room of fifty joining is a handful of emails.
  const { data: joinRows } = await db
    .from("area_members")
    .select("area_id, user_id, created_at, area:areas(name, language), profile:profiles(display_name, email)")
    .eq("via_invite", true)
    .is("lead_notified_at", null)
    .order("created_at")
    .limit(500);
  type Joined = { area_id: string; user_id: string; created_at: string; area: { name: string; language: string } | null; profile: { display_name: string | null; email: string | null } | null };
  const joinedRows = (joinRows ?? []) as unknown as Joined[];
  const markJoined = async (list: Joined[]) => {
    const byArea = new Map<string, string[]>();
    for (const j of list) byArea.set(j.area_id, [...(byArea.get(j.area_id) ?? []), j.user_id]);
    for (const [areaId, ids] of byArea) await db.from("area_members").update({ lead_notified_at: new Date().toISOString() }).eq("area_id", areaId).in("user_id", ids);
  };
  if (joinedRows.length) {
    const { data: recentJoins } = await db.from("notifications").select("recipient").eq("kind", "team_joined").gte("sent_at", new Date(Date.now() - DIGEST_MIN_MINUTES * 60_000).toISOString());
    const quiet = new Set(((recentJoins ?? []) as { recipient: string }[]).map((n) => n.recipient));
    const joinsByRecipient = new Map<string, Joined[]>();
    const nobodyToTell: Joined[] = [];
    const leadsOf = new Map<string, Person[]>();
    for (const j of joinedRows) {
      if (!leadsOf.has(j.area_id)) {
        const { data: mgrs } = await db.from("area_managers").select("profile:profiles(id, email)").eq("area_id", j.area_id);
        const leads = ((mgrs ?? []) as unknown as { profile: Person | null }[]).map((m) => m.profile).filter((p): p is Person => !!p?.email);
        leadsOf.set(j.area_id, leads.length ? leads : admins);
      }
      // A lead who used their own team's link has nobody to be announced to.
      const recipients = leadsOf.get(j.area_id)!.filter((p) => p.id !== j.user_id);
      if (recipients.length === 0 || recipients.length < leadsOf.get(j.area_id)!.length) { nobodyToTell.push(j); continue; }
      if (recipients.some((p) => quiet.has(p.email!))) continue; // rides the next one
      for (const p of recipients) joinsByRecipient.set(p.email!, [...(joinsByRecipient.get(p.email!) ?? []), j]);
    }
    if (!dry && nobodyToTell.length) await markJoined(nobodyToTell);
    for (const [to, list] of joinsByRecipient) {
      const who = (j: Joined) => esc(j.profile?.display_name || j.profile?.email || "Someone");
      const teams = [...new Set(list.map((j) => j.area?.name ?? "your team"))];
      const lines = list.map((j) => `<b>${who(j)}</b>${j.profile?.display_name && j.profile.email ? ` (${esc(j.profile.email)})` : ""} joined the ${esc(j.area?.name ?? "")} team.`);
      await deliver(
        "team_joined",
        {
          to,
          subject: list.length === 1 ? `${list[0].profile?.display_name || "Someone"} joined the ${list[0].area?.name ?? ""} team` : `${list.length} people joined ${teams.length === 1 ? `the ${teams[0]} team` : "your teams"}`,
          heading: list.length === 1 ? "Someone new is on the team" : `${list.length} new people are on the team`,
          paragraphs: [
            lines.join("<br>"),
            "They came through the team&rsquo;s invite link, so nobody had to approve them. They can see the team&rsquo;s numbers and its bulletin board, and their videos come to you to review.",
            "A word of welcome on the bulletin board goes a long way. If someone is there by mistake, you can take them off the team under your team&rsquo;s members on the dashboard, and make a new invite link.",
          ],
          cta: { label: "Open the dashboard", href: `${siteUrl}/my` },
        },
        { area_id: teams.length === 1 ? list[0].area_id : undefined },
        async () => { await markJoined(list); },
      );
    }
  }

  return NextResponse.json({ ok: failures.length === 0, dry, planned: plan.length, plan, failures });
}
