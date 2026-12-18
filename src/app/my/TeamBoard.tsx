"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { TeamPost } from "@/lib/types";
import { deleteBoardPost, pinBoardPost, postToBoard } from "./actions";

const MAX = 1500;
const SHOWN = 3;

function ago(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.round(s / 86400)} d ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** The name being typed after an "@" at the end of the text, or null. */
function mentionQuery(text: string): string | null {
  const m = /(?:^|\s)@([^\s@][^@\n]{0,30})?$/.exec(text);
  return m ? (m[1] ?? "") : null;
}

/**
 * The bulletin board (2026-12-09, Travis; named and placed after his sketch of
 * 2026-12-18): short messages for everyone on the team, under the team's numbers. Anyone on the team can write; a lead can @ a member (who then gets
 * an email, unless they switched those off), pin a message and remove any.
 */
export default function TeamBoard({ areaId, team, posts, viewerId, isLead, people }: { areaId: string; team: string; posts: TeamPost[]; viewerId: string; isLead: boolean; people: { id: string; name: string }[] }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const query = isLead ? mentionQuery(text) : null;
  const suggestions = query === null ? [] : people.filter((p) => p.name.toLowerCase().includes(query.toLowerCase())).slice(0, 6);
  const mentioned = people.filter((p) => text.toLowerCase().includes(`@${p.name.toLowerCase()}`));
  const pick = (name: string) => setText((t) => t.replace(/@([^\s@][^@\n]{0,30})?$/, `@${name} `));

  function send() {
    const body = text.trim();
    if (!body) return;
    setNote(null);
    start(async () => {
      const r = await postToBoard(areaId, body, mentioned.map((p) => p.id));
      if ("error" in r) { setNote({ ok: false, text: r.error }); return; }
      setText("");
      setNote(r.note ? { ok: true, text: r.note } : null);
      router.refresh();
    });
  }
  const act = (fn: () => Promise<{ ok: true } | { error: string }>) => {
    setNote(null);
    start(async () => { const r = await fn(); if ("error" in r) setNote({ ok: false, text: r.error }); else { setRemoving(null); router.refresh(); } });
  };

  const visible = showAll ? posts : posts.slice(0, SHOWN);
  return (
    <section className="card min-w-0 p-5" id={`board-${areaId}`} data-board={areaId} aria-label={`${team} bulletin board`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="text-lg uppercase">Bulletin board</h2>
        <span className="text-xs text-muted">Everyone on the {team} team sees this.</span>
      </div>

      <div className="mt-3">
        <textarea
          className="input min-h-20 text-sm" maxLength={MAX} value={text} disabled={pending}
          onChange={(e) => setText(e.target.value)}
          placeholder={isLead ? "Encourage the team, share news, or type @ to mention someone" : "Write to your team"}
          aria-label="Write to the team"
        />
        {suggestions.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1.5" data-suggestions>
            {suggestions.map((p) => <button key={p.id} type="button" onClick={() => pick(p.name)} className="rounded-full border border-line bg-background px-2.5 py-1 text-xs hover:border-accent">@{p.name}</button>)}
          </div>
        )}
        {isLead && query !== null && suggestions.length === 0 && (
          <p className="mt-1 text-xs text-muted">{people.length === 0 ? "Nobody on the team has added their name yet (they do that under Your details), so there is no one to mention." : "No one on the team by that name. People appear here once they have added their name under Your details."}</p>
        )}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted">
            {mentioned.length > 0 ? `${mentioned.map((p) => p.name).join(", ")} will get an email.` : isLead ? "Type @ and a name to mention someone; they get an email." : ""}
          </span>
          <button type="button" onClick={send} disabled={pending || !text.trim()} className="btn-primary">{pending ? "Posting…" : "Post"}</button>
        </div>
        {note && <p className={`mt-2 text-sm ${note.ok ? "text-muted" : "text-danger"}`}>{note.text}</p>}
      </div>

      {posts.length === 0 ? (
        <p className="mt-4 text-sm text-muted">Nothing here yet. {isLead ? "A word from you is a good start." : "Say hello to your team."}</p>
      ) : (
        <ul className="mt-4 flex flex-col gap-2">
          {visible.map((p) => {
            const mine = p.author_id === viewerId;
            const toMe = p.mentions.includes(viewerId);
            return (
              <li key={p.id} className={`rounded-xl border px-3 py-2 ${toMe ? "border-gold/60 bg-gold/10" : p.pinned ? "border-accent/40 bg-background" : "border-line bg-background"}`} data-post={p.id}>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
                  <b className="text-sm text-foreground">{mine ? "You" : p.author_name}</b>
                  {p.author_is_lead && <span className="rounded bg-accent/10 px-1.5 py-0.5 font-medium text-accent">Lead</span>}
                  {p.pinned && <span className="rounded bg-foreground/10 px-1.5 py-0.5 font-medium">Pinned</span>}
                  {toMe && <span className="rounded bg-gold/25 px-1.5 py-0.5 font-medium text-foreground">Mentions you</span>}
                  <span>{ago(p.created_at)}</span>
                </div>
                <p className="mt-1 whitespace-pre-line break-words text-sm">{p.body}</p>
                {(mine || isLead) && (
                  removing === p.id ? (
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                      <span>Remove this message for everyone?</span>
                      <button type="button" disabled={pending} onClick={() => act(() => deleteBoardPost(areaId, p.id))} className="font-semibold text-danger underline">Remove</button>
                      <button type="button" disabled={pending} onClick={() => setRemoving(null)} className="underline">Keep</button>
                    </div>
                  ) : (
                    <div className="mt-1 flex gap-3 text-xs text-muted">
                      {isLead && <button type="button" disabled={pending} onClick={() => act(() => pinBoardPost(areaId, p.id, !p.pinned))} className="underline hover:text-foreground">{p.pinned ? "Unpin" : "Pin"}</button>}
                      <button type="button" disabled={pending} onClick={() => setRemoving(p.id)} className="underline hover:text-danger">Remove</button>
                    </div>
                  )
                )}
              </li>
            );
          })}
        </ul>
      )}
      {posts.length > SHOWN && (
        <button type="button" onClick={() => setShowAll((v) => !v)} className="mt-2 text-sm text-accent underline">{showAll ? "Show fewer" : `Show all ${posts.length}`}</button>
      )}
    </section>
  );
}
