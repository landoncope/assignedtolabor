import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AiLeadCard } from "@/components/AiLead";
import Nav from "@/components/Nav";
import VideoPlayer from "@/components/VideoPlayer";
import { requireManager } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { reviewConfigured } from "@/lib/ai-review";
import { captionsConfigured } from "@/lib/captions";
import { isCueList } from "@/lib/caption-cues";
import { describeCapture, pictureWarning } from "@/lib/capture-meta";
import { RELEASE_FIRST_ASKED } from "@/lib/release";
import { renderCurrent } from "@/lib/render-state";
import { AREA_SUMMARY_COLS, areaLabel, STATUS_LABEL, waitingForParent, type Area, type VideoWithArea } from "@/lib/types";
import ReviewActions from "./ReviewActions";

export const metadata: Metadata = { title: "Review video" };

/** "tgl" -> "Tagalog" where the runtime knows the code; the code itself otherwise. */
function languageName(code: string): string {
  if (code === "tgl" || code === "tl") return "Tagalog"; // ICU says "Filipino" for these; the team is called Tagalog
  try { return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code; } catch { return code; }
}

export default async function ReviewVideoPage({ params }: PageProps<"/review/[id]">) {
  const { id } = await params;
  const viewer = await requireManager(`/review/${id}`);
  const supabase = await createClient();
  const [{ data: video }, { data: areas }] = await Promise.all([
    supabase.from("videos").select(`*, area:areas(${AREA_SUMMARY_COLS})`).eq("id", id).maybeSingle(),
    supabase.from("areas").select("*").eq("is_active", true).order("sort_order").order("name"),
  ]);
  if (!video) notFound();
  const v = video as VideoWithArea;
  const script = v.script;
  const caption = [script?.hook, script?.body, script?.cta].filter(Boolean).join("\n\n");
  // What the render step draws (2026-11-01), previewed over the player: for a video still to
  // be posted, its current cues and headline; for a posted one, only what was drawn into it.
  const cues = v.captions_on && isCueList(v.caption_cues) ? v.caption_cues : [];
  // Whose word the "under 18" is: the uploader's own birth date, or a lead's doubt ("looks under 18"),
  // which a lead can also undo. That mark lives with the consent record, which no browser session
  // reads; RLS has just shown this viewer the video, so the server may look it up for them.
  const { data: consentRow } = v.minor ? await createAdminClient().from("video_consents").select("flagged_at").eq("video_id", v.id).maybeSingle() : { data: null };
  const leadHeld = !!(consentRow as { flagged_at: string | null } | null)?.flagged_at;
  const who = leadHeld ? "A team lead thinks this person may be under 18." : "Aged 13 to 17.";
  const overlay = v.status === "posted"
    ? (v.render_meta ? { cues: v.render_meta.cues ? cues : [], headline: v.render_meta.headline ? (v.headline ?? null) : null, lang: v.transcript_language } : null)
    : v.status === "rejected" ? null : { cues, headline: (v.headline ?? v.ai_headline ?? "").trim() || null, lang: v.transcript_language };

  return (
    <>
      <Nav current="review" />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
        <Link href="/review" className="text-sm text-muted hover:text-foreground">‹ Back to review</Link>
        <div className="mt-4 grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div>
            <VideoPlayer videoId={v.id} poster={v.thumbnail} overlay={overlay} />
          </div>
          <div className="flex flex-col gap-4">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-muted">{STATUS_LABEL[v.status]}</div>
              <h1 className="mt-1 text-xl font-bold">{areaLabel(v.area)}</h1>
              <p className="text-sm text-muted">
                From {v.uploader_name ?? "Anonymous"}{v.language ? ` · speaks ${v.language}` : ""} · {new Date(v.created_at).toLocaleString()}
                {v.duration_seconds ? ` · ${v.duration_seconds}s` : ""}{v.file_size ? ` · ${(v.file_size / 1048576).toFixed(1)} MB` : ""}
              </p>
              {/* The release (2026-12-09): what covers this upload. Videos sent before it was asked came in under the two consent screens only. */}
              <p className="mt-1 text-xs text-muted" data-release>
                {v.release_version
                  ? <>Release agreed{v.release_accepted_at ? ` ${new Date(v.release_accepted_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}` : ""} (permission to use their words, voice, image and likeness).</>
                  : v.created_at.slice(0, 10) < RELEASE_FIRST_ASKED
                    ? <>Sent before the release was asked ({RELEASE_FIRST_ASKED}); it came in under the earlier consent screens.</>
                    : <span className="font-semibold text-gold-ink">No release on file for this upload.</span>}
              </p>
              {/* Age and a parent's permission (2026-12-18). The birth date itself is not ours to show: only what it means. */}
              <p className="mt-1 text-xs text-muted" data-consent>
                {v.minor
                  ? v.parent_consent === "signed"
                    ? <>{who} <b className="text-foreground">Parent&rsquo;s permission: {v.parent_signed_name ?? "given"}{v.parent_signed_at ? `, ${new Date(v.parent_signed_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}` : ""}.</b></>
                    : v.parent_consent === "declined" ? <>{who} A parent or guardian did not give permission.</>
                    : v.parent_consent === "expired" ? <>{who} No parent or guardian answered within 14 days.</>
                    : <span className="font-semibold text-gold-ink">{who} Waiting for a parent&rsquo;s permission: {v.parent_asked_at ? `asked ${new Date(v.parent_asked_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}` : "not asked yet (the person has not given a parent's email)"}.</span>
                  : v.age_declared_at ? <>Gave a birth date that makes them 18 or older.</> : <>Sent before birth dates were asked (2026-12-18).</>}
              </p>
              {v.uploader_instagram && (
                <p className="mt-1 text-xs text-muted" data-uploader-instagram>Asked to be a collaborator on the post as <a href={`https://www.instagram.com/${v.uploader_instagram}/`} target="_blank" rel="noreferrer" className="text-accent underline">@{v.uploader_instagram}</a>.</p>
              )}
              {v.capture_meta && (
                <div className="mt-2 text-xs text-muted">
                  {pictureWarning(v.capture_meta) && <p className="mb-1 font-semibold text-red-600">{pictureWarning(v.capture_meta)}</p>}
                  <p>Recorded on {describeCapture(v.capture_meta)}.</p>
                  {v.capture_meta.events.length > 0 && (
                    <ul className="mt-1 list-disc pl-4">
                      {v.capture_meta.events.slice(0, 8).map((e, i) => <li key={i}>{e}</li>)}
                      {v.capture_meta.events.length > 8 && <li>and {v.capture_meta.events.length - 8} more</li>}
                    </ul>
                  )}
                </div>
              )}
            </div>
            {caption ? (
              <div className="card">
                <div className="label">Script</div>
                <p className="whitespace-pre-line text-sm leading-relaxed">{caption}</p>
              </div>
            ) : (
              <p className="text-sm text-muted">No script. The uploader improvised.</p>
            )}
            {v.ai_summary && (
              <div className="card">
                <div className="label">What they say</div>
                <p className="text-sm">{v.ai_summary}</p>
                {v.transcript && (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-xs text-muted">Transcript ({v.transcript_language ? `${languageName(v.transcript_language)}, ` : ""}automatic, may contain mistakes)</summary>
                    <p className="mt-1 whitespace-pre-line text-xs text-muted">{v.transcript}</p>
                  </details>
                )}
              </div>
            )}
            {!v.ai_summary && v.caption_state === null && captionsConfigured() && v.storage_path && !v.file_purged_at && (v.status === "pending" || v.status === "approved") && (
              <p className="text-xs text-muted">A suggested caption and a one-line summary are being prepared; they appear here a few minutes after upload.</p>
            )}
            {(v.caption_state === "failed" || v.caption_state === "skipped") && v.caption_error && (
              <p className="text-xs text-muted">No suggested caption: {v.caption_error}</p>
            )}
            <AiLeadCard
              review={v.ai_review_state === "done" ? v.ai_review : null}
              waiting={reviewConfigured() && v.ai_review_state === null && (v.status === "pending" || v.status === "approved") && !waitingForParent(v)}
              error={v.ai_review_state === "failed" || v.ai_review_state === "skipped" ? v.ai_review_error : null}
            />
            {v.uploader_note && <div className="card"><div className="label">Note from uploader</div><p className="text-sm">{v.uploader_note}</p></div>}
            {v.rejection_note && <div className="card"><div className="label">{v.removal_requested_at && v.status === "rejected" ? "Withdrawn" : "Reason not selected"}</div><p className="text-sm">{v.rejection_note}{v.removal_reason && v.status === "rejected" ? ` Their words: “${v.removal_reason}”` : ""}</p></div>}
            <ReviewActions video={v} areas={(areas ?? []) as Area[]} caption={caption} isAdmin={viewer.isAdmin} canConnect={viewer.isAdmin || (!!v.area_id && viewer.managedAreaIds.includes(v.area_id))} canPrepare={captionsConfigured() && !!v.storage_path && !v.file_purged_at} renderCurrent={renderCurrent(v)} leadHeld={leadHeld} />
          </div>
        </div>
      </main>
    </>
  );
}
