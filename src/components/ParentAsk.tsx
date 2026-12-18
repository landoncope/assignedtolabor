"use client";

import { useState, useTransition } from "react";
import { askParent } from "@/app/parent/actions";
import { parentAskWords } from "@/lib/age";

/**
 * The parent step for someone of 13 to 17 (2026-12-18, Travis): after their video is in,
 * collect a parent's or guardian's email, send our email, and walk them through asking
 * so it gets signed sooner. Shown on the upload flow's thank-you screen (`tone` dark,
 * that flow's own shell) and on the video's row in My videos (light, the site's tokens)
 * until a parent has answered. The address typed here never comes back to a browser:
 * the server returns it masked.
 */
export default function ParentAsk({ videoId, teamName, tone, sentTo: sentToInitial, sendsLeft: leftInitial, flagged = false }: {
  videoId: string; teamName: string | null; tone: "dark" | "light";
  /** The masked address already asked, if any, and how many sends remain for this video. */
  sentTo: string | null; sendsLeft: number;
  /** A team lead raised the question (the uploader gave an adult birth date). */
  flagged?: boolean;
}) {
  const dark = tone === "dark";
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState(sentToInitial);
  const [left, setLeft] = useState(leftInitial);
  const [editing, setEditing] = useState(!sentToInitial);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const words = parentAskWords(teamName);

  function send(again: boolean) {
    setNote(null);
    start(async () => {
      const r = await askParent(videoId, again ? "" : name, again ? "" : email);
      if ("error" in r) { setNote({ ok: false, text: r.error }); return; }
      setSentTo(r.sentTo); setLeft(r.sendsLeft); setEditing(false); setEmail(""); setName("");
      setNote({ ok: true, text: again ? "Sent again." : "Sent." });
    });
  }
  async function copy() {
    try { await navigator.clipboard.writeText(words); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* no clipboard: the words are on the screen to read out */ }
  }

  const c = dark
    ? { box: "rounded-2xl border border-white/15 bg-white/5 p-4 text-left", muted: "text-neutral-400", input: "input border-white/15 bg-white/5 text-white", label: "mb-1 block text-xs text-neutral-400", quote: "rounded-lg bg-white/5 p-3 text-sm leading-relaxed", link: "font-semibold text-amber-400 underline underline-offset-2", second: "btn border border-white/20 py-2.5 text-white", ok: "text-neutral-200", bad: "text-red-400" }
    : { box: "mt-3 rounded-lg border border-gold/60 bg-gold/10 p-3", muted: "text-muted", input: "input", label: "label", quote: "rounded-lg bg-card p-3 text-sm leading-relaxed", link: "font-semibold text-accent underline", second: "btn-secondary", ok: "text-muted", bad: "text-danger" };

  return (
    <div className={c.box} data-parent-ask={videoId}>
      <div className={dark ? "text-lg font-bold" : "text-sm font-semibold"}>{sentTo ? "Waiting for your parent's OK" : flagged ? "A parent's OK is needed for this video" : "One more step: your parent's OK"}</div>
      <p className={`mt-1 text-sm ${c.muted}`}>
        {flagged && !sentTo ? "The team's lead thinks you may be under 18. If you are, a parent or guardian has to say yes before your video can be shared. " : ""}
        {sentTo
          ? <>We emailed <b className={dark ? "text-neutral-200" : "text-foreground"} data-sent-to>{sentTo}</b>. Your video stays private until they agree.</>
          : flagged ? "Give us their email and we send them a link to watch it and agree." : "Because you are under 18, a parent or guardian has to say yes before your video can be shared. Give us their email and we send them a link to watch it and agree."}
      </p>

      {editing ? (
        <form className="mt-3 flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); send(false); }}>
          <label className="block">
            <span className={c.label}>Your parent&rsquo;s or guardian&rsquo;s name</span>
            <input className={c.input} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoComplete="off" disabled={pending} />
          </label>
          <label className="block">
            <span className={c.label}>Their email (not yours)</span>
            <input className={c.input} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} placeholder="parent@example.com" autoComplete="off" autoCapitalize="none" disabled={pending} />
          </label>
          <button className="btn-primary py-3" disabled={pending || !email.trim()}>{pending ? "Sending…" : "Send it to my parent"}</button>
          {sentTo && <button type="button" className={`text-sm underline ${c.muted}`} onClick={() => { setEditing(false); setNote(null); }} disabled={pending}>Keep the address I gave</button>}
        </form>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {left > 0 && <button type="button" className={c.second} onClick={() => send(true)} disabled={pending}>{pending ? "Sending…" : "Send it again"}</button>}
          {left > 0 && <button type="button" className={c.second} onClick={() => { setEditing(true); setNote(null); }} disabled={pending}>Use a different address</button>}
          {left <= 0 && <p className={`text-xs ${c.muted}`}>We have emailed them as many times as we can for this video. Ask them to search their inbox and spam for &ldquo;Assigned To Labor&rdquo;.</p>}
        </div>
      )}
      {note && <p className={`mt-2 text-sm ${note.ok ? c.ok : c.bad}`} data-ask-note>{note.text}</p>}

      {/* Open on the thank-you screen and until a parent has been asked; afterwards a line to open again (My videos lists every video). */}
      <details className="mt-4" data-ask-tips open={dark || !sentToInitial}>
        <summary className={`cursor-pointer ${dark ? "text-sm font-bold" : "text-sm font-semibold"}`}>How to get a quick yes</summary>
        <ol className={`mt-2 flex list-decimal flex-col gap-2 pl-5 text-sm ${dark ? "text-neutral-200" : ""}`}>
          <li>
            Tell them now, before they see the email. You could say or text:
            <p className={`mt-2 ${c.quote}`} data-ask-words>{words}</p>
            <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
              {/* "?&body=" is the form both iPhones and Androids open with the text filled in. */}
              <a href={`sms:?&body=${encodeURIComponent(words)}`} className={c.link} data-ask-text>Text them</a>
              <button type="button" onClick={copy} className={c.link}>{copied ? "Copied" : "Copy the words"}</button>
            </span>
          </li>
          <li>The email comes from <b>Assigned To Labor</b> (no-reply@assignedtolabor.org). If they cannot find it, it may be in spam.</li>
          <li>It takes them about a minute: they watch your video, type their name and tap &ldquo;I agree&rdquo;. They do not need an account.</li>
          <li>Best of all, sit with them and watch it together.</li>
        </ol>
        <p className={`mt-3 text-xs ${c.muted}`}>Nothing is shared until they agree. If nobody answers within 14 days, the video is withdrawn and deleted.</p>
      </details>
    </div>
  );
}
