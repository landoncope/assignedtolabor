"use client";

import { useState, useTransition } from "react";
import { saveProfile } from "./actions";

/**
 * Name and, optionally, a phone number and an Instagram handle: what a team lead sees,
 * how they can text, and the account offered as a collaborator on the person's uploads.
 */
export default function ProfileCard({ name, phone, email, instagram, mentionEmails, onTeam }: { name: string; phone: string; email: string | null; instagram: string; mentionEmails: boolean; onTeam: boolean }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <section className="card" aria-labelledby="profile-heading">
      <h2 id="profile-heading" className="label">About you</h2>
      <p className="text-sm text-muted">Your name is what your team lead sees next to your videos and your goal, and what your team sees on the bulletin board. A phone number is optional and lets your lead text you; only the leads of your teams and the admins can see it.{email ? ` You sign in as ${email}.` : ""}</p>
      <form
        action={(fd) => { setResult(null); start(async () => { const r = await saveProfile(fd); setResult("error" in r ? { ok: false, text: r.error } : { ok: true, text: "Saved." }); }); }}
        className="mt-3 flex flex-col gap-3"
      >
        <div className="grid gap-2 sm:grid-cols-3">
          <label><span className="label">Your name</span><input name="display_name" defaultValue={name} maxLength={80} autoComplete="name" className="input" placeholder="First and last name" /></label>
          <label><span className="label">Phone (optional)</span><input name="phone" defaultValue={phone} maxLength={24} type="tel" autoComplete="tel" className="input" placeholder="+1 801 555 0100" /></label>
          <label><span className="label">Your Instagram (optional)</span><input name="instagram_handle" defaultValue={instagram ? `@${instagram}` : ""} maxLength={60} autoCapitalize="none" autoCorrect="off" spellCheck={false} className="input" placeholder="@yourname" /></label>
        </div>
        <p className="-mt-1 text-xs text-muted">With your Instagram handle here, your next upload offers to invite your account as a collaborator, so the Reel shows on your profile too.</p>
        <label className={`flex items-start gap-2 text-sm ${onTeam ? "" : "hidden"}`}>
          <input type="checkbox" name="mention_emails" defaultChecked={mentionEmails} className="mt-0.5 h-4 w-4 accent-[var(--color-accent)]" />
          <span>Email me when my team lead mentions me on the bulletin board.</span>
        </label>
        <div><button className="btn-secondary" disabled={pending}>Save</button></div>
      </form>
      {result && <p className={`mt-2 text-sm ${result.ok ? "text-accent" : "text-danger"}`}>{result.text}</p>}
    </section>
  );
}
