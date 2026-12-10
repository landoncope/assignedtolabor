import { NextResponse, type NextRequest } from "next/server";
import { reviewConfigured, sweepReviews } from "@/lib/ai-review";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * The AI lead's sweep (Vercel cron, every 3 minutes, bearer CRON_SECRET): a
 * recommendation for a few videos per run (src/lib/ai-review.ts). It only writes its
 * recommendation; nothing is approved, declined or posted here. Does nothing without
 * ANTHROPIC_API_KEY, or with AI_REVIEW_DISABLED=1. `?dry=1` reports what it would do;
 * `?only=<id>,<id>` limits the sweep to those videos (tests; re-running one by hand).
 */
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  const auth = request.headers.get("authorization") ?? "";
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const dry = request.nextUrl.searchParams.get("dry") === "1";
  if (!reviewConfigured()) return NextResponse.json({ dry, configured: false, results: [] });
  const only = (request.nextUrl.searchParams.get("only") ?? "").split(",").map((s) => s.trim()).filter((s) => /^[0-9a-f-]{36}$/.test(s));
  const failures: string[] = [];
  let results: Awaited<ReturnType<typeof sweepReviews>> = [];
  try { results = await sweepReviews(createAdminClient(), dry, only.length ? { only } : {}); } catch (e) { failures.push(`sweep: ${e instanceof Error ? e.message : String(e)}`); }
  return NextResponse.json({ dry, configured: true, results, failures });
}
