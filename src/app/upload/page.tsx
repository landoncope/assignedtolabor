import type { Metadata } from "next";
import type { AgeStatus } from "@/lib/age";
import { getViewer } from "@/lib/auth";
import { RELEASE_VERSION } from "@/lib/release";
import { createClient } from "@/lib/supabase/server";
import type { Area, AreaSummary } from "@/lib/types";
import UploadFlow from "./UploadFlow";

export const metadata: Metadata = { title: "Record a video" };

export default async function UploadPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("areas")
    .select("id, name, language, instagram_handle, is_active, sort_order, created_at")
    .eq("is_active", true)
    .order("sort_order")
    .order("name");
  const areas = (data ?? []) as Area[];
  // Signed-in members (and leads) can send a video straight to one of their teams.
  const viewer = await getViewer();
  const myTeams: AreaSummary[] = [];
  if (viewer && !viewer.isAnonymous) {
    const { data: mem } = await supabase.from("area_members").select("area:areas(id, name, language, instagram_handle)").eq("user_id", viewer.userId);
    const seen = new Set<string>();
    for (const m of (mem ?? []) as unknown as { area: AreaSummary | null }[]) {
      if (m.area && !seen.has(m.area.id)) { seen.add(m.area.id); myTeams.push(m.area); }
    }
    for (const a of areas) if (viewer.managedAreaIds.includes(a.id) && !seen.has(a.id)) { seen.add(a.id); myTeams.push(a); }
  }
  // Asked once (2026-12-09): the release, and the person's own Instagram handle. An anonymous
  // session has a profile too, so the same browser is not asked twice.
  const released = viewer?.profile.release_version === RELEASE_VERSION;
  // Age (2026-12-18): an account that gave its birth date is not asked again; an anonymous
  // session is asked at every upload (a phone gets passed around), unless it is the one
  // that answered "under 13" in the last day, which stays stopped.
  let age: AgeStatus = "unknown";
  if (viewer) {
    const { data: status } = await supabase.rpc("my_age_status");
    const known = status === "adult" || status === "minor" || status === "under13" ? (status as AgeStatus) : "unknown";
    age = viewer.isAnonymous ? (known === "under13" ? "under13" : "unknown") : known;
  }
  return <UploadFlow areas={areas} myTeams={myTeams} signedIn={!!viewer && !viewer.isAnonymous} released={released} myInstagram={viewer?.profile.instagram_handle ?? null} age={age} />;
}
