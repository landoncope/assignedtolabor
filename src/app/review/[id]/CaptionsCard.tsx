"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import type { Cue } from "@/lib/caption-cues";
import { cleanHeadline, joinHeadline, MAX_MAIN, MAX_SINGLE, MAX_TOP, parseHeadline } from "@/lib/headline";
import type { RenderState } from "@/lib/types";
import { prepareCaptions, saveCaptions } from "../actions";

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/**
 * What the render step draws into the posted video (2026-11-01): the spoken words as
 * captions (on by default), and a headline at the top. The lead reads the words, fixes
 * any the transcription got wrong, and saves; the player on the left then previews them.
 * The headline has two parts since 2026-12-18 (Travis): a small top line and the large
 * title under it; a title alone is drawn in the plain bold face.
 */
export default function CaptionsCard({ videoId, cues, captionsOn, headline, aiHeadline, hasWords, canPrepare, renderState, renderError, disabled, onDirty }: {
  videoId: string; cues: Cue[] | null; captionsOn: boolean; headline: string | null; aiHeadline: string | null; hasWords: boolean; canPrepare: boolean;
  renderState: RenderState | null; renderError: string | null; disabled: boolean; onDirty: (dirty: boolean) => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [on, setOn] = useState(captionsOn);
  const stored = cleanHeadline(headline ?? aiHeadline ?? "");
  const suggestion = cleanHeadline(aiHeadline ?? "");
  const [top, setTop] = useState(parseHeadline(stored).top);
  const [main, setMain] = useState(parseHeadline(stored).main);
  const [texts, setTexts] = useState((cues ?? []).map((c) => c.text));
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const typed = joinHeadline(top, main);
  // With a top line the title is drawn large and has to be short; alone it may run on.
  const tooLong = !!top.trim() && main.trim().length > MAX_MAIN;
  const dirty = on !== captionsOn || typed !== stored || texts.some((t, i) => t !== (cues ?? [])[i]?.text);
  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);

  function save() {
    setError(""); setSaved(false);
    start(async () => {
      const r = await saveCaptions(videoId, { captionsOn: on, headline: typed, texts });
      if ("error" in r) { setError(r.error ?? "Could not save."); return; }
      setSaved(true); router.refresh();
    });
  }
  function prepare() {
    setError("");
    start(async () => {
      const r = await prepareCaptions(videoId);
      if ("error" in r) { setError(r.error ?? "Could not prepare the captions."); return; }
      router.refresh();
    });
  }
  const useSuggestion = () => { const p = parseHeadline(suggestion); setTop(p.top); setMain(p.main); };
  const s = parseHeadline(suggestion);

  return (
    <div className="rounded-lg border border-line p-3">
      <div className="font-semibold">On the video</div>
      <p className="mt-1 text-xs text-muted">Before the post, the words are drawn into the video as captions and the sound level is evened out. Save, then play the video to see where the words fall; the real captions are drawn into the file.</p>
      <label className="mt-2 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} disabled={disabled || pending} />
        Draw the spoken words on the video
      </label>
      {on && (
        cues && cues.length > 0 ? (
          <details className="mt-2">
            <summary className="cursor-pointer text-sm text-muted">Check the words ({cues.length} {cues.length === 1 ? "line" : "lines"}, automatic, may contain mistakes)</summary>
            <ul className="mt-2 flex max-h-72 flex-col gap-1 overflow-y-auto pr-1">
              {cues.map((c, i) => (
                <li key={i} className="flex items-center gap-2 text-xs">
                  <span className="w-10 shrink-0 text-right tabular-nums text-muted">{fmt(c.s)}</span>
                  <input className="input py-1 text-xs" value={texts[i] ?? ""} maxLength={140} onChange={(e) => setTexts((ts) => ts.map((t, j) => (j === i ? e.target.value : t)))} disabled={disabled || pending} aria-label={`Caption line ${i + 1}`} />
                </li>
              ))}
            </ul>
          </details>
        ) : hasWords ? (
          <p className="mt-2 text-xs text-muted">No speech was found in the audio, so there is nothing to draw.</p>
        ) : canPrepare ? (
          <p className="mt-2 text-xs text-muted">The words have not been timed yet. <button type="button" onClick={prepare} disabled={disabled || pending} className="underline">Prepare the captions</button> (a few seconds), or post and they are prepared on the way.</p>
        ) : (
          <p className="mt-2 text-xs text-muted">The words have not been timed yet; they are prepared when the video is posted.</p>
        )
      )}
      <fieldset className="mt-3" data-headline-fields>
        <legend className="label">Headline</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-xs text-muted">Top line (small)</span>
            <input className="input" name="headline_top" value={top} maxLength={MAX_TOP} placeholder="When life feels heavy" onChange={(e) => setTop(e.target.value)} disabled={disabled || pending} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-muted">Title (large)</span>
            <input className="input" name="headline_main" value={main} maxLength={MAX_SINGLE} placeholder="He carries it" onChange={(e) => setMain(e.target.value)} disabled={disabled || pending} aria-invalid={tooLong} />
          </label>
        </div>
        <span className="mt-1 block text-xs text-muted">
          Drawn at the top for the whole video, in capitals: the top line small, the title large under it (up to {MAX_MAIN} characters). A title with no top line is drawn in the plain bold face. Leave both empty for none.
          {suggestion && typed !== suggestion && <> <button type="button" onClick={useSuggestion} disabled={disabled || pending} className="underline" data-use-suggestion>Use the suggestion: &ldquo;{s.top ? `${s.top} / ${s.main}` : s.main}&rdquo;</button></>}
        </span>
        {tooLong && <span className="mt-1 block text-xs text-danger">The title is too long to draw large under a top line: shorten it to {MAX_MAIN} characters ({main.trim().length} now), or clear the top line.</span>}
      </fieldset>
      <div className="mt-3 flex items-center gap-3">
        <button type="button" onClick={save} disabled={disabled || pending || !dirty || tooLong} className="btn-secondary text-sm">{pending ? "Saving…" : "Save"}</button>
        {dirty && <span className="text-xs font-semibold text-gold-ink">Unsaved changes</span>}
        {!dirty && saved && <span className="text-xs text-accent">Saved</span>}
      </div>
      {renderState === "failed" && renderError && <p className="mt-2 text-xs text-danger">The last render failed: {renderError}</p>}
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
    </div>
  );
}
