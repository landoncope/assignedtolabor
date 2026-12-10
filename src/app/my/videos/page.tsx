import type { Metadata } from "next";
import Link from "next/link";
import Nav from "@/components/Nav";
import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { AREA_SUMMARY_COLS, areaLabel, STATUS_LABEL, type VideoWithArea } from "@/lib/types";
import ClaimCard, { type Claimable } from "../ClaimCard";
import RemoveVideo from "./RemoveVideo";

export const metadata: Metadata = { title: "My videos" };

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

/** What became of a video, in the uploader's words. */
function statusLine(v: VideoWithArea): string {
  if (v.removal_requested_at && v.status === "rejected") return "Withdrawn by you";
  if (v.status === "posted" && v.removed_at) return `Taken down ${day(v.removed_at)}`;
  if (v.status === "posted" && v.removal_requested_at) return "Posted · you asked for it to be taken down";
  return STATUS_LABEL[v.status];
}

/**
 * My videos (its own tab since 2026-12-09, Travis): everything this person has sent and
 * what became of it, with a way to take a video back (withdraw it before it is posted,
 * or ask the team to take the post down). An anonymous upload session sees its own too.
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
