import { NextResponse } from "next/server";
import { loadByToken } from "@/lib/parent-consent";
import { createAdminClient } from "@/lib/supabase/admin";

const TTL_SECONDS = 60 * 60;

/**
 * A signed playback URL for the video a parent is asked about (2026-12-18). The parent
 * has no account: the token in their link is the key, checked against the consent
 * record, and the file is signed with the service role. Only while the request is open
 * or agreed to, and the file is still there.
 */
export async function GET(_req: Request, ctx: RouteContext<"/api/parent/[token]/playback-url">) {
  const { token } = await ctx.params;
  const db = createAdminClient();
  const found = await loadByToken(db, token);
  if (!found) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { consent, video } = found;
  if (consent.status !== "sent" && consent.status !== "signed") return NextResponse.json({ error: "This request is closed." }, { status: 410 });
  if (video.file_purged_at || !video.storage_path) return NextResponse.json({ error: "This video file has been removed." }, { status: 410 });
  const { data: signed, error } = await db.storage.from("videos").createSignedUrl(video.storage_path, TTL_SECONDS);
  if (error || !signed) return NextResponse.json({ error: error?.message ?? "Could not sign URL" }, { status: 500 });
  return NextResponse.json({ url: signed.signedUrl }, { headers: { "cache-control": "no-store" } });
}
