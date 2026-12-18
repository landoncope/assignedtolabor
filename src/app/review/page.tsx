import type { Metadata } from "next";
import Link from "next/link";
import { AiLeadBadge } from "@/components/AiLead";
import InstagramConnections from "@/components/InstagramConnections";
import Nav from "@/components/Nav";
import { requireManager } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { instagramNotice } from "@/lib/instagram-notice";
import { AREA_SUMMARY_COLS, areaLabel, waitingForParent, type Area, type VideoStatus, type VideoWithArea } from "@/lib/types";

export const metadata: Metadata = { title: "Review" };

const TABS: { key: VideoStatus; label: string }[] = [
  { key: "pending", label: "To review" },
  { key: "approved", label: "Ready to post" },
  { key: "posted", label: "Posted" },
  { key: "rejected", label: "Not selected" },
];

export default async function ReviewPage({ searchParams }: PageProps<"/review">) {
  const sp = await searchParams;
  const viewer = await requireManager("/review");
  const status = (TABS.find((t) => t.key === sp.status)?.key ?? "pending") as VideoStatus;
  const supabase = await createClient();
  // RLS limits rows to areas this viewer manages (admins see everything).
  const { data } = await supabase
    .from("videos")
    .select(`*, area:areas(${AREA_SUMMARY_COLS})`)
    .eq("status", status)
    .order("created_at", { ascending: status !== "pending" ? false : true })
    .limit(200);
  const open = (v: VideoWithArea) => (v.status === "posted" && v.removal_requested_at && !v.removed_at ? 0 : 1);
  const all = ((data ?? []) as VideoWithArea[]).sort((a, b) => open(a) - open(b));
  // A video from someone of 13 to 17 that no parent has signed for yet (2026-12-18) is not
  // a lead's to decide: it is kept apart, under the list, until the parent answers.
  const waiting = status === "pending" ? all.filter(waitingForParent) : [];
  const videos = status === "pending" ? all.filter((v) => !waitingForParent(v)) : all;
  const row = (v: VideoWithArea) => (
    <li key={v.id}>
      <Link href={`/review/${v.id}`} className="card flex gap-4 hover:border-accent" data-review-row={v.id}>
        {v.thumbnail
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={v.thumbnail} alt="" className="h-20 w-14 shrink-0 rounded-md object-cover" />
          : <div className="h-20 w-14 shrink-0 rounded-md bg-line" />}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            <span>{areaLabel(v.area)}</span>
            {!v.area && <span className="rounded bg-gold/15 px-1.5 py-0.5 text-xs text-gold-ink">needs a team</span>}
            {waitingForParent(v) && v.status === "pending" && <span className="rounded bg-gold/15 px-1.5 py-0.5 text-xs text-gold-ink">{v.parent_consent === "sent" ? "parent asked" : "parent not asked yet"}</span>}
            {v.minor && v.parent_consent === "signed" && v.status === "pending" && <span className="rounded bg-foreground/10 px-1.5 py-0.5 text-xs">parent agreed</span>}
            {v.status === "posted" && v.removal_requested_at && !v.removed_at && <span className="rounded bg-danger/10 px-1.5 py-0.5 text-xs text-danger">asked to be taken down</span>}
            {v.status === "posted" && v.removed_at && <span className="rounded bg-foreground/10 px-1.5 py-0.5 text-xs">taken down</span>}
            {v.status === "rejected" && v.minor && (v.parent_consent === "declined" || v.parent_consent === "expired") && <span className="rounded bg-foreground/10 px-1.5 py-0.5 text-xs">{v.parent_consent === "declined" ? "no parent's permission" : "no answer from a parent"}</span>}
            {v.status === "rejected" && v.removal_requested_at && !(v.minor && (v.parent_consent === "declined" || v.parent_consent === "expired")) && <span className="rounded bg-foreground/10 px-1.5 py-0.5 text-xs">withdrawn</span>}
            {status === "pending" && !waitingForParent(v) && v.ai_review_state === "done" && <AiLeadBadge review={v.ai_review} />}
          </div>
          <div className="mt-0.5 text-sm text-muted">
            {v.uploader_name ?? "Anonymous"}{v.language ? ` · speaks ${v.language}` : ""} · {new Date(v.created_at).toLocaleString()}{v.duration_seconds ? ` · ${v.duration_seconds}s` : ""}
          </div>
          {(v.ai_summary ?? v.script?.body) && <p className="mt-2 line-clamp-2 text-sm">{v.ai_summary ?? v.script?.body}</p>}
        </div>
      </Link>
    </li>
  );
  // Pending team requests this viewer may decide (RLS scopes them; their own are excluded).
  const { count: teamRequestCount } = await supabase.from("team_applications").select("id", { count: "exact", head: true }).eq("status", "pending").neq("user_id", viewer.userId);
  // Finished team lead applications (answers plus video) wait for an admin.
  const { count: leadCount } = viewer.isAdmin ? await supabase.from("lead_applications").select("id", { count: "exact", head: true }).eq("status", "submitted") : { count: 0 };
  const requestCount = (teamRequestCount ?? 0) + (leadCount ?? 0);
  // Posted videos whose uploader asked for the post to be taken down (2026-12-09); RLS scopes them to this viewer's teams.
  const { count: removalCount } = await supabase.from("videos").select("id", { count: "exact", head: true }).eq("status", "posted").not("removal_requested_at", "is", null).is("removed_at", null);
  // The teams this viewer leads (admins: all), with their Instagram connection state.
  const { data: areaRows } = await supabase.from("areas").select("*").eq("is_active", true).order("sort_order").order("name");
  const myAreas = ((areaRows ?? []) as Area[]).filter((a) => viewer.isAdmin || viewer.managedAreaIds.includes(a.id));
  const notice = instagramNotice(sp);

  return (
    <>
      <Nav current="review" />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
        <h1 className="text-2xl font-bold">Review</h1>
        <p className="mt-1 text-sm text-muted">{viewer.isAdmin ? "All teams, plus videos with no team." : "Videos sent to the teams you lead."}</p>
        {notice && <p className={`mt-3 rounded-lg border px-3 py-2 text-sm font-medium ${notice.kind === "ok" ? "border-accent/40 text-accent" : "border-danger/40 text-danger"}`}>{notice.text}</p>}
        <Link href="/review/requests" className={`mt-3 inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${requestCount ? "border-gold/50 bg-gold/10 font-semibold" : "border-line text-muted hover:text-foreground"}`}>
          {requestCount ? `${requestCount} ${requestCount === 1 ? "person is" : "people are"} waiting to join a team${viewer.isAdmin ? ", start one or lead one" : ""}` : "Team requests"} ›
        </Link>
        {!!removalCount && (
          <Link href="/review?status=posted" className="mt-3 flex items-center gap-2 rounded-lg border border-danger/50 bg-danger/10 px-3 py-2 text-sm font-semibold text-danger" data-removal-banner>
            {removalCount === 1 ? "Someone asked for their posted video to be taken down" : `${removalCount} people asked for their posted videos to be taken down`} ›
          </Link>
        )}
        <div className="mt-5 flex gap-1 overflow-x-auto rounded-lg border border-line bg-card p-1">
          {TABS.map((t) => (
            <Link key={t.key} href={`/review?status=${t.key}`} className={`whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium ${status === t.key ? "bg-foreground text-background" : "text-muted hover:text-foreground"}`}>{t.label}</Link>
          ))}
        </div>
        {videos.length === 0 ? (
          <p className="mt-10 text-center text-muted">Nothing here.</p>
        ) : (
          <ul className="mt-4 flex flex-col gap-2" data-review-list>{videos.map(row)}</ul>
        )}
        {waiting.length > 0 && (
          <section className="mt-8" data-waiting-parent>
            <h2 className="text-sm font-semibold">Waiting for a parent&rsquo;s permission ({waiting.length})</h2>
            <p className="mt-1 text-xs text-muted">From people aged 13 to 17. Nothing to decide yet: these cannot be approved or posted until a parent or guardian agrees, and they join the list above when one does. A video nobody answers for is withdrawn after 14 days.</p>
            <ul className="mt-3 flex flex-col gap-2">{waiting.map(row)}</ul>
          </section>
        )}
        <div className="mt-10">
          <InstagramConnections areas={myAreas} back="/review" notice={null} />
        </div>
      </main>
    </>
  );
}
