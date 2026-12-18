import type { Metadata } from "next";
import Link from "next/link";
import Nav from "@/components/Nav";
import ParentAsk from "@/components/ParentAsk";
import { getViewer } from "@/lib/auth";
import { maskEmail, SENDS_PER_VIDEO } from "@/lib/parent-consent";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { AREA_SUMMARY_COLS, areaLabel, STATUS_LABEL, waitingForParent, type VideoWithArea } from "@/lib/types";
import ClaimCard, { type Claimable } from "../ClaimCard";
import RemoveVideo from "./RemoveVideo";

export const metadata: Metadata = { title: "My videos" };

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

/** What became of a video, in the uploader's words. */
function statusLine(v: VideoWithArea): string {
  // A minor's video (2026-12-18): what the parent's answer, or the lack of one, did to it.
  if (v.minor && v.status === "rejected" && v.parent_consent === "declined") return "Withdrawn: a parent or guardian did not agree";
  if (v.minor && v.status === "rejected" && v.parent_consent === "expired") return "Withdrawn: no parent's OK within 14 days";
  if (v.status === "pending" && waitingForParent(v)) return v.parent_consent === "sent" ? "Waiting for your parent's OK" : "Needs your parent's OK";
  if (v.status === "pending" && v.minor) return "Your parent agreed · awaiting review";
  if (v.removal_requested_at && v.status === "rejected") return "Withdrawn by you";
  if (v.status === "posted" && v.removed_at) return `Taken down ${day(v.removed_at)}`;
  if (v.status === "posted" && v.removal_requested_at) return "Posted · you asked for it to be taken down";
  return STATUS_LABEL[v.status];
}

/**
 * My videos (its own tab since 2026-12-09, Travis): everything this person has sent and
 * what became of it, with a way to take a video back (withdraw it before it is posted,
 * or ask the team to take the post down). An anonymous upload session sees its own too.
 * A video from someone of 13 to 17 carries the parent step here until a parent has
 * answered (2026-12-18): give their email, send it again, and how to ask them.
 */
export default async function MyVideosPage() {
  const viewer = await getViewer();
  const supabase = await createClient();
  const signedIn = !!viewer && !viewer.isAnonymous;
  const { data } = await supabase
    .from("videos")
    .select(`*, area:areas(${AREA_SUMMARY_COLS})`)
    .eq("user_id", viewer?.userId ?? "")
    .order("created_at", { ascending: false });
  const videos = (data ?? []) as VideoWithArea[];
  // Uploads an anonymous session made with this account's email, before the person signed in.
  const { data: claimable } = signedIn ? await supabase.rpc("claimable_uploads") : { data: null };
  const toClaim = (claimable ?? []) as Claimable[];
  // The parent step for videos still waiting: the address asked comes back masked, never whole,
  // and a lead's "looks under 18" is told apart from the uploader's own birth date. Read with
  // the service role for this person's own videos only; no browser session reads that table.
  const waiting = videos.filter((v) => v.status === "pending" && waitingForParent(v));
  const asks = new Map<string, { sentTo: string | null; sendsLeft: number; flagged: boolean }>();
  if (viewer && waiting.length) {
    const { data: rows } = await createAdminClient().from("video_consents").select("video_id, parent_email, sends, first_sent_at, flagged_at").in("video_id", waiting.map((v) => v.id));
    for (const r of (rows ?? []) as { video_id: string; parent_email: string | null; sends: number; first_sent_at: string | null; flagged_at: string | null }[]) {
      asks.set(r.video_id, { sentTo: r.first_sent_at ? maskEmail(r.parent_email) : null, sendsLeft: Math.max(0, SENDS_PER_VIDEO - r.sends), flagged: !!r.flagged_at });
    }
  }

  return (
    <>
      <Nav current="videos" />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold">My videos</h1>
          <Link href="/upload" className="btn-primary">Record a video</Link>
        </div>
        {toClaim.length > 0 && <ClaimCard videos={toClaim} />}
        {viewer?.isAnonymous && (
          <p className="mt-3 text-sm text-muted">You&apos;re not signed in. These videos are tied to this browser only. <Link href="/login" className="underline">Sign in</Link> to keep them, set an upload goal and see your team.</p>
        )}
        {videos.length === 0 ? (
          <p className="mt-10 text-center text-muted">No videos yet.</p>
        ) : (
          <ul className="mt-5 flex flex-col gap-3">
            {videos.map((v) => {
              const gone = (v.status === "posted" && !!v.removed_at) || (v.status === "rejected" && !!v.removal_requested_at);
              const ask = v.status === "pending" && waitingForParent(v) ? (asks.get(v.id) ?? { sentTo: null, sendsLeft: SENDS_PER_VIDEO, flagged: false }) : null;
              const handle = (v.area?.instagram_handle ?? "").replace(/^@/, "");
              return (
                <li key={v.id} className="card flex gap-4" data-video={v.id}>
                  {v.thumbnail
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={v.thumbnail} alt="" className="h-20 w-14 shrink-0 rounded-md object-cover" />
                    : <div className="h-20 w-14 shrink-0 rounded-md bg-line" />}
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold" data-status>{statusLine(v)}</div>
                    <div className="mt-0.5 text-sm text-muted">{v.language ? `${v.language} · ` : ""}{areaLabel(v.area)} · {new Date(v.created_at).toLocaleDateString()}</div>
                    {v.script?.body && <p className="mt-2 line-clamp-2 text-sm">{v.script.body}</p>}
                    {v.status === "rejected" && v.rejection_note && !v.removal_requested_at && <p className="mt-2 text-sm text-muted">Note from the team: {v.rejection_note}</p>}
                    {v.minor && v.parent_consent === "signed" && v.parent_signed_at && <p className="mt-2 text-sm text-muted" data-parent-signed>A parent or guardian agreed on {day(v.parent_signed_at)}.</p>}
                    {v.minor && v.status === "rejected" && (v.parent_consent === "declined" || v.parent_consent === "expired") && <p className="mt-2 text-sm text-muted">Its file has been deleted. You are welcome to record another and ask again.</p>}
                    {ask && <ParentAsk videoId={v.id} teamName={v.area?.name ?? null} tone="light" sentTo={ask.sentTo} sendsLeft={ask.sendsLeft} flagged={ask.flagged} />}
                    {v.status === "posted" && v.post_url && !v.removed_at && <a href={v.post_url} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm text-accent underline">See the post</a>}
                    {v.status === "posted" && v.removal_requested_at && !v.removed_at && (
                      <p className="mt-2 text-sm text-muted">You asked on {day(v.removal_requested_at)}. The team&rsquo;s lead takes it down in Instagram; we email you when it is done.</p>
                    )}
                    {!gone && !(v.status === "posted" && v.removal_requested_at) && v.status !== "rejected" && (
                      <RemoveVideo videoId={v.id} posted={v.status === "posted"} handle={handle} />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </>
  );
}
