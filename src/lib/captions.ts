import type Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { answerText, claude, claudeFailure } from "./claude";
import { cuesFromWords, isWordList, wordsFromScribe, type Cue, type Word } from "./caption-cues";
import { headlineText, joinHeadline, MAX_MAIN, MAX_SINGLE, MAX_TOP } from "./headline";
import type { Script } from "./types";

/**
 * AI-suggested captions (server-only, service role). A cron sends each new video's file
 * to ElevenLabs Scribe by URL (the same kind of signed Storage URL Instagram fetches, so
 * the file never passes through Vercel), then gives the transcript to Claude, which
 * drafts a caption in the language spoken and a one-line English summary for the lead.
 * The lead sees the draft in the caption box and may change every word; nothing posts
 * without their tap. Both base URLs can be pointed at a mock (scripts/dev/captions-mock.mjs).
 */
export const STT_BASE = (process.env.ELEVENLABS_BASE ?? "https://api.elevenlabs.io").replace(/\/$/, "");
export const CAPTION_MODEL = process.env.CAPTION_MODEL ?? "claude-sonnet-5-5";
export const STT_MODEL = "scribe_v2";
/** Attempts that count (a bad file, an unusable answer) before the video is left alone. */
export const MAX_ATTEMPTS = 3;
/** Longer files are not transcribed (Instagram refuses them anyway). */
export const MAX_SECONDS = 15 * 60;
export const SIGNED_URL_SECONDS = 3600;
export const MAX_CAPTION = 2200;
export const MAX_SUMMARY = 200;
/** Videos per sweep; each is one transcription (tens of seconds) and one Claude call. */
export const PER_SWEEP = 3;

export function captionsConfigured(): boolean {
  return Boolean(process.env.ELEVENLABS_API_KEY && process.env.ANTHROPIC_API_KEY);
}

/**
 * kind "stop": the account or the provider is the problem (quota, key, outage); the video
 * is left as it was and the sweep ends, to try again next run. "retry": this video's
 * attempt failed and counts. "skip": this file can never be captioned.
 */
export class CaptionError extends Error {
  constructor(message: string, readonly kind: "stop" | "retry" | "skip", readonly status?: number) {
    super(message);
    this.name = "CaptionError";
  }
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const str = (v: unknown) => (typeof v === "string" && v ? v : null);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

export type Transcript = { text: string; languageCode: string | null; probability: number | null; durationSeconds: number | null; words: Word[] | null };

/** ElevenLabs Scribe: one request with the file's URL; the answer is the whole transcript. */
export async function transcribe(fileUrl: string): Promise<Transcript> {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new CaptionError("ELEVENLABS_API_KEY is not set", "stop");
  const form = new FormData();
  form.set("model_id", STT_MODEL);
  form.set("source_url", fileUrl);
  form.set("tag_audio_events", "false");
  form.set("diarize", "false");
  form.set("timestamps_granularity", "word"); // the words with their times, for the captions drawn into the video (2026-11-01)
  let res: Response;
  try {
    res = await fetch(`${STT_BASE}/v1/speech-to-text`, { method: "POST", headers: { "xi-api-key": key }, body: form, signal: AbortSignal.timeout(240_000) });
  } catch (e) {
    throw new CaptionError(`Speech to text did not answer: ${msg(e)}`, "stop");
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) throw sttError(res.status, body);
  const b = (body ?? {}) as { text?: unknown; language_code?: unknown; language_probability?: unknown; audio_duration_secs?: unknown; words?: unknown };
  return {
    text: typeof b.text === "string" ? b.text.trim() : "",
    languageCode: str(b.language_code),
    probability: num(b.language_probability),
    durationSeconds: num(b.audio_duration_secs),
    words: wordsFromScribe(b.words),
  };
}

/** ElevenLabs errors come as `detail`: a string, an object {status, message}, or a list of {loc, msg, type}. */
function sttError(status: number, body: unknown): CaptionError {
  const d = (body as { detail?: unknown } | null)?.detail;
  let code = "";
  let message = "";
  if (typeof d === "string") message = d;
  else if (Array.isArray(d)) message = d.map((x) => (x as { msg?: string })?.msg ?? JSON.stringify(x)).join("; ");
  else if (d && typeof d === "object") {
    const o = d as { status?: unknown; message?: unknown };
    code = str(o.status) ?? "";
    message = str(o.message) ?? JSON.stringify(d);
  } else message = `HTTP ${status}`;
  const text = `${code} ${message}`.toLowerCase();
  const account = status === 401 || status === 402 || status === 403 || status === 429 || /quota|limit|exceed|insufficient|payment|billing|api key|unauthorized|permission|forbidden/.test(text);
  return new CaptionError(`Speech to text: ${code ? `${code}: ` : ""}${message}`, account || status >= 500 ? "stop" : "retry", status);
}

export type DraftInput = {
  transcript: string;
  transcriptLanguage: string | null;
  declaredLanguage: string | null;
  script: Script | null;
  uploaderName: string | null;
  teamName: string | null;
  teamLanguage: string | null;
  durationSeconds: number | null;
};
/** `headline` is the stored form: "top line\nmain title", or one line when the thought did not split (src/lib/headline.ts). */
export type Draft = { caption: string; summary: string; headline: string };
/**
 * Captions drafted before this moment have a one-line headline suggestion, from before
 * the two-line look (Travis, 2026-12-18). The sweep asks once more for those still
 * waiting to be posted, and moves `captioned_at` so it never asks twice. It must be a
 * moment already past when this code is deployed: a later one would make the sweep ask
 * again, every run, for videos captioned in between. (A video captioned by the old code
 * between this moment and the deploy keeps its one line; the lead can type the two.)
 */
export const HEADLINE_STYLE_SINCE = "2026-12-18T07:00:00Z";

const SYSTEM = `You write Instagram captions for Assigned To Labor, a volunteer project in which members and friends of The Church of Jesus Christ of Latter-day Saints record short videos about their faith. Each video is reviewed by a volunteer team lead and posted on the team's Instagram account as a Reel. You are given an automatic transcript of one video (it may contain recognition errors), the language the speaker said they would use, the script they planned (if any; people often depart from it), the team, and the speaker's first name if they gave one.

Write these things and answer with one JSON object and nothing else, with exactly these four keys:
{"caption": "...", "summary": "...", "headline_top": "...", "headline_main": "..."}

caption: the Instagram caption, written in the language the speaker actually uses in the transcript (if the transcript is in Tagalog, write Tagalog; if it mixes languages, use the main one). Written the way the team would present this person's words: open with the strongest thought they expressed, quoting a short phrase of theirs where it helps; stay faithful to what they said and add no claims, names, places, scripture references or doctrine they did not say; if they made an invitation (to pray, to read, to learn more, to visit a meeting), end with it in a gentle sentence of their own words; then, on a last line, 3 to 6 relevant hashtags in that language or in English. If a first name is given you may use it; never invent one. Plain text, no markdown, at most one emoji, no mention of a transcript or a recording. Aim for 300 to 700 characters; the hard limit is 2200.

summary: one sentence in English, at most 160 characters, telling the team lead what the person talks about, so they know before watching. Mention anything a reviewer should notice, such as the speaker naming a third person or a sensitive personal detail.

headline_top and headline_main: the headline drawn at the top of the video for its whole length, in the language the speaker uses (we draw it in capitals; write it in ordinary sentence case). It has two parts that read as one phrase. headline_top is a short lead-in set small: two to five words, at most ${MAX_TOP - 4} characters. headline_main is what it leads to, set large underneath: one to three words, at most ${MAX_MAIN - 8} characters; 12 or fewer fit on one line and read best. For example "When life feels heavy" over "He carries it", "What changed everything" over "One prayer", "The question I asked" over "Is it true?". Take both from what the speaker said: their hook, a thought of theirs or the question they answer. Plain words, no hashtags, no emoji, no quotation marks, no full stop at the end. If their thought does not split into two such parts, leave headline_top empty and put two to six words in headline_main. Both empty if nothing fits.

If the transcript has no usable speech, answer {"caption": "", "summary": "No usable speech in the transcript.", "headline_top": "", "headline_main": ""}.`;

function userMessage(i: DraftInput): string {
  const planned = i.script && (i.script.hook || i.script.body || i.script.cta)
    ? [i.script.hook, i.script.body, i.script.cta].filter(Boolean).join("\n")
    : "(none; they improvised)";
  return [
    `Team: ${i.teamName ?? "(not assigned yet)"}${i.teamLanguage ? ` (${i.teamLanguage})` : ""}`,
    `Language the speaker said they would use: ${i.declaredLanguage ?? "(not given)"}`,
    `Language detected in the audio: ${i.transcriptLanguage ?? "(unknown)"}`,
    `Speaker's first name: ${i.uploaderName?.trim() || "(not given)"}`,
    `Length: ${i.durationSeconds ? `${Math.round(i.durationSeconds)} seconds` : "(unknown)"}`,
    `Planned script:\n${planned}`,
    `Transcript:\n${i.transcript}`,
  ].join("\n\n");
}

/** One Claude call; the answer must be the JSON object described in the system prompt. */
export async function draftCaption(input: DraftInput): Promise<Draft> {
  const client = claude();
  if (!client) throw new CaptionError("ANTHROPIC_API_KEY is not set", "stop");
  let res: Anthropic.Message;
  try {
    res = await client.messages.create({ model: CAPTION_MODEL, max_tokens: 1500, system: SYSTEM, messages: [{ role: "user", content: userMessage(input) }] });
  } catch (e) {
    // Account and service problems never count against the video; a refused request does.
    const f = claudeFailure(e);
    throw new CaptionError(f.message, f.kind, f.status);
  }
  if (res.stop_reason === "refusal") throw new CaptionError("Claude declined to draft a caption for this transcript", "retry");
  return parseDraft(answerText(res.content));
}

/** Every top-level {...} in a text, in order (braces inside JSON strings do not count). */
function jsonObjects(text: string): string[] {
  const out: string[] = [];
  let depth = 0, start = -1, inString = false, escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) { if (escaped) escaped = false; else if (ch === "\\") escaped = true; else if (ch === '"') inString = false; continue; }
    if (ch === '"' && depth > 0) inString = true;
    else if (ch === "{") { if (depth === 0) start = i; depth++; }
    else if (ch === "}" && depth > 0) { depth--; if (depth === 0) out.push(text.slice(start, i + 1)); }
  }
  return out;
}

/**
 * The model is asked for one JSON object and nothing else; tolerate text around it, and an
 * answer it corrected itself (seen 2026-12-18: an object, "Wait, that included an extra
 * key", the object again): the last object that reads and has a caption is the answer.
 */
export function parseDraft(text: string): Draft {
  const objects = jsonObjects(text);
  if (objects.length === 0) throw new CaptionError("Claude did not return the expected JSON", "retry");
  let parsed: unknown = undefined;
  for (const o of objects.reverse()) {
    try { const j: unknown = JSON.parse(o); if (j && typeof j === "object" && "caption" in j) { parsed = j; break; } } catch { /* try the one before */ }
  }
  if (parsed === undefined) throw new CaptionError("Claude returned unreadable JSON", "retry");
  const o = (parsed ?? {}) as { caption?: unknown; summary?: unknown; headline?: unknown; headline_top?: unknown; headline_main?: unknown };
  const caption = (typeof o.caption === "string" ? o.caption : "").trim().slice(0, MAX_CAPTION);
  const summary = (typeof o.summary === "string" ? o.summary : "").trim().slice(0, MAX_SUMMARY);
  return { caption, summary, headline: draftHeadline(o.headline_top, o.headline_main ?? o.headline) };
}

/** The whole words of `text` that fit in `max` characters. */
function wholeWords(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max + 1);
  return (cut.includes(" ") ? cut.slice(0, cut.lastIndexOf(" ")) : text.slice(0, max)).trim();
}
/**
 * The two parts Claude answered, as the stored headline. A title too long to draw large
 * is kept as a title on its own (one line, the plain bold face) and its lead-in dropped:
 * a headline cut mid-thought is worse than a plain one.
 */
export function draftHeadline(top: unknown, main: unknown): string {
  const part = (v: unknown) => (typeof v === "string" ? v : "").replace(/[\r\n#"“”]+/g, " ").replace(/\s+/g, " ").trim().replace(/[.。]+$/, "");
  const t = part(top), m = part(main);
  if (!m) return wholeWords(t, MAX_SINGLE);
  if (!t || m.length > MAX_MAIN) return wholeWords(m, MAX_SINGLE);
  return joinHeadline(wholeWords(t, MAX_TOP), m);
}

/** What the sweep reads for each video. */
export const CAPTION_COLS = "id, status, storage_path, file_purged_at, duration_seconds, language, script, uploader_name, transcript, transcript_language, transcript_confidence, transcript_words, caption_attempts, area:areas(name, language)";
export type CaptionRow = {
  id: string;
  status: string;
  storage_path: string | null;
  file_purged_at: string | null;
  duration_seconds: number | null;
  language: string | null;
  script: Script | null;
  uploader_name: string | null;
  transcript: string | null;
  transcript_language: string | null;
  transcript_confidence: number | null;
  transcript_words: unknown;
  caption_attempts: number;
  area: { name: string; language: string } | null;
};
export type CaptionOutcome = { id: string; result: "done" | "skipped" | "failed" | "deferred" | "would" | "retimed" | "headlined" | "restyled"; detail?: string; language?: string | null };

/** Why a file is not worth sending, or null. */
export function fileProblem(v: Pick<CaptionRow, "storage_path" | "file_purged_at" | "duration_seconds">): string | null {
  if (!v.storage_path || v.file_purged_at) return "The file is no longer stored.";
  if (v.duration_seconds && v.duration_seconds > MAX_SECONDS) return `Longer than ${MAX_SECONDS / 60} minutes.`;
  return null;
}

/** Caption one video: transcribe (unless a transcript is already stored from an earlier try), draft, save. */
export async function captionVideo(db: SupabaseClient, v: CaptionRow): Promise<CaptionOutcome> {
  const skip = fileProblem(v);
  if (skip) {
    await db.from("videos").update({ caption_state: "skipped", caption_error: skip }).eq("id", v.id).is("caption_state", null);
    return { id: v.id, result: "skipped", detail: skip };
  }
  try {
    let t: Transcript;
    if (v.transcript !== null) {
      t = { text: v.transcript, languageCode: v.transcript_language, probability: v.transcript_confidence, durationSeconds: v.duration_seconds, words: isWordList(v.transcript_words) ? v.transcript_words : null };
    } else {
      const { data: signed, error: signErr } = await db.storage.from("videos").createSignedUrl(v.storage_path!, SIGNED_URL_SECONDS);
      if (signErr || !signed?.signedUrl) throw new CaptionError(`Could not sign the file URL: ${signErr?.message ?? "no URL"}`, "retry");
      t = await transcribe(signed.signedUrl);
      // Keep the transcript at once: if the draft fails, the next try does not pay for the audio again.
      // The words with their times become the caption cues the lead sees and the render draws.
      const words = t.words ?? [];
      await db.from("videos").update({ transcript: t.text, transcript_language: t.languageCode, transcript_confidence: t.probability, transcript_words: words, caption_cues: cuesFromWords(words, t.languageCode) }).eq("id", v.id);
    }
    if (!t.text) {
      await db.from("videos").update({ caption_state: "skipped", caption_error: "No speech was found in the audio." }).eq("id", v.id).is("caption_state", null);
      return { id: v.id, result: "skipped", detail: "No speech was found in the audio.", language: t.languageCode };
    }
    const d = await draftCaption({
      transcript: t.text, transcriptLanguage: t.languageCode, declaredLanguage: v.language, script: v.script, uploaderName: v.uploader_name,
      teamName: v.area?.name ?? null, teamLanguage: v.area?.language ?? null, durationSeconds: t.durationSeconds ?? v.duration_seconds,
    });
    if (!d.caption) {
      await db.from("videos").update({ caption_state: "skipped", caption_error: d.summary || "No usable speech.", ai_summary: d.summary || null }).eq("id", v.id).is("caption_state", null);
      return { id: v.id, result: "skipped", detail: d.summary || "No usable speech.", language: t.languageCode };
    }
    await db.from("videos").update({ ai_caption: d.caption, ai_summary: d.summary || null, ai_headline: d.headline || "", caption_state: "done", captioned_at: new Date().toISOString(), caption_error: null }).eq("id", v.id).is("caption_state", null);
    if (d.headline) await db.from("videos").update({ headline: d.headline }).eq("id", v.id).is("headline", null);
    return { id: v.id, result: "done", language: t.languageCode };
  } catch (e) {
    const err = e instanceof CaptionError ? e : new CaptionError(msg(e), "retry");
    if (err.kind === "skip") {
      await db.from("videos").update({ caption_state: "skipped", caption_error: err.message }).eq("id", v.id).is("caption_state", null);
      return { id: v.id, result: "skipped", detail: err.message };
    }
    if (err.kind === "stop") {
      await db.from("videos").update({ caption_error: err.message }).eq("id", v.id).is("caption_state", null);
      return { id: v.id, result: "deferred", detail: err.message };
    }
    const attempts = v.caption_attempts + 1;
    const failed = attempts >= MAX_ATTEMPTS;
    await db.from("videos").update({ caption_attempts: attempts, caption_error: err.message, ...(failed ? { caption_state: "failed" } : {}) }).eq("id", v.id).is("caption_state", null);
    return { id: v.id, result: failed ? "failed" : "deferred", detail: `${err.message} (attempt ${attempts} of ${MAX_ATTEMPTS})` };
  }
}

/**
 * The videos still waiting for a caption, a few per run: approved ones first (they are
 * about to be posted), then the newest pending ones. Ends early when the provider or
 * the account is the problem, so one bad run does not burn every video's attempts.
 * `only` restricts the sweep to those video ids (the tests, which run a local build
 * against the live database, and a by-hand re-run for one video).
 */
export async function sweepCaptions(db: SupabaseClient, dry: boolean, opts: { limit?: number; only?: string[] } = {}): Promise<CaptionOutcome[]> {
  let q = db
    .from("videos")
    .select(CAPTION_COLS)
    .is("caption_state", null)
    .in("status", ["pending", "approved"]);
  if (opts.only) q = q.in("id", opts.only);
  const { data, error } = await q
    .order("status", { ascending: true })
    .order("created_at", { ascending: false })
    .limit(opts.limit ?? PER_SWEEP);
  if (error) throw new Error(`Could not list videos: ${error.message}`);
  const rows = (data ?? []) as unknown as CaptionRow[];
  const out: CaptionOutcome[] = [];
  for (const v of rows) {
    if (dry) { const p = fileProblem(v); out.push({ id: v.id, result: p ? "skipped" : "would", detail: p ?? (v.transcript !== null ? "draft from the stored transcript" : "transcribe and draft") }); continue; }
    const o = await captionVideo(db, v);
    out.push(o);
    if (o.result === "deferred" && !/attempt \d/.test(o.detail ?? "")) return out;
  }
  // Then (2026-11-01) the word times for approved videos transcribed before we kept them,
  // and a headline for captions drafted before headlines existed; a few of each per run.
  let rq = db.from("videos").select(RETIME_COLS).eq("status", "approved").is("transcript_words", null).not("transcript", "is", null).not("storage_path", "is", null).is("file_purged_at", null);
  if (opts.only) rq = rq.in("id", opts.only);
  const { data: rrows } = await rq.order("created_at", { ascending: false }).limit(opts.limit ?? PER_SWEEP);
  for (const v of (rrows ?? []) as unknown as RetimeRow[]) {
    if (dry) { out.push({ id: v.id, result: "would", detail: "transcribe again for the word times" }); continue; }
    try { const r = await retimeVideo(db, v); out.push({ id: v.id, result: "retimed", detail: r.cues ? `${r.cues.length} cues` : r.error }); }
    catch (e) { const err = e instanceof CaptionError ? e : new CaptionError(msg(e), "retry"); out.push({ id: v.id, result: "deferred", detail: err.message }); if (err.kind === "stop") return out; }
  }
  let hq = db.from("videos").select(CAPTION_COLS).eq("caption_state", "done").is("ai_headline", null).not("transcript", "is", null).in("status", ["pending", "approved"]);
  if (opts.only) hq = hq.in("id", opts.only);
  const { data: hrows } = await hq.order("status", { ascending: true }).order("created_at", { ascending: false }).limit(opts.limit ?? PER_SWEEP);
  for (const v of (hrows ?? []) as unknown as CaptionRow[]) {
    if (dry) { out.push({ id: v.id, result: "would", detail: "suggest a headline from the stored transcript" }); continue; }
    try { out.push({ id: v.id, result: "headlined", detail: await headlineOnly(db, v) }); }
    catch (e) { const err = e instanceof CaptionError ? e : new CaptionError(msg(e), "retry"); out.push({ id: v.id, result: "deferred", detail: err.message }); if (err.kind === "stop") return out; }
  }
  // And (2026-12-18) the two-line headline for videos whose suggestion was drafted as one line, before that look.
  let sq = db.from("videos").select(`${CAPTION_COLS}, headline, ai_headline`).eq("caption_state", "done").lt("captioned_at", HEADLINE_STYLE_SINCE).not("ai_headline", "is", null).not("transcript", "is", null).in("status", ["pending", "approved"]);
  if (opts.only) sq = sq.in("id", opts.only);
  const { data: srows } = await sq.order("status", { ascending: true }).order("created_at", { ascending: false }).limit(opts.limit ?? PER_SWEEP);
  for (const v of (srows ?? []) as unknown as (CaptionRow & { headline: string | null; ai_headline: string | null })[]) {
    if (dry) { out.push({ id: v.id, result: "would", detail: "suggest the headline again, in two lines" }); continue; }
    try { out.push({ id: v.id, result: "restyled", detail: await restyleHeadline(db, v) }); }
    catch (e) { const err = e instanceof CaptionError ? e : new CaptionError(msg(e), "retry"); out.push({ id: v.id, result: "deferred", detail: err.message }); if (err.kind === "stop") return out; }
  }
  return out;
}

/* ───────────── the words with their times, for videos we transcribed before keeping them ───────────── */

export const RETIME_COLS = "id, status, storage_path, file_purged_at, duration_seconds, transcript, transcript_language, transcript_words, minor, parent_consent";
export type RetimeRow = {
  id: string; status: string; storage_path: string | null; file_purged_at: string | null; duration_seconds: number | null;
  transcript: string | null; transcript_language: string | null; transcript_words: unknown;
  minor: boolean; parent_consent: string | null;
};

/**
 * Make the caption cues: from the stored words when we have them, else by transcribing
 * again (Scribe takes a few seconds; the audio minutes count against the month). A file
 * the service cannot read is marked with an empty word list so the sweep stops asking;
 * "Prepare captions" on the review page asks again.
 */
export async function retimeVideo(db: SupabaseClient, v: RetimeRow): Promise<{ cues: Cue[] | null; error?: string }> {
  // A minor's recording goes to no outside service until a parent has signed (2026-12-18). The sweeps never
  // pick one; this covers every other way here (the review page's button, the render route), whoever calls.
  if (v.minor && v.parent_consent !== "signed") return { cues: null, error: "this video is waiting for a parent's permission" };
  if (isWordList(v.transcript_words)) {
    const cues = cuesFromWords(v.transcript_words, v.transcript_language);
    await db.from("videos").update({ caption_cues: cues }).eq("id", v.id);
    return cues.length ? { cues } : { cues: null, error: "no speech was found" };
  }
  const skip = fileProblem(v);
  if (skip) return { cues: null, error: skip };
  const { data: signed, error: signErr } = await db.storage.from("videos").createSignedUrl(v.storage_path!, SIGNED_URL_SECONDS);
  if (signErr || !signed?.signedUrl) throw new CaptionError(`Could not sign the file URL: ${signErr?.message ?? "no URL"}`, "retry");
  let t: Transcript;
  try { t = await transcribe(signed.signedUrl); }
  catch (e) {
    if (e instanceof CaptionError && e.kind === "retry") await db.from("videos").update({ transcript_words: [], caption_error: e.message }).eq("id", v.id);
    throw e;
  }
  const words = t.words ?? [];
  const cues = cuesFromWords(words, t.languageCode ?? v.transcript_language);
  await db.from("videos").update({
    transcript_words: words, caption_cues: cues,
    ...(v.transcript === null ? { transcript: t.text, transcript_language: t.languageCode, transcript_confidence: t.probability } : {}),
  }).eq("id", v.id);
  return cues.length ? { cues } : { cues: null, error: "no speech was found" };
}

/** A headline for a video captioned before headlines existed: the same draft, keeping only its headline. */
export async function headlineOnly(db: SupabaseClient, v: CaptionRow): Promise<string> {
  const d = await draftCaption({
    transcript: v.transcript ?? "", transcriptLanguage: v.transcript_language, declaredLanguage: v.language, script: v.script, uploaderName: v.uploader_name,
    teamName: v.area?.name ?? null, teamLanguage: v.area?.language ?? null, durationSeconds: v.duration_seconds,
  });
  await db.from("videos").update({ ai_headline: d.headline || "" }).eq("id", v.id).is("ai_headline", null);
  if (d.headline) await db.from("videos").update({ headline: d.headline }).eq("id", v.id).is("headline", null);
  return headlineText(d.headline) || "(nothing fits)";
}

/**
 * A two-line suggestion for a video whose headline was drafted as one line. The video's
 * own headline follows only while it is still the old suggestion (or was never set): a
 * headline the lead wrote, or cleared, is theirs. A request Claude refuses still moves
 * `captioned_at`, so one video cannot hold the sweep's place run after run.
 */
export async function restyleHeadline(db: SupabaseClient, v: CaptionRow & { headline: string | null; ai_headline: string | null }): Promise<string> {
  const now = new Date().toISOString();
  let d: Draft;
  try {
    d = await draftCaption({
      transcript: v.transcript ?? "", transcriptLanguage: v.transcript_language, declaredLanguage: v.language, script: v.script, uploaderName: v.uploader_name,
      teamName: v.area?.name ?? null, teamLanguage: v.area?.language ?? null, durationSeconds: v.duration_seconds,
    });
  } catch (e) {
    if (e instanceof CaptionError && e.kind === "retry") await db.from("videos").update({ captioned_at: now }).eq("id", v.id);
    throw e;
  }
  if (!d.headline) { await db.from("videos").update({ captioned_at: now }).eq("id", v.id); return "kept (nothing better fits)"; }
  const theirs = v.headline !== null && v.headline !== (v.ai_headline ?? "");
  await db.from("videos").update({ ai_headline: d.headline, captioned_at: now, ...(theirs ? {} : { headline: d.headline }) }).eq("id", v.id);
  return `${headlineText(d.headline)}${theirs ? " (suggestion only: the lead set their own)" : ""}`;
}
