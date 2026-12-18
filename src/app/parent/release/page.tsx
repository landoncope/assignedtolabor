import type { Metadata } from "next";
import { EXPIRE_AFTER_DAYS } from "@/lib/parent-consent";
import { parentReleaseAgree } from "@/lib/release";
import ParentRelease from "../ParentRelease";

export const metadata: Metadata = { title: "A parent's permission: the wording" };

/**
 * The parent release exactly as a parent or guardian reads it, without a video or a
 * link's key (2026-12-18): for anyone who wants to read it first, a lawyer included.
 * A parent's own page (/parent/<token>) shows the same section above the form.
 */
export default function ParentReleasePage() {
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-bold">What a parent or guardian is asked</h1>
        <p className="mt-2 text-[15px] leading-relaxed">
          Someone aged 13 to 17 can send a video to Assigned To Labor, but nothing is shared unless a parent or legal guardian agrees. After the video is sent we email the parent a private link. There they watch the video, read the words below, and answer. Nobody under 13 can take part.
        </p>
        <p className="mt-2 text-sm text-muted">If the parent does nothing, the video is not shared, and it is withdrawn and deleted {EXPIRE_AFTER_DAYS} days after our first email. A parent who agreed can take it back later from the same link.</p>
      </div>
      <ParentRelease />
      <section className="card">
        <h2 className="text-lg font-semibold">How they answer</h2>
        <p className="mt-2 text-sm">They type their full name, tick this sentence, and tap &ldquo;I agree&rdquo;, or tap &ldquo;I don&rsquo;t agree&rdquo;:</p>
        <p className="mt-2 text-sm font-semibold">&ldquo;{parentReleaseAgree("(their child's first name)")}&rdquo;</p>
        <p className="mt-3 text-xs text-muted">We keep their name, the time, the version of these words and the internet address the answer came from as the record. Saying no withdraws the video and deletes its file at once.</p>
      </section>
    </div>
  );
}
