import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Invite links, the email path (supabase/migrations/20261218113000_join_intents.sql): a
 * note that an address was typed on a team's invite page a short while ago. Server only,
 * and NOT a server action: the functions here take a user id and an address as given, so
 * they must never be callable from a browser.
 */

/** How long a typed address stays "invited to this team". */
const INTENT_HOURS = 2;
export const freshSince = () => new Date(Date.now() - INTENT_HOURS * 3600_000).toISOString();

/**
 * The live invite code of a team this address was invited to a short while ago and is
 * not on yet, or null. The dashboard uses it to send a just-signed-in person on to the
 * invite page; the invite page uses it to join them without another tap.
 */
export async function pendingJoinCode(userId: string, emailRaw: string | null, onlyAreaId?: string): Promise<string | null> {
  const email = (emailRaw ?? "").trim().toLowerCase();
  if (!email) return null;
  const db = createAdminClient();
  let q = db.from("team_join_intents").select("area_id").eq("email", email).gte("created_at", freshSince()).order("created_at", { ascending: false }).limit(5);
  if (onlyAreaId) q = q.eq("area_id", onlyAreaId);
  const { data: intents } = await q;
  for (const it of (intents ?? []) as { area_id: string }[]) {
    const [{ count }, { data: inv }] = await Promise.all([
      db.from("area_members").select("area_id", { count: "exact", head: true }).eq("area_id", it.area_id).eq("user_id", userId),
      db.from("team_invites").select("code, area:areas(is_active)").eq("area_id", it.area_id).maybeSingle(),
    ]);
    const live = inv as unknown as { code: string; area: { is_active: boolean } | null } | null;
    if ((count ?? 0) > 0 || !live?.area?.is_active) { await db.from("team_join_intents").delete().eq("email", email).eq("area_id", it.area_id); continue; }
    return live.code;
  }
  return null;
}

