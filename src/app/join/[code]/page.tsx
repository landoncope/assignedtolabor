import type { Metadata } from "next";
import Link from "next/link";
import Mark from "@/components/Mark";
import { getViewer } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import LoginForm from "../../login/LoginForm";
import { pendingJoinCode } from "@/lib/join-intents";
import { JoinIntent, JoinNow } from "./JoinClient";

export const metadata: Metadata = { title: "Join the team", robots: { index: false, follow: false } };

type Invite = { area_id: string; area: { id: string; name: string; language: string; instagram_handle: string | null; is_active: boolean } | null };

/**
 * A team's invite link, assignedtolabor.org/join/<code> (2026-12-18, Travis: "a sharable
 * link that had someone create an account and it would automatically assign them to the
 * correct team"). Whoever opens it and signs in with a real account is on the team at
 * once: no request, no approval. The code is looked up with the service role because the
 * code table is closed to browsers; nothing is changed by opening the page.
 */
export default async function JoinPage({ params }: PageProps<"/join/[code]">) {
  const { code: raw } = await params;
  const code = decodeURIComponent(raw).trim().toLowerCase();
  let team: Invite["area"] = null;
  if (/^[a-f0-9]{12}$/.test(code)) {
    const { data } = await createAdminClient().from("team_invites").select("area_id, area:areas(id, name, language, instagram_handle, is_active)").eq("code", code).maybeSingle();
    const area = (data as unknown as Invite | null)?.area ?? null;
    if (area?.is_active) team = area;
  }
  const viewer = await getViewer();
  const signedIn = !!viewer && !viewer.isAnonymous;
  let already = false;
  // Did this person ask for their sign-in link from this team's invite page? Then they are joined without another tap.
  let invited = false;
  if (team && signedIn && viewer) {
    const { count } = await createAdminClient().from("area_members").select("area_id", { count: "exact", head: true }).eq("area_id", team.id).eq("user_id", viewer.userId);
    already = (count ?? 0) > 0;
    if (!already) invited = (await pendingJoinCode(viewer.userId, viewer.email, team.id)) === code;
  }
  const handle = (team?.instagram_handle ?? "").replace(/^@/, "");

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 py-14">
      <Link href="/" className="mb-8 flex items-center gap-2 font-display text-[15px] font-bold tracking-tight text-gold-ink">
        <Mark size={24} />
        <span>Assigned To Labor</span>
      </Link>
      {!team ? (
        <>
          <h1 className="text-3xl uppercase">This link no longer works</h1>
          <p className="mt-3 text-muted">The team may have made a new invite link. Ask the person who sent it to you for the new one.</p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Link href="/my/teams" className="btn-primary">See the teams</Link>
            <Link href="/" className="btn-secondary">Home</Link>
          </div>
        </>
      ) : (
        <>
          <p className="eyebrow">You&rsquo;re invited</p>
          <h1 className="mt-2 text-3xl uppercase sm:text-4xl" data-join-team>Join the {team.name} team</h1>
          <p className="mt-3 text-muted">
            People on the {team.name} team record short videos about their faith in Jesus Christ{team.language ? ` in ${team.language}` : ""}. The team reviews them and shares them on its Instagram channel{handle ? <> (<a href={`https://www.instagram.com/${handle}/`} target="_blank" rel="noreferrer" className="font-medium text-accent">@{handle}</a>)</> : ""}.
          </p>
          {already ? (
            <>
              <p className="mt-6 rounded-xl border border-gold/60 bg-gold/15 px-3 py-2 text-sm" data-already>You&rsquo;re already on this team.</p>
              <Link href="/my" className="btn-primary mt-4 py-3 text-base">Open your dashboard</Link>
            </>
          ) : signedIn && viewer ? (
            <JoinNow code={code} team={team.name} askName={!viewer.profile.display_name} invited={invited} />
          ) : (
            <>
              <JoinIntent code={code} />
              <p className="mt-6 text-sm font-semibold">Create your account, or sign in, and you&rsquo;re on the team.</p>
              <LoginForm next={`/join/${code}`} joinCode={code} />
              <p className="mt-4 text-xs text-muted">By joining you agree to our <Link href="/terms" className="underline">terms</Link> and <Link href="/privacy" className="underline">privacy notice</Link>. Your team and its lead will see your name.</p>
            </>
          )}
        </>
      )}
    </main>
  );
}
