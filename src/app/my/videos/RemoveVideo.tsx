"use client";

import { useState, useTransition } from "react";
import { requestRemoval } from "../actions";

/**
 * "Remove my video" (2026-12-09, Travis). Before it is posted the video is withdrawn on
 * the spot and its file deleted. Once posted, only the Instagram app can delete a Reel,
 * so this asks the team's lead to; the uploader is emailed when it is down.
 */
export default function RemoveVideo({ videoId, posted, handle }: { videoId: string; posted: boolean; handle: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const where = handle ? `@${handle}` : "the team's account";

  if (!open) {
    return <button type="button" onClick={() => setOpen(true)} className="mt-2 block text-sm text-muted underline hover:text-danger" data-remove>{posted ? "Ask to have it taken down" : "Withdraw this video"}</button>;
  }
  return (
    <div className="mt-3 rounded-lg border border-line p-3" data-remove-form>
      <p className="text-sm">
        {posted
          ? <>Take this video down from {where}? We ask the team&rsquo;s lead to delete the post, and email you when it is done. Copies other people have already shared are beyond our reach.</>
          : <>Withdraw this video? It will not be posted, and its file is deleted now. This cannot be undone.</>}
      </p>
      <textarea className="input mt-2 min-h-16 text-sm" placeholder={posted ? "Anything the team should know (optional)" : "Why (optional)"} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} disabled={pending} />
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      <div className="mt-2 flex gap-2">
        <button
          type="button" disabled={pending} className="btn-danger flex-1"
          onClick={() => { setError(""); start(async () => { const r = await requestRemoval(videoId, reason); if ("error" in r) setError(r.error); else setOpen(false); }); }}
        >
          {pending ? "Working…" : posted ? "Yes, ask them to take it down" : "Yes, withdraw it"}
        </button>
        <button type="button" disabled={pending} onClick={() => setOpen(false)} className="btn-secondary flex-1">Keep it</button>
      </div>
    </div>
  );
}
