"use client";

import { useState, useTransition } from "react";
import type { SheetSetting } from "@/lib/impact-sheet";
import { checkImpactSheet, removeImpactSheet, saveImpactSheet } from "./actions";

const n = (v: number | null) => (v === null ? "–" : new Intl.NumberFormat("en-US").format(v));

/**
 * Channel results from a shared sheet (2026-12-09): an admin pastes the link to the
 * sheet of totals per channel that the people who follow up the forms keep; the site
 * reads it every six hours and shows the figures on each team's dashboard.
 */
export default function ImpactSheetAdmin({ setting }: { setting: SheetSetting | null }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const run = (fn: () => Promise<{ ok: true } | { error: string }>) => { setError(""); start(async () => { const r = await fn(); if ("error" in r) setError(r.error); else setConfirm(false); }); };
  return (
    <section id="impact-sheet" data-impact-sheet>
      <h2 className="text-lg font-semibold">Results from a shared sheet</h2>
      <p className="mt-1 text-sm text-muted">
        One Google Sheet with a row per channel: how many people asked to meet the missionaries, how many were sent on, how many were baptized. Whoever follows up the forms keeps it (typed in, or by formulas over their own sheets); only totals, never names. Share it as &ldquo;Anyone with the link: Viewer&rdquo;, paste its link here, and every team&rsquo;s dashboard follows it.
      </p>
      <div className="card mt-3">
        <form action={(fd) => run(() => saveImpactSheet(fd))} className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <label className="flex-1"><span className="label">Link to the sheet</span><input name="url" defaultValue={setting?.url ?? ""} className="input" placeholder="https://docs.google.com/spreadsheets/d/…" required /></label>
          <button className="btn-primary" disabled={pending}>{pending ? "Reading…" : setting ? "Save and read it" : "Connect the sheet"}</button>
        </form>
        <details className="mt-2">
          <summary className="cursor-pointer text-xs text-muted">How the sheet should look</summary>
          <div className="mt-2 overflow-x-auto text-xs">
            <table className="border-collapse">
              <thead><tr>{["Channel", "Asked to meet the missionaries", "Sent to the missionaries", "Baptized"].map((h) => <th key={h} className="border border-line px-2 py-1 text-left font-semibold">{h}</th>)}</tr></thead>
              <tbody>
                <tr>{["English", "41", "17", "2"].map((c, i) => <td key={i} className="border border-line px-2 py-1">{c}</td>)}</tr>
                <tr>{["Philippines", "128", "64", "5"].map((c, i) => <td key={i} className="border border-line px-2 py-1">{c}</td>)}</tr>
              </tbody>
            </table>
            <p className="mt-2 text-muted">Running totals, not this week&rsquo;s. The channel can be the team&rsquo;s name, its language or its Instagram handle. A column can be left out, and an empty cell leaves that figure as it was. If the sheet has several tabs, open the totals tab before copying the link.</p>
          </div>
        </details>
        {error && <p className="mt-2 text-sm text-danger">{error}</p>}
        {setting && (
          <div className="mt-4 border-t border-line pt-3" data-sheet-result={setting.ok ? "ok" : "problem"}>
            <p className={`text-sm ${setting.ok ? "" : "text-danger"}`}>
              <b>{setting.ok ? "Connected." : "Not working:"}</b> {setting.message}
              {setting.checked_at && <span className="text-muted"> Last read {new Date(setting.checked_at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC" })} UTC; it is read again every six hours.</span>}
            </p>
            {setting.rows.length > 0 && (
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs text-muted"><tr><th className="py-1 pr-3 font-medium">In the sheet</th><th className="py-1 pr-3 font-medium">Team</th><th className="py-1 pr-3 font-medium">Asked</th><th className="py-1 pr-3 font-medium">Sent on</th><th className="py-1 font-medium">Baptized</th></tr></thead>
                  <tbody>
                    {setting.rows.map((r, i) => (
                      <tr key={`${r.channel}-${i}`} className="border-t border-line" data-sheet-row={r.areaId ?? "none"}>
                        <td className="py-1 pr-3">{r.channel}</td>
                        <td className="py-1 pr-3">{r.team ?? <span className="text-danger">no team by that name</span>}</td>
                        <td className="py-1 pr-3">{n(r.requests)}</td><td className="py-1 pr-3">{n(r.referrals)}</td><td className="py-1">{n(r.baptisms)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
              <button type="button" onClick={() => run(() => checkImpactSheet())} disabled={pending} className="btn-secondary">Read it now</button>
              {confirm
                ? <span>Stop reading this sheet? The figures already on the dashboards stay. <button type="button" disabled={pending} onClick={() => run(() => removeImpactSheet())} className="font-semibold text-danger underline">Yes, disconnect</button> · <button type="button" onClick={() => setConfirm(false)} className="underline">Keep it</button></span>
                : <button type="button" onClick={() => setConfirm(true)} className="text-muted underline hover:text-danger">Disconnect</button>}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
