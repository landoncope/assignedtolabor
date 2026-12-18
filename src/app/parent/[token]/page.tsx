import type { Metadata } from "next";
import VideoPlayer from "@/components/VideoPlayer";
import { childName, EXPIRE_AFTER_DAYS, loadByToken } from "@/lib/parent-consent";
import { parentReleaseAgree } from "@/lib/release";
import { createAdminClient } from "@/lib/supabase/admin";
import { areaLabel } from "@/lib/types";
import ParentDecision from "../ParentDecision";
import ParentRelease from "../ParentRelease";

export const metadata: Metadata = { title: "A parent's permission" };
export const dynamic = "force-dynamic";

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) : "");

/**
 * Where the link in our email to a parent or guardian leads (2026-12-18, Travis). No
 * account: the token is the key (src/lib/parent-consent.ts). They see who sent the
 * video and for which channel, watch it, read the release, and agree with their name
 * or say no. Afterwards the same link shows what they answered and lets them take a
 * yes back.
 */
export default async function ParentPage({ params }: PageProps<"/parent/[token]">) {
  const { token } = await params;
  const found = await loadByToken(createAdminClient(), token);
  if (!found) {
    return (
      <div className="card" data-parent-state="none">
        <h1 className="text-xl font-bold">This link does not work any more</h1>
        <p className="mt-2 text-sm text-muted">It may have been replaced by a newer email, or the request has ended. If your child is still waiting for your answer, ask them to send it again from My videos. Nothing is shared without a parent&rsquo;s agreement.</p>
      </div>
    );
  }
  const { consent, video } = found;
  const named = !!(video.uploader_name ?? "").trim();
  const child = childName(video.uploader_name, "your child");
  const Child = named ? child : "Your child";
  const handle = (video.area?.instagram_handle ?? "").replace(/^@/, "");
  const channel = video.area ? `the ${areaLabel(video.area)} channel` : "a channel";
  const playable = !!video.storage_path && !video.file_purged_at;
  const player = playable && <div className="mx-auto w-full max-w-xs"><VideoPlayer videoId={video.id} poster={video.thumbnail} endpoint={`/api/parent/${token}/playback-url`} /></div>;

  // Answered, or closed some other way.
  if (consent.status === "signed") {
    const posted = video.status === "posted";
    const down = posted && !!video.removed_at;
    const asked = posted && !!video.removal_requested_at && !down;
    return (
      <div className="flex flex-col gap-4" data-parent-state="signed">
        <div className="card">
          <h1 className="text-xl font-bold">Thank you{consent.signed_name ? `, ${consent.signed_name}` : ""}</h1>
          <p className="mt-2 text-sm">You gave your permission for {named ? `${child}'s` : "your child's"} video on {day(consent.decided_at)}.</p>
          <p className="mt-2 text-sm text-muted">
            {video.status === "rejected" ? "The team decided not to share this video, or it was withdrawn. Nothing was posted."
              : down ? `The post was taken down on ${day(video.removed_at)}.`
              : asked ? "You asked for the post to be taken down. The team's lead deletes it in Instagram; that can take a day or two."
              : posted ? <>The team has posted it{handle ? <> on <b>@{handle}</b></> : ""}.{video.post_url ? <> <a href={video.post_url} target="_blank" rel="noreferrer" className="text-accent underline">See the post</a></> : ""}</>
              : `It is now with the volunteer team of ${channel}, who decide whether to share it${handle ? ` on @${handle}` : ""}.`}
          </p>
          {video.status !== "rejected" && !down && !asked && <ParentDecision token={token} agreeText="" mode="revoke" posted={posted} />}
        </div>
        {player}
      </div>
    );
  }
  if (consent.status !== "sent" || video.status !== "pending") {
    return (
      <div className="card" data-parent-state={consent.status === "declined" ? "declined" : "closed"}>
        <h1 className="text-xl font-bold">{consent.status === "declined" ? "The video was withdrawn" : "This request has ended"}</h1>
        <p className="mt-2 text-sm text-muted">
          {consent.status === "declined"
            ? "You did not give permission (or took it back), so the video is not shared and its file has been deleted. Thank you for answering."
            : `The video is no longer waiting for an answer: it was withdrawn, or ${EXPIRE_AFTER_DAYS} days passed. It is not shared, and its file is deleted.`}
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4" data-parent-state="open">
      <div>
        <h1 className="text-2xl font-bold">{Child} would like to share a video</h1>
        <p className="mt-2 text-[15px] leading-relaxed">
          {Child} recorded a short video about their faith for <b>{channel}</b> of Assigned To Labor, a volunteer project that shares short videos of faith in Jesus Christ on social media{handle ? <> (this channel is <a href={`https://www.instagram.com/${handle}/`} target="_blank" rel="noreferrer" className="text-accent underline">@{handle}</a> on Instagram)</> : ""}.
          Because {named ? child : "they"} told us they are under 18, <b>nothing is shared unless you agree.</b>
        </p>
        <p className="mt-2 text-sm text-muted">Watch the video, read what you would be agreeing to, and answer below. If you do nothing, the video is not shared, and it is withdrawn {EXPIRE_AFTER_DAYS} days after our first email.</p>
      </div>
      {player || <p className="card text-sm text-muted">The video file is not available right now.</p>}
      <ParentRelease />
      <ParentDecision token={token} agreeText={parentReleaseAgree(named ? child : null)} />
      <p className="text-xs text-muted">If you agree, a volunteer team lead still watches the video and decides whether to share it. Not every video is posted.</p>
    </div>
  );
}
