import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Invite links, the email path (supabase/migrations/20261218113000_join_intents.sql and
 * 20261218200000_join_intent_once.sql): a note that an address was typed on a team's
 * invite page a short while ago. Server only, and NOT a server action: the function here
 * takes a user id and an address as given, so it must never be callable from a browser.
 *
 * The note only ever FORWARDS, and only once. Anyone holding a team's link can type any
 * address on its invite page, so the note proves nothing about what the address's owner
 * wants: it sends them to the invite page, where joining is their own tap. (Until the
 * evening of 2026-12-18 it also joined them without one, which let a link holder put
 * someone else on a team.)
 */

/** How long a typed address stays "invited to this team". */
const INTENT_HOURS = 2;
export const freshSince = () => new Date(Date.now() - INTENT_HOURS * 3600_000).toISOString();
/** A note that has forwarded someone keeps the same address from being noted for that team again for this long. */
export const REARM_HOURS = 24;

/**
 * The live invite code of a team this address was noted for a short while ago and is not
 * on yet, or null. Taking it uses the note up: the dashboard sends the person to the
 * invite page with it once, and opens as usual from then on.
 */
export async function takePendingJoin(userId: string, emailRaw: string | null): Promise<string | null> {
  const email = (emailRaw ?? "").trim().toLowerCase();
  if (!email) return null;
  const db = createAdminClient();
  const { data: intents } = await db.from("team_join_intents").select("area_id").eq("email", email).is("used_at", null).gte("created_at", freshSince()).order("created_at", { ascending: false }).limit(5);
  for (const it of (intents ?? []) as { area_id: string }[]) {
    const [{ count }, { data: inv }] = await Promise.all([
      db.from("area_members").select("area_id", { count: "exact", head: true }).eq("area_id", it.area_id).eq("user_id", userId),
      db.from("team_invites").select("code, area:areas(is_active)").eq("area_id", it.area_id).maybeSingle(),
    ]);
    const live = inv as unknown as { code: string; area: { is_active: boolean } | null } | null;
    if ((count ?? 0) > 0 || !live?.area?.is_active) { await db.from("team_join_intents").delete().eq("email", email).eq("area_id", it.area_id); continue; }
    await db.from("team_join_intents").update({ used_at: new Date().toISOString() }).eq("email", email).eq("area_id", it.area_id);
    return live.code;
  }
  return null;
}
