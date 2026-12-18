import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import Nav from "@/components/Nav";
import { getViewer } from "@/lib/auth";
import { siteUrl } from "@/lib/email";
import { daysAgo, dueText, formatDay, goalDef, goalStatus } from "@/lib/goals";
import ChannelOverview from "@/components/ChannelOverview";
import { loadChannelOverview, type ChannelRow } from "@/lib/channel-overview";
import { loadImpact, type ImpactView } from "@/lib/impact";
import { statsForDashboard, type StatsRow } from "@/lib/instagram-stats";
import { LEAD_STATUS_LABEL, type LeadApplication } from "@/lib/lead";
import { createAdminClient } from "@/lib/supabase/admin";
import { takePendingJoin } from "@/lib/join-intents";
import { createClient } from "@/lib/supabase/server";
import { AREA_SUMMARY_COLS, type AreaSummary, type TeamPost, type VideoStatus } from "@/lib/types";
import ClaimCard, { type Claimable } from "./ClaimCard";
import LeadTeams, { type TeamMemberView, type TeamReport } from "./LeadTeams";
import StreakCard from "./StreakCard";
import TeamBoard from "./TeamBoard";
import TeamStats, { type TeamOverview } from "./TeamStats";

export const metadata: Metadata = { title: "Dashboard" };

/** A row of team_goal_report (supabase/migrations/20261030120000_dashboard_goals.sql). */
type ReportRow = {
  user_id: string; display_name: string | null; email: string | null; phone: string | null; is_lead: boolean; member_since: string;
  upload_goal: string | null; upload_goal_set_at: string | null; last_upload_at: string | null; uploads_30d: number; videos_total: number; last_posted_at: string | null;
};

/**
 * The dashboard (2026-10-30, Travis): what people land on after signing in. Since his
 * sketch of 2026-12-18 a member sees three things and nothing else: their streak and
 * upload goal, their team's card (the Instagram account, its numbers, recent posts, the
 * team's invite link) and the team's bulletin board. Leads also get every member's goal
 * and last upload, and admins every channel at a glance. The person's own videos have
 * their own tab since 2026-12-09 (/my/videos), which is also where an anonymous upload
 * session lands; name, phone and email settings moved to /my/profile.
 */
export default async function MyPage({ searchParams }: PageProps<"/my">) {
  const sp = await searchParams;
  const now = new Date();
  const viewer = await getViewer();
  const supabase = await createClient();
  const signedIn = !!viewer && !viewer.isAnonymous;
  if (viewer?.isAnonymous) redirect("/my/videos");
  // Someone who asked for a sign-in link on a team's invite page lands here from the email, perhaps in another
  // browser: send them on to that page, once, to tap Join. Not for a prefetch, which would use the one forward up unseen.
  if (signedIn && viewer && !sp.joined && !(await headers()).get("next-router-prefetch")) {
    const invite = await takePendingJoin(viewer.userId, viewer.email);
    if (invite) redirect(`/join/${invite}`);
  }
  const { data } = await supabase
    .from("videos")
    .select("id, status, created_at")
    .eq("user_id", viewer?.userId ?? "")
    .order("created_at", { ascending: false });
  const videos = (data ?? []) as { id: string; status: VideoStatus; created_at: string }[];
  // Uploads an anonymous session made with this account's email, before the person signed in.
  const { data: claimable } = signedIn ? await supabase.rpc("claimable_uploads") : { data: null };
  const toClaim = (claimable ?? []) as Claimable[];
  // Their team lead application, if they have one (this also attaches one waiting on their address).
  let lead: Pick<LeadApplication, "status"> | null = null;
  if (signedIn) {
    const { data: leadId } = await supabase.rpc("lead_claim");
    if (leadId) lead = (await supabase.from("lead_applications").select("status").eq("id", leadId as string).maybeSingle()).data as Pick<LeadApplication, "status"> | null;
  }

  // The teams this person is on (member or lead); admins also get every channel at a glance.
  let myTeams: AreaSummary[] = [];
  let channels: ChannelRow[] = [];
  const teamData = new Map<string, { overview: TeamOverview | null; stats: StatsRow | null }>();
  let impact = new Map<string, ImpactView>();
  const boards = new Map<string, TeamPost[]>();
  const invites = new Map<string, string>();
  const reports: TeamReport[] = [];
  if (signedIn && viewer) {
    const [{ data: mem }, { data: areaRows }] = await Promise.all([
      supabase.from("area_members").select("area_id").eq("user_id", viewer.userId),
      supabase.from("areas").select(AREA_SUMMARY_COLS).eq("is_active", true).order("sort_order").order("name"),
    ]);
    const areas = (areaRows ?? []) as AreaSummary[];
    const mine = new Set<string>([...((mem ?? []) as { area_id: string }[]).map((m) => m.area_id), ...viewer.managedAreaIds]);
    myTeams = areas.filter((a) => mine.has(a.id));
    const admin = createAdminClient();
    // A team's Instagram numbers are fetched for the people on it; the admins' overview
    // of every channel has its own, guarded refresh (see src/lib/instagram-stats.ts).
    const [, impactByTeam, overviewRows, { data: postRows }] = await Promise.all([
      Promise.all(myTeams.map(async (a) => {
        const [{ data: ov }, stats, { data: code }] = await Promise.all([
          supabase.rpc("team_overview", { aid: a.id }),
          statsForDashboard(admin, a.id, !!a.instagram_user_id).catch((e: unknown) => { console.error(`[dashboard] stats for ${a.id}: ${e instanceof Error ? e.message : String(e)}`); return null; }),
          // The team's invite link, for everyone on it (made on first use; see 20261218110000_team_invites.sql).
          supabase.rpc("team_invite_code", { aid: a.id }),
        ]);
        const row = (Array.isArray(ov) ? ov[0] : ov) as TeamOverview | undefined;
        teamData.set(a.id, { overview: row ?? null, stats });
        if (typeof code === "string" && code) invites.set(a.id, `${siteUrl}/join/${code}`);
      })),
      // What each of the person's channels has led to: figures, stories, form page opens.
      loadImpact(supabase, myTeams, siteUrl, now),
      viewer.isAdmin ? loadChannelOverview(supabase, admin, siteUrl, now) : Promise.resolve([] as ChannelRow[]),
      // Each team's board (2026-12-09): pinned first, then the newest. RLS shows a team's posts to its people.
      myTeams.length
        ? supabase.from("team_posts").select("id, area_id, author_id, author_name, author_is_lead, body, mentions, pinned, created_at").in("area_id", myTeams.map((a) => a.id)).order("pinned", { ascending: false }).order("created_at", { ascending: false }).limit(300)
        : Promise.resolve({ data: [] as TeamPost[] }),
    ]);
    for (const p of (postRows ?? []) as TeamPost[]) { const list = boards.get(p.area_id) ?? []; if (list.length < 40) boards.set(p.area_id, [...list, p]); }
    impact = impactByTeam;
    channels = overviewRows;
    // The lead's view of each team they lead (admins: every team).
    for (const a of areas.filter((x) => viewer.isAdmin || viewer.managedAreaIds.includes(x.id))) {
      const { data: rows } = await supabase.rpc("team_goal_report", { aid: a.id });
      const members = ((rows ?? []) as ReportRow[]).map((r): TeamMemberView => {
        const s = goalStatus(r.upload_goal, r.upload_goal_set_at, r.last_upload_at, now);
        const last = r.last_upload_at ? new Date(r.last_upload_at) : null;
        return {
          userId: r.user_id, name: r.display_name ?? r.email ?? "Someone", email: r.email, phone: r.phone, isLead: r.is_lead, isSelf: r.user_id === viewer.userId,
          goalLabel: goalDef(r.upload_goal)?.label ?? null, goalState: s?.state ?? null, dueLine: s ? `${dueText(s)} (${formatDay(s.dueAt)})` : null,
          lastLine: last ? `Last video ${daysAgo(last, now)} (${formatDay(last)})` : "No videos yet",
          lastDays: last ? Math.floor((now.getTime() - last.getTime()) / 86400_000) : null,
          uploads30: r.uploads_30d, videosTotal: r.videos_total,
        };
      });
      const rank: Record<string, number> = { overdue: 0, soon: 1, ok: 2 };
      members.sort((x, y) => (rank[x.goalState ?? "none"] ?? 3) - (rank[y.goalState ?? "none"] ?? 3) || (y.lastDays ?? 1e9) - (x.lastDays ?? 1e9) || x.name.localeCompare(y.name));
      reports.push({ area: a, members, withGoal: members.filter((m) => m.goalLabel).length, overdue: members.filter((m) => m.goalState === "overdue").length });
    }
  }

  // The person's own goal: the streak is counted in the card (in their own calendar);
  // the reminder emails still run on the rolling clock of src/lib/goals.ts.
  const profile = viewer?.profile ?? null;
  const status = signedIn && profile ? goalStatus(profile.upload_goal, profile.upload_goal_set_at, videos[0]?.created_at ?? null, now) : null;
  const lead_time = status ? (status.goal.remindHoursBefore >= 48 ? `${status.goal.remindHoursBefore / 24} days` : status.goal.remindHoursBefore === 24 ? "a day" : "12 hours") : "";
  const reminder = !status ? null
    : status.state === "overdue" ? `By your goal the next video was due ${formatDay(status.dueAt)}.`
    : `We email a reminder ${lead_time} before the next one is due (${formatDay(status.dueAt)}).`;
  const joined = typeof sp.joined === "string" ? sp.joined.slice(0, 80) : null;
  const [first, ...rest] = myTeams;
  const teamCard = (a: AreaSummary) => {
    const isLead = !!viewer && (viewer.isAdmin || viewer.managedAreaIds.includes(a.id));
    return <TeamStats team={a} overview={teamData.get(a.id)?.overview ?? null} stats={teamData.get(a.id)?.stats ?? null} impact={impact.get(a.id) ?? null} isLead={isLead} inviteUrl={invites.get(a.id) ?? null} />;
  };
  const teamBoard = (a: AreaSummary) => {
    if (!viewer) return null;
    const isLead = viewer.isAdmin || viewer.managedAreaIds.includes(a.id);
    // A lead can @ the people on the team who have given a name (never an email address: the board is the whole team's).
    const people = isLead ? (reports.find((r) => r.area.id === a.id)?.members ?? []).filter((m) => !m.isSelf && m.name !== m.email && m.name !== "Someone").map((m) => ({ id: m.userId, name: m.name })) : [];
    return <TeamBoard areaId={a.id} team={a.name} posts={boards.get(a.id) ?? []} viewerId={viewer.userId} isLead={isLead} people={people} />;
  };

  return (
    <>
      <Nav current="my" />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
        {sp.denied && <p className="mb-4 rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">You don&apos;t have access to that page.</p>}
        {joined && <p className="mb-4 rounded-xl border border-gold/60 bg-gold/15 px-3 py-2 text-sm" data-joined><b>You&rsquo;re on the {joined} team.</b> Welcome! Your team&rsquo;s numbers and its bulletin board are below.{signedIn && !viewer?.profile.display_name && <> <Link href="/my/profile" className="font-semibold text-accent underline">Add your name</Link> so your team knows who you are.</>}</p>}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">Assigned To Labor</p>
            <h1 className="mt-1 text-3xl uppercase sm:text-4xl">Dashboard</h1>
          </div>
          <Link href="/upload" className="btn-primary px-6 py-3 text-base">Record a video</Link>
        </div>
        {toClaim.length > 0 && <ClaimCard videos={toClaim} />}
        {lead && (lead.status === "started" || lead.status === "submitted") && (
          <Link href={lead.status === "started" ? "/lead/video" : "/lead"} className={`card mt-4 flex items-center justify-between gap-3 hover:border-accent ${lead.status === "started" ? "border-gold/60 bg-gold/10" : ""}`}>
            <span className="text-sm"><b>Team lead application.</b> {lead.status === "started" ? "Part 2 is waiting: a short video on why you would like to lead." : LEAD_STATUS_LABEL[lead.status] + "."}</span>
            <span className="shrink-0 text-sm font-semibold text-accent">{lead.status === "started" ? "Record it ›" : "Open ›"}</span>
          </Link>
        )}

        {signedIn && viewer && (
          <div className="mt-6 flex flex-col gap-5">
            {/* Travis's sketch: the streak beside the team, the bulletin board across the page below. */}
            <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
              <StreakCard current={profile?.upload_goal ?? null} email={viewer.email} uploads={videos.map((v) => v.created_at)} now={now.toISOString()} reminder={reminder} />
              {first ? teamCard(first) : (
                <section className="card p-5" data-no-team>
                  <h2 className="text-lg uppercase">Your team</h2>
                  <p className="mt-2 text-sm"><b>Apply to start or join a team.</b> After joining, you will see your team&rsquo;s data here: its Instagram followers, its posts and how they are doing, and what the channel has led to.</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link href="/my/teams" className="btn-primary">Join or start a team</Link>
                    <Link href="/lead" className="btn-secondary">Apply to lead a team</Link>
                  </div>
                </section>
              )}
            </div>
            {first && teamBoard(first)}
            {rest.map((a) => (
              <div key={a.id} className="flex flex-col gap-5">
                {teamCard(a)}
                {teamBoard(a)}
              </div>
            ))}

            {/* Leads and admins only, below what every member sees. */}
            {reports.length > 0 && <LeadTeams reports={reports} isAdmin={viewer.isAdmin} siteUrl={siteUrl} />}
            {channels.length > 0 && <ChannelOverview rows={channels} />}

            <p className="text-sm text-muted">
              <Link href="/my/profile" className="font-medium text-accent underline underline-offset-2" data-profile-link>Your details</Link> (name, phone, emails)
              {" · "}<Link href="/my/videos" className="font-medium text-accent underline underline-offset-2" data-my-videos>My videos</Link>{videos.length > 0 ? ` (${videos.length})` : ""}
              {" · "}<Link href="/my/teams" className="font-medium text-accent underline underline-offset-2">Teams</Link>
            </p>
          </div>
        )}
      </main>
    </>
  );
}
