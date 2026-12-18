"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { joinTeam } from "../actions";

const KEY = "atl-join";
const FRESH_MS = 2 * 3600_000;
const noop = () => () => {};

/** Did this browser open this invite link while signed out, a short while ago? */
function hasIntent(code: string): boolean {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return false;
    const v = JSON.parse(raw) as { code?: string; at?: number };
    return v.code === code && typeof v.at === "number" && Date.now() - v.at < FRESH_MS;
  } catch { return false; }
}

/**
 * Shown to a visitor who is not signed in yet: remembers on this device that they came
 * through the link, so that once they have signed in they are put on the team without
 * another tap (see JoinNow). Nothing is sent anywhere.
 */
export function JoinIntent({ code }: { code: string }) {
  useEffect(() => {
    try { window.localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() })); } catch { /* private mode: they tap Join after signing in */ }
  }, [code]);
  return null;
}

/**
 * Shown to a signed-in visitor: one button, and their name if we do not have it. Someone
 * who opened the link signed out IN THIS BROWSER and then signed in is joined at once
 * (the note JoinIntent left says so). Nothing the server knows joins anyone without the
 * tap: a sign-in link opened in another browser lands here with the button, because the
 * address it was sent to may have been typed by someone else.
 */
export function JoinNow({ code, team, askName }: { code: string; team: string; askName: boolean }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const here = useSyncExternalStore(noop, () => hasIntent(code), () => false);
  const auto = here;
  const started = useRef(false);

  function join(withName: string) {
    setError("");
    start(async () => {
      const r = await joinTeam(code, withName);
      try { window.localStorage.removeItem(KEY); } catch { /* nothing to clear */ }
      if ("error" in r) { setError(r.error); return; }
      router.replace(`/my?joined=${encodeURIComponent(r.team)}`);
    });
  }
  useEffect(() => {
    if (!auto || started.current) return;
    started.current = true;
    join("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto]);

  if ((auto || pending) && !error) return <p className="mt-6 text-sm text-muted" role="status" data-joining>Adding you to the {team} team…</p>;
  return (
    <form className="mt-6 flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); join(name); }}>
      {askName && (
        <label>
          <span className="label">Your name</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" placeholder="First and last name" />
          <span className="mt-1 block text-xs text-muted">What your team and its lead will see.</span>
        </label>
      )}
      <button className="btn-primary py-3 text-base" disabled={pending} data-join>Join the {team} team</button>
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
    </form>
  );
}
