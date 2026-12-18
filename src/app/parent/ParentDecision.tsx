"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { declineParentRelease, signParentRelease } from "./actions";

/**
 * What a parent or guardian does with the link (2026-12-18): type their name, tick that
 * they are the parent and agree, and tap "I agree"; or say no, which withdraws the video
 * and deletes it. `mode` "revoke" is the small way back for a parent who already agreed.
 */
export default function ParentDecision({ token, agreeText, mode = "decide", posted = false }: { token: string; agreeText: string; mode?: "decide" | "revoke"; posted?: boolean }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [confirmNo, setConfirmNo] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  const run = (fn: () => Promise<{ ok: true } | { error: string }>) => {
    setError("");
    start(async () => {
      const r = await fn();
      if ("error" in r) { setError(r.error); return; }
      setConfirmNo(false);
      router.refresh();
    });
  };

  if (mode === "revoke") {
    return (
      <div className="mt-3" data-parent-revoke>
        {confirmNo ? (
          <div className="rounded-lg border border-line p-3">
            <p className="text-sm">{posted ? "Take your permission back? The video is already posted, so we ask the team's lead to delete the post. Copies other people have already shared are beyond our reach." : "Take your permission back? The video is withdrawn and its file deleted now. This cannot be undone."}</p>
            <div className="mt-2 flex gap-2">
              <button type="button" disabled={pending} onClick={() => run(() => declineParentRelease(token))} className="btn-danger flex-1">{pending ? "Working…" : "Yes, take it back"}</button>
              <button type="button" disabled={pending} onClick={() => setConfirmNo(false)} className="btn-secondary flex-1">Keep it</button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirmNo(true)} className="text-sm text-muted underline hover:text-danger">Changed your mind? Take your permission back</button>
        )}
        {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      </div>
    );
  }

  return (
    <section className="card" data-parent-decision>
      <h2 className="text-lg font-semibold">Your answer</h2>
      <label className="mt-3 block">
        <span className="label">Your full name</span>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoComplete="name" placeholder="First and last name" disabled={pending} />
      </label>
      <label className="mt-3 flex cursor-pointer items-start gap-3">
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} disabled={pending} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--color-accent)]" />
        <span className="text-sm font-semibold">{agreeText}</span>
      </label>
      {error && <p className="mt-3 text-sm text-danger">{error}</p>}
      <div className="mt-4 flex flex-col gap-2">
        <button type="button" disabled={pending || !agreed || name.trim().length < 2} onClick={() => run(() => signParentRelease(token, name, agreed))} className="btn-primary py-3">{pending && !confirmNo ? "Saving…" : "I agree"}</button>
        {confirmNo ? (
          <div className="rounded-lg border border-line p-3">
            <p className="text-sm">Say no? The video will not be shared, and its file is deleted now. Your child is told. This cannot be undone.</p>
            <div className="mt-2 flex gap-2">
              <button type="button" disabled={pending} onClick={() => run(() => declineParentRelease(token))} className="btn-danger flex-1">{pending ? "Working…" : "Yes, I don\u2019t agree"}</button>
              <button type="button" disabled={pending} onClick={() => setConfirmNo(false)} className="btn-secondary flex-1">Go back</button>
            </div>
          </div>
        ) : (
          <button type="button" disabled={pending} onClick={() => setConfirmNo(true)} className="btn-secondary">I don&rsquo;t agree</button>
        )}
      </div>
      <p className="mt-3 text-xs text-muted">We keep your name, the time, and the internet address this came from as the record of your answer.</p>
    </section>
  );
}
