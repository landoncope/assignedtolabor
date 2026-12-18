"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { GOALS, goalDef, streakLine, streakUnit, uploadStreak, type UploadGoal } from "@/lib/goals";
import { setUploadGoal } from "./actions";

const noop = () => () => {};

/**
 * The streak and the upload goal (2026-12-18, Travis's sketch: "6 WEEK STREAK! Current
 * goal: 1x/wk, Change goal"). It took the place of the goal card with its countdown.
 * The streak is counted in the viewer's own calendar: the server renders it in UTC and
 * the browser corrects it after loading, which only shows for a video sent within hours
 * of a Sunday or a month's end. Choosing a goal is still the agreement to the reminder
 * emails, and the goal can be changed or removed here at any time.
 */
export default function StreakCard({ current, email, uploads, now, reminder }: {
  current: UploadGoal | null;
  email: string | null;
  /** When each of the person's videos was sent. */
  uploads: string[];
  /** The server's clock at render, so the first paint matches. */
  now: string;
  /** "We email a reminder a day before the next one is due (Tue, Dec 22)." */
  reminder: string | null;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [changing, setChanging] = useState(false);
  const inBrowser = useSyncExternalStore(noop, () => true, () => false);
  const [loadedAt] = useState(() => Date.now());
  const def = goalDef(current);
  const streak = uploadStreak(current, uploads, new Date(inBrowser ? loadedAt : now), inBrowser);
  const unit = streakUnit(current) ?? "week";

  function choose(goal: UploadGoal | null) {
    setError("");
    start(async () => {
      const r = await setUploadGoal(goal);
      if ("error" in r) setError(r.error);
      else setChanging(false);
    });
  }
  const picking = !def || !streak || changing;

  return (
    <section className="card-dark min-w-0" aria-label="Your streak and upload goal" data-streak>
      <p className="text-[13px] font-bold uppercase tracking-[0.14em] text-gold">{picking ? "Your upload goal" : "Your streak"}</p>

      {!picking && streak && def && (
        <>
          <div className="mt-3 flex items-end gap-4" data-streak-count={streak.count}>
            <span className="font-display text-7xl font-black leading-[0.85] tabular-nums sm:text-8xl">{streak.count}</span>
            <span className="pb-1 font-display text-2xl font-extrabold uppercase leading-[1.05] sm:text-3xl">
              {unit}<br />streak{streak.count > 0 ? "!" : ""}
            </span>
          </div>
          <div className="mt-4 flex items-center gap-2" aria-hidden>
            {Array.from({ length: streak.need }, (_, i) => (
              <span key={i} className={`h-2.5 flex-1 rounded-full ${i < streak.have ? "bg-action" : "bg-ink-line"}`} />
            ))}
          </div>
          <p className={`mt-2 text-sm ${!streak.metNow && streak.daysLeft <= 2 ? "font-semibold text-gold" : "text-cream-muted"}`} data-streak-line>{streakLine(streak)}</p>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-ink-line pt-4">
            <p className="text-sm"><span className="text-cream-muted">Current goal:</span> <b data-goal-label>{def.label}</b></p>
            <button onClick={() => setChanging(true)} className="btn border border-cream/35 px-4 py-2 text-cream hover:bg-cream/10">Change goal</button>
          </div>
          {reminder && <p className="mt-3 text-xs text-cream-muted">{reminder}</p>}
        </>
      )}

      {picking && (
        <>
          <p className="mt-2 text-sm text-cream-muted">How often will you send a video? Pick one to start a streak, and we&rsquo;ll email you a reminder when the next one is nearly due.</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {GOALS.map((g) => (
              <button key={g.key} onClick={() => choose(g.key)} disabled={pending} className={`rounded-xl border px-3 py-3 text-left transition disabled:opacity-50 ${g.key === current ? "border-action bg-action/15" : "border-ink-line bg-ink-soft hover:border-action"}`}>
                <div className="font-semibold">{g.label}</div>
                <div className="text-xs text-cream-muted">{g.every}</div>
              </button>
            ))}
          </div>
          <p className="mt-3 text-xs text-cream-muted">By choosing a goal you agree to reminder emails{email ? ` at ${email}` : ""}. Your team lead can see your goal and when you last sent a video. Change or remove it here any time.</p>
          {(changing || current) && (
            <div className="mt-3 flex gap-4 text-xs">
              {changing && <button onClick={() => setChanging(false)} disabled={pending} className="text-cream-muted underline hover:text-cream">Keep my goal</button>}
              {current && <button onClick={() => choose(null)} disabled={pending} className="text-cream-muted underline hover:text-cream">Remove my goal</button>}
            </div>
          )}
        </>
      )}
      {error && <p className="mt-2 text-sm font-semibold text-gold">{error}</p>}
    </section>
  );
}
