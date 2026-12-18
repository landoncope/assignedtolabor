"use server";

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { freshSince } from "@/lib/join-intents";
import { createClient } from "@/lib/supabase/server";

/**
 * Called by the invite page just before it asks for a sign-in link by email: notes that
 * this address was invited to the team, so that whichever browser the sign-in link is
 * opened in, the dashboard sends the person on to finish joining. Needs a live code; says
 * nothing back (the form goes on to send the link either way).
 */
export async function rememberJoin(code: string, emailRaw: string): Promise<void> {
  const email = String(emailRaw ?? "").trim().toLowerCase();
  const invite = String(code ?? "").trim().toLowerCase();
  if (!/^[a-f0-9]{12}$/.test(invite) || !/^[^\s@]{1,64}@[^\s@]{1,190}$/.test(email)) return;
  const db = createAdminClient();
  const { data } = await db.from("team_invites").select("area_id, area:areas(is_active)").eq("code", invite).maybeSingle();
  const row = data as unknown as { area_id: string; area: { is_active: boolean } | null } | null;
  if (!row?.area?.is_active) return;
  // A room of people joining at once is fine; a script filling the table is not.
  const { count } = await db.from("team_join_intents").select("email", { count: "exact", head: true }).eq("area_id", row.area_id).gte("created_at", freshSince());
  if ((count ?? 0) >= 500) return;
  await db.from("team_join_intents").delete().lt("created_at", new Date(Date.now() - 86400_000).toISOString());
  await db.from("team_join_intents").upsert({ email, area_id: row.area_id, created_at: new Date().toISOString() });
}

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
  const row = (Array.isArray(data) ? data[0] : data) as { area_id: string; team: string } | null | undefined;
  // Whatever came of it, the note that this address was invited has done its work.
  if (v.email) {
    const db = createAdminClient();
    const q = db.from("team_join_intents").delete().eq("email", v.email.toLowerCase());
    await (row ? q.eq("area_id", row.area_id) : q);
  }
  if (!row) return { error: "This invite link no longer works. Ask the person who sent it for a new one." };
  revalidatePath("/my");
  return { ok: true, team: row.team };
}
