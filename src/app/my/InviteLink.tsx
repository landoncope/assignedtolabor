"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, useTransition } from "react";
import { resetInviteLink } from "./actions";

const noop = () => () => {};

/**
 * The team's invite link (2026-12-18, Travis): anyone who opens it and signs in is on the
 * team at once, with no request and no approval. Everyone on the team can copy it; a lead
 * can reset it, which ends every link shared before.
 */
export default function InviteLink({ areaId, team, url, isLead }: { areaId: string; team: string; url: string; isLead: boolean }) {
  const router = useRouter();
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  const canShare = useSyncExternalStore(noop, () => typeof navigator.share === "function", () => false);
  const words = `Join the ${team} team on Assigned To Labor: ${url}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setNote({ ok: true, text: "Copied. Paste it into a text or an email." });
    } catch {
      setNote({ ok: true, text: "Press and hold the link to copy it." });
    }
  }
  async function share() {
    try { await navigator.share({ text: words }); } catch { /* closed without sharing */ }
  }
  function reset() {
    setNote(null);
    start(async () => {
      const r = await resetInviteLink(areaId);
      setAsking(false);
      if ("error" in r) setNote({ ok: false, text: r.error });
      else { setNote({ ok: true, text: "This is a new link. The old one no longer works." }); router.refresh(); }
    });
  }

  return (
    <div className="mt-4 rounded-xl border border-line bg-background px-3 py-3" data-invite={areaId}>
      <div className="label">Invite someone to the team</div>
      <p className="text-sm">Anyone who opens this link and signs in is on the {team} team straight away.</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <code className="min-w-0 basis-full select-all truncate rounded-lg border border-line bg-card px-2.5 py-2 text-xs sm:flex-1 sm:basis-0" data-invite-url>{url}</code>
        <button type="button" onClick={copy} className="btn-primary px-4 py-2">Copy link</button>
        {canShare && <button type="button" onClick={share} className="btn-secondary px-4 py-2">Share</button>}
      </div>
      {isLead && (
        asking ? (
          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
            <span>Make a new link? The one people have now will stop working.</span>
            <button type="button" disabled={pending} onClick={reset} className="font-semibold text-danger underline">Make a new link</button>
            <button type="button" disabled={pending} onClick={() => setAsking(false)} className="underline">Keep this one</button>
          </div>
        ) : (
          <button type="button" onClick={() => setAsking(true)} className="mt-2 text-xs text-muted underline hover:text-foreground">Reset the link</button>
        )
      )}
      {note && <p className={`mt-2 text-xs ${note.ok ? "text-muted" : "text-danger"}`} role="status">{note.text}</p>}
    </div>
  );
}
