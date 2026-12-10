import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import Nav from "@/components/Nav";
import { getViewer } from "@/lib/auth";
import { siteUrl } from "@/lib/email";
import { daysAgo, dueText, formatDay, goalDef, goalStatus, type GoalState } from "@/lib/goals";
import ChannelOverview from "@/components/ChannelOverview";
import { loadChannelOverview, type ChannelRow } from "@/lib/channel-overview";
import { loadImpact, type ImpactView } from "@/lib/impact";
import { statsForDashboard, type StatsRow } from "@/lib/instagram-stats";
import { LEAD_STATUS_LABEL, type LeadApplication } from "@/lib/lead";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { AREA_SUMMARY_COLS, STATUS_LABEL, type AreaSummary, type TeamPost, type VideoStatus } from "@/lib/types";
import ClaimCard, { type Claimable } from "./ClaimCard";
import GoalCard, { type GoalView } from "./GoalCard";
import LeadTeams, { type TeamMemberView, type TeamReport } from "./LeadTeams";
import ProfileCard from "./ProfileCard";
import TeamBoard from "./TeamBoard";
import TeamStats, { type TeamOverview } from "./TeamStats";

export const metadata: Metadata = { title: "Dashboard" };

/** A row of team_goal_report (supabase/migrations/20261030120000_dashboard_goals.sql). */
type ReportRow = {
  user_id: string; display_name: string | null; email: string | null; phone: string | null; is_lead: boolean; member_since: string;
  upload_goal: string | null; upload_goal_set_at: string | null; last_upload_at: string | null; uploads_30d: number; videos_total: number; last_posted_at: string | null;
};

/**
 * The dashboard (2026-10-30, Travis): what people land on after signing in. The team's
 * Instagram numbers and its board, the person's upload goal with its countdown, and for
 * leads every member's goal and last upload. The person's own videos have their own tab
 * since 2026-12-09 (/my/videos), which is also where an anonymous upload session lands.
 */
export default async function MyPage({ searchParams }: PageProps<"/my">) {
  const sp = await searchParams;
  const now = new Date();
  const viewer = await getViewer();
  const supabase = await createClient();
  const signedIn = !!viewer && !viewer.isAnonymous;
  if (viewer?.isAnonymous) redirect("/my/videos");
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
        const [{ data: ov }, stats] = await Promise.all([
          supabase.rpc("team_overview", { aid: a.id }),
          statsForDashboard(admin, a.id, !!a.instagram_user_id).catch((e: unknown) => { console.error(`[dashboard] stats for ${a.id}: ${e instanceof Error ? e.message : String(e)}`); return null; }),
        ]);
        const row = (Array.isArray(ov) ? ov[0] : ov) as TeamOverview | undefined;
        teamData.set(a.id, { overview: row ?? null, stats });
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

  // The person's own goal and its countdown.
  const profile = viewer?.profile ?? null;
  const status = signedIn && profile ? goalStatus(profile.upload_goal, profile.upload_goal_set_at, videos[0]?.created_at ?? null, now) : null;
  const goalView: GoalView | null = status ? {
    label: status.goal.label, every: status.goal.every, state: status.state as GoalState, fraction: status.fraction,
    due: dueText(status), dueDay: formatDay(status.dueAt),
    since: status.sinceIsUpload ? `Last video ${daysAgo(status.since, now)} (${formatDay(status.since)})` : `Goal set ${daysAgo(status.since, now)} (${formatDay(status.since)}), no video since`,
    remind: `We email a reminder ${status.goal.remindHoursBefore >= 48 ? `${status.goal.remindHoursBefore / 24} days` : status.goal.remindHoursBefore === 24 ? "a day" : "12 hours"} before it is due.`,
  } : null;
  const uploads30 = videos.filter((v) => now.getTime() - new Date(v.created_at).getTime() < 30 * 86400_000).length;

  return (
    <>
      <Nav current="my" />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
        {sp.denied && <p className="mb-4 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">You don&apos;t have access to that page.</p>}
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold">Dashboard</h1>
          <Link href="/upload" className="btn-primary">Record a video</Link>
        </div>
        {toClaim.length > 0 && <ClaimCard videos={toClaim} />}

        {signedIn && viewer && (
          <div className="mt-6 flex flex-col gap-6">
            {/* The team's numbers, or the invitation to join one. */}
            <section>
              <h2 className="text-lg font-semibold">{myTeams.length === 1 ? "Your team" : "Your teams"}</h2>
              {myTeams.length === 0 ? (
                <div className="card mt-2">
                  <p className="text-sm"><b>Apply to start or join a team.</b> After joining, you will see your team&rsquo;s data here: its Instagram followers, its posts and how they are doing, and what the channel has led to.</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link href="/my/teams" className="btn-primary">Join or start a team</Link>
                    <Link href="/lead" className="btn-secondary">Apply to lead a team</Link>
                  </div>
                </div>
              ) : (
                <div className="mt-2 flex flex-col gap-3">
                  {myTeams.map((a) => {
                    const isLead = viewer.isAdmin || viewer.managedAreaIds.includes(a.id);
                    // A lead can @ the people on the team who have given a name (never an email address: the board is the whole team's).
                    const people = isLead ? (reports.find((r) => r.area.id === a.id)?.members ?? []).filter((m) => !m.isSelf && m.name !== m.email && m.name !== "Someone").map((m) => ({ id: m.userId, name: m.name })) : [];
                    return (
                      <div key={a.id} className="flex flex-col gap-3">
                        <TeamStats team={a} overview={teamData.get(a.id)?.overview ?? null} stats={teamData.get(a.id)?.stats ?? null} impact={impact.get(a.id) ?? null} isLead={isLead} />
                        <TeamBoard areaId={a.id} team={a.name} posts={boards.get(a.id) ?? []} viewerId={viewer.userId} isLead={isLead} people={people} />
                      </div>
                    );
                  })}
                </div>
              )}
              {channels.length > 0 && <div className="mt-3"><ChannelOverview rows={channels} /></div>}
            </section>

            <GoalCard current={profile?.upload_goal ?? null} email={viewer.email} view={goalView} uploads30={uploads30} />

            {reports.length > 0 && <LeadTeams reports={reports} isAdmin={viewer.isAdmin} siteUrl={siteUrl} />}

            <ProfileCard name={profile?.display_name ?? ""} phone={profile?.phone ?? ""} email={viewer.email} instagram={profile?.instagram_handle ?? ""} mentionEmails={profile?.mention_emails ?? true} onTeam={myTeams.length > 0} />

            <div className="flex flex-col gap-3">
              <Link href="/my/videos" className="card flex items-center justify-between gap-3 hover:border-accent" data-my-videos>
                <span className="text-sm"><b>My videos.</b> {videos.length === 0 ? "You have not sent one yet." : `${videos.length} sent · the latest: ${STATUS_LABEL[videos[0].status].toLowerCase()} (${formatDay(new Date(videos[0].created_at))}).`}</span>
                <span className="shrink-0 text-sm text-accent">Open ›</span>
              </Link>
              <Link href="/my/teams" className="card flex items-center justify-between gap-3 hover:border-accent">
                <span className="text-sm"><b>Teams.</b> Join a team or start one, and your videos go straight to its lead.</span>
                <span className="shrink-0 text-sm text-accent">Open ›</span>
              </Link>
              {lead && (lead.status === "started" || lead.status === "submitted") && (
                <Link href={lead.status === "started" ? "/lead/video" : "/lead"} className={`card flex items-center justify-between gap-3 hover:border-accent ${lead.status === "started" ? "border-gold/60 bg-gold/10" : ""}`}>
                  <span className="text-sm"><b>Team lead application.</b> {lead.status === "started" ? "Part 2 is waiting: a short video on why you would like to lead." : LEAD_STATUS_LABEL[lead.status] + "."}</span>
                  <span className="shrink-0 text-sm text-accent">{lead.status === "started" ? "Record it ›" : "Open ›"}</span>
                </Link>
              )}
            </div>
          </div>
        )}

      </main>
    </>
  );
}
