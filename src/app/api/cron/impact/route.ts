import { NextResponse, type NextRequest } from "next/server";
import { syncImpactSheet } from "@/lib/impact-sheet";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Reads the shared sheet of channel totals into the dashboard's figures (Vercel cron,
 * every six hours, bearer CRON_SECRET; src/lib/impact-sheet.ts). Does nothing until an
 * admin has pasted the sheet's link on the Admin page. `?dry=1` reads without writing.
 */
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const auth = request.headers.get("authorization") ?? "";
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const dry = request.nextUrl.searchParams.get("dry") === "1";
  try {
    const result = await syncImpactSheet(createAdminClient(), { dry });
    return NextResponse.json({ dry, configured: !!result, ok: result?.ok ?? null, message: result?.message ?? null, rows: result?.rows ?? [] });
  } catch (e) {
    return NextResponse.json({ dry, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
