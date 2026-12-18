"use server";

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/**
 * Join a team with its invite link's code (2026-12-18). The database does the deciding
 * (join_team_by_code: a real account, a live code, an active team); this only passes the
 * code on, and keeps the name a new person typed so the team sees who joined.
 */
export async function joinTeam(code: string, nameRaw: string): Promise<{ ok: true; team: string } | { error: string }> {
  const v = await getViewer();
  if (!v || v.isAnonymous) return { error: "Sign in first, then open the link again." };
  const supabase = await createClient();
  const name = String(nameRaw ?? "").trim().slice(0, 80);
  if (name && !v.profile.display_name) await supabase.from("profiles").update({ display_name: name }).eq("id", v.userId);
  const { data, error } = await supabase.rpc("join_team_by_code", { invite: String(code ?? "") });
  if (error) return { error: error.message };
  const row = (Array.isArray(data) ? data[0] : data) as { team: string } | null | undefined;
  if (!row) return { error: "This invite link no longer works. Ask the person who sent it for a new one." };
  revalidatePath("/my");
  return { ok: true, team: row.team };
}
