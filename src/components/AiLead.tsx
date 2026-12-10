import { REVIEW_CRITERIA, VERDICT_LABEL, type Agreement } from "@/lib/ai-review";
import type { AiReview, AiVerdict } from "@/lib/types";

const TONE: Record<AiVerdict, string> = { post: "bg-accent/10 text-accent", person: "bg-gold/20 text-foreground", no: "bg-danger/10 text-danger" };
const MARK = { ok: ["✓", "text-accent"], concern: ["!", "text-danger font-bold"], unknown: ["?", "text-muted"] } as const;

/** The small mark in the review list. */
export function AiLeadBadge({ review }: { review: AiReview | null }) {
  if (!review) return null;
  return <span className={`shrink-0 rounded px-1.5 py-0.5 text-xs font-medium ${TONE[review.verdict]}`} data-ai-badge={review.verdict}>AI lead: {VERDICT_LABEL[review.verdict].toLowerCase()}</span>;
}

/**
 * The AI lead's recommendation on one video (2026-12-09): what it would do and why,
 * what it checked, and plainly what it did not (it has not watched the video). A
 * recommendation only: the lead's buttons below are what decide.
 */
export function AiLeadCard({ review, waiting, error }: { review: AiReview | null; waiting: boolean; error: string | null }) {
  if (!review) {
    if (error) return <p className="text-xs text-muted" data-ai-lead="none">No AI lead recommendation: {error}</p>;
    return waiting ? <p className="text-xs text-muted" data-ai-lead="waiting">The AI lead&rsquo;s recommendation appears here about a quarter of an hour after upload.</p> : null;
  }
  return (
    <div className="card" data-ai-lead={review.verdict}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="label mb-0">AI lead</span>
        <span className={`rounded px-2 py-0.5 text-sm font-semibold ${TONE[review.verdict]}`}>{VERDICT_LABEL[review.verdict]}</span>
      </div>
      <p className="mt-2 text-sm">{review.reason}</p>
      {review.concerns.length > 0 && (
        <ul className="mt-2 list-disc pl-5 text-sm">
          {review.concerns.map((c) => <li key={c}>{c}</li>)}
        </ul>
      )}
      <details className="mt-2">
        <summary className="cursor-pointer text-xs text-muted">What it checked</summary>
        <ul className="mt-2 flex flex-col gap-1.5 text-xs">
          {REVIEW_CRITERIA.map((c) => {
            const [mark, tone] = MARK[review.checks[c.key] ?? "unknown"];
            return <li key={c.key} className="flex gap-2"><span className={`w-3 shrink-0 text-center ${tone}`} aria-hidden>{mark}</span><span><b>{c.label}.</b> <span className="text-muted">{c.text}</span></span></li>;
          })}
        </ul>
      </details>
      <p className="mt-2 text-xs text-muted">
        A recommendation only: you decide. It read the automatic transcript and {review.saw > 0 ? "saw one frame of the picture" : "did not see the picture"}; it has not watched the video.
      </p>
    </div>
  );
}

const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "–");

/** For admins: how often the AI lead and the people agree so far, and what it is checking against. */
export function AiLeadSummary({ agreement: a }: { agreement: Agreement }) {
  const decided = a.leadsYes.total + a.leadsNo.total;
  return (
    <section id="ai-lead" data-ai-summary>
      <h2 className="text-lg font-semibold">The AI lead (trial)</h2>
      <p className="mt-1 text-sm text-muted">
        An AI reads each video&rsquo;s transcript, sees one frame of its picture and says whether it would post it. For now it only recommends: leads see its answer on the review page, and nothing is approved or posted by it. This is how often it agrees with them.
      </p>
      <div className="card mt-3">
        {a.reviewed === 0 ? (
          <p className="text-sm text-muted">No recommendations yet. They start a few minutes after this goes live and work back through the videos already decided.</p>
        ) : (
          <>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-lg bg-background px-3 py-2">
                <dt className="text-xs text-muted">Videos a lead approved or posted ({a.leadsYes.total})</dt>
                <dd className="text-xl font-bold" data-agree="yes">{pct(a.leadsYes.post, a.leadsYes.total)} <span className="text-sm font-normal text-muted">it would post too</span></dd>
                <dd className="text-xs text-muted">{a.leadsYes.post} would post · {a.leadsYes.person} wanted a person · {a.leadsYes.no} would not post</dd>
              </div>
              <div className="rounded-lg bg-background px-3 py-2">
                <dt className="text-xs text-muted">Videos a lead did not select ({a.leadsNo.total})</dt>
                <dd className="text-xl font-bold" data-agree="no">{pct(a.leadsNo.no + a.leadsNo.person, a.leadsNo.total)} <span className="text-sm font-normal text-muted">it held back too</span></dd>
                <dd className="text-xs text-muted">{a.leadsNo.no} would not post · {a.leadsNo.person} wanted a person · {a.leadsNo.post} would have posted</dd>
              </div>
              <div className="rounded-lg bg-background px-3 py-2">
                <dt className="text-xs text-muted">Waiting for a lead ({a.waiting.total})</dt>
                <dd className="text-xl font-bold">{a.waiting.post} <span className="text-sm font-normal text-muted">it would post</span></dd>
                <dd className="text-xs text-muted">{a.waiting.person} want a person · {a.waiting.no} it would not post</dd>
              </div>
            </dl>
            <p className="mt-2 text-xs text-muted">
              {a.reviewed} videos read so far, {decided} of them already decided by a lead. The number to watch before it is ever allowed to post by itself is the last one in the middle box: videos a lead turned down that it would have posted{a.leadsNo.total ? ` (${a.leadsNo.post} of ${a.leadsNo.total})` : ""}.
            </p>
          </>
        )}
        <details className="mt-3">
          <summary className="cursor-pointer text-sm text-muted">What it checks each video against</summary>
          <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 text-sm">
            {REVIEW_CRITERIA.map((c) => <li key={c.key}><b>{c.label}.</b> {c.text}</li>)}
          </ul>
          <p className="mt-2 text-xs text-muted">This list is a first draft. Tell Landon what to change and the AI lead follows the new list from then on.</p>
        </details>
      </div>
    </section>
  );
}
