import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { access, chmod, constants, copyFile, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { SupabaseClient } from "@supabase/supabase-js";
import ffmpegStatic from "ffmpeg-static";
import { buildAss, captionFont } from "./caption-ass";
import { type Cue, isCueList } from "./caption-cues";
import { captionsConfigured, retimeVideo, RETIME_COLS, type RetimeRow } from "./captions";
import { FONT_METRICS } from "./font-metrics";
import { cleanHeadline } from "./headline";
import { justConnected, startPublish, type PublishOutcome } from "./instagram-publish";
import { renderKey, renderPlan, renderSkipReason, STALE_MINUTES } from "./render-state";
import type { RenderMeta, RenderState } from "./types";

/**
 * The render step (2026-11-01): before a one-tap post, the video is re-encoded once with
 * the captions and the headline drawn in (ffmpeg's subtitle renderer, the ASS file from
 * src/lib/caption-ass.ts, our own fonts) and the loudness brought to what social video sits at, since iPhone browser
 * recordings arrive 15 to 25 dB quiet. ffmpeg comes from the ffmpeg-static package
 * (bundled into the Vercel function by next.config.ts); the rendered file goes into the
 * same private bucket next to the original and is what Instagram fetches. Service role.
 */
export const TARGET_LUFS = -16;
export const TARGET_TP = -1.5;
export const TARGET_LRA = 11;
const FONTS_DIR = path.join(process.cwd(), "assets", "fonts");
const TIMEOUT_MS = 700_000;
/** The render route and the publish cron run for at most 800 s; the whole render has to end inside this, upload included. */
const BUDGET_MS = 760_000;
const UPLOAD_ALLOWANCE_MS = 30_000;
const SIGNED_URL_SECONDS = 2 * 3600;
/**
 * The source is fetched ONCE into the function's /tmp and ffmpeg reads the copy
 * (2026-12-18). Until then ffmpeg read it over the signed link, which is fine for a file
 * whose picture and sound are woven together and ruinous for one where they are not: in
 * the 110 s clip from an editing app that failed on 12-09, the sound of any moment lies
 * megabytes from its picture, so ffmpeg jumped back and forth with a new request each
 * time. Twelve seconds of it took 196 s to read through the link; the whole 146 MB
 * downloads in under 4 s and then reads in a blink. /tmp holds about 500 MB and the
 * rendered file goes there too, so a larger source is still read through the link.
 */
const LOCAL_COPY_MAX_BYTES = 350 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 150_000;

/** Download `url` to `file`. Throws when it is larger than `maxBytes`, incomplete or too slow. */
async function fetchToFile(url: string, file: string, maxBytes: number, timeoutMs: number): Promise<number> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctl.signal });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    const declared = Number(res.headers.get("content-length") ?? 0);
    if (declared > maxBytes) throw new Error(`${declared} bytes is too large for a local copy`);
    await pipeline(Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]), createWriteStream(file));
    const { size } = await stat(file);
    if (size > maxBytes) throw new Error(`${size} bytes is too large for a local copy`);
    if (declared && size !== declared) throw new Error(`got ${size} of ${declared} bytes`);
    return size;
  } finally {
    clearTimeout(timer);
  }
}

type Db = SupabaseClient;

export type RenderRow = RetimeRow & {
  user_id: string; publish_state: string | null;
  caption_cues: unknown; captions_on: boolean; headline: string | null;
  render_state: RenderState | null; render_path: string | null; render_key: string | null; render_attempts: number; render_started_at: string | null;
};
export const RENDER_COLS = `${RETIME_COLS}, user_id, publish_state, caption_cues, captions_on, headline, render_state, render_path, render_key, render_attempts, render_started_at`;

export class RenderError extends Error {
  constructor(message: string) { super(message); this.name = "RenderError"; }
}

/* ───────────────────────────── ffmpeg ───────────────────────────── */

let binary: string | null = null;
/** The ffmpeg-static binary; copied to /tmp and made executable if the deploy lost the mode bit. */
async function ffmpeg(): Promise<string> {
  if (binary) return binary;
  const p = typeof ffmpegStatic === "string" ? ffmpegStatic : null;
  if (!p) throw new RenderError("ffmpeg is not available in this build");
  try { await access(p, constants.X_OK); binary = p; }
  catch {
    const copy = path.join(tmpdir(), "atl-ffmpeg");
    try { await access(copy, constants.X_OK); } catch { await copyFile(p, copy); await chmod(copy, 0o755); }
    binary = copy;
  }
  return binary;
}

function run(args: string[], timeoutMs = TIMEOUT_MS): Promise<{ code: number | null; stderr: string }> {
  return new Promise(async (resolve, reject) => {
    let bin: string;
    try { bin = await ffmpeg(); } catch (e) { return reject(e); }
    const child = spawn(bin, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (d) => { stderr += d.toString(); if (stderr.length > 200_000) stderr = stderr.slice(-100_000); });
    const timer = setTimeout(() => { child.kill("SIGKILL"); reject(new RenderError(`ffmpeg took longer than ${Math.round(timeoutMs / 60000)} minutes`)); }, timeoutMs);
    child.on("error", (e) => { clearTimeout(timer); reject(new RenderError(`ffmpeg could not start: ${e.message}`)); });
    child.on("close", (code) => { clearTimeout(timer); resolve({ code, stderr }); });
  });
}

export type Probe = { width: number; height: number; fps: number | null; hasAudio: boolean; seconds: number | null; codec: string | null };
/** Frame size as displayed (rotation applied), frame rate, audio, duration: from ffmpeg's own stream listing. */
export async function probe(input: string): Promise<Probe> {
  const { stderr } = await run(["-hide_banner", "-i", input], 120_000);
  const video = stderr.match(/Stream #\d+:\d+.*?: Video: .*?(\d{2,5})x(\d{2,5})(?:[^\n]*?,\s*([\d.]+) fps)?/);
  if (!video) throw new RenderError(`ffmpeg could not read the file: ${stderr.trim().split("\n").pop() ?? "no video stream"}`);
  let width = Number(video[1]), height = Number(video[2]);
  const rot = stderr.match(/rotation of (-?[\d.]+) degrees/);
  if (rot && Math.abs(Math.round(Number(rot[1]) / 90) % 2) === 1) [width, height] = [height, width];
  const dur = stderr.match(/Duration: (\d+):(\d+):([\d.]+)/);
  const seconds = dur ? Number(dur[1]) * 3600 + Number(dur[2]) * 60 + Number(dur[3]) : null;
  const codec = stderr.match(/Stream #\d+:\d+.*?: Video: ([a-z0-9]+)/)?.[1] ?? null;
  return { width, height, fps: video[3] ? Number(video[3]) : null, hasAudio: /Stream #\d+:\d+.*?: Audio: /.test(stderr), seconds, codec };
}

export type Loudness = { input_i: string; input_tp: string; input_lra: string; input_thresh: string; target_offset: string };
/** First loudnorm pass (audio only, fast): what the file measures, for a linear second pass. */
export async function measureLoudness(input: string): Promise<Loudness | null> {
  const { stderr } = await run(["-hide_banner", "-nostats", "-i", input, "-vn", "-af", `loudnorm=I=${TARGET_LUFS}:TP=${TARGET_TP}:LRA=${TARGET_LRA}:print_format=json`, "-f", "null", "-"], 300_000);
  const start = stderr.lastIndexOf("{"); const end = stderr.lastIndexOf("}");
  if (start < 0 || end < start) return null;
  try {
    const j = JSON.parse(stderr.slice(start, end + 1)) as Partial<Loudness>;
    if (!j.input_i || !j.input_tp || !j.input_lra || !j.input_thresh || !j.target_offset) return null;
    if (!Number.isFinite(Number(j.input_i)) || Number(j.input_i) < -70) return null; // silence: leave it alone
    return j as Loudness;
  } catch { return null; }
}

/** A path inside an ffmpeg filter option: backslashes, colons, quotes and commas need escaping. */
const filterPath = (p: string) => p.replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\\'").replace(/,/g, "\\,");

/* ───────────────────────────── the render ───────────────────────────── */

export type RenderOutcome = { ok: true; meta: RenderMeta } | { ok: false; error: string; skipped?: boolean; busy?: boolean };

async function loadRow(db: Db, videoId: string): Promise<RenderRow | null> {
  const { data, error } = await db.from("videos").select(RENDER_COLS).eq("id", videoId).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as unknown as RenderRow | null) ?? null;
}

/**
 * Render one video: claim it (one worker at a time), make sure it has cues (transcribing
 * now if the words were never stored), draw the ASS, measure and normalise the loudness,
 * encode, upload next to the original, record what was made. A failure counts an attempt
 * and, when a post is waiting on it, fails that post with the reason.
 */
export async function renderVideo(db: Db, videoId: string): Promise<RenderOutcome> {
  const v = await loadRow(db, videoId);
  if (!v) return { ok: false, error: "Video not found." };
  if (!v.storage_path || v.file_purged_at) return { ok: false, error: "The video file has already been deleted from our storage." };
  // Nothing is made from a minor's recording until a parent has signed (2026-12-18).
  if (v.minor && v.parent_consent !== "signed") return { ok: false, error: "This video is waiting for a parent's permission." };
  const skip = renderSkipReason(v);
  if (skip) { await db.from("videos").update({ render_state: "skipped", render_error: skip }).eq("id", v.id); return { ok: false, error: skip, skipped: true }; }
  // Claim it. Another function rendering it right now is the only thing that stops us.
  const { data: claimed } = await db.from("videos").update({ render_state: "rendering", render_started_at: new Date().toISOString(), render_error: null })
    .eq("id", v.id).or("render_state.is.null,render_state.neq.rendering").select("id");
  if (!claimed?.length) return { ok: false, error: "This video is being rendered already.", busy: true };
  const dir = await mkdtemp(path.join(tmpdir(), "atl-render-"));
  const t0 = Date.now();
  try {
    if (process.env.RENDER_TEST_HOOKS === "1" && (v.headline ?? "").trim() === "RENDERFAIL") throw new RenderError("test hook: the render was told to fail");
    // Cues: the stored ones, or made now from the words, transcribing first if we never kept them.
    let cues: Cue[] = v.captions_on && isCueList(v.caption_cues) ? v.caption_cues : [];
    let note: string | undefined;
    if (v.captions_on && !isCueList(v.caption_cues)) {
      if (captionsConfigured()) {
        const r = await retimeVideo(db, v);
        if (r.cues) cues = r.cues; else note = `No captions: ${r.error ?? "no speech was found"}.`;
      } else note = "No captions: transcription is not configured.";
    }
    const headline = cleanHeadline(v.headline) || null;
    const key = renderKey({ caption_cues: cues, captions_on: v.captions_on, headline });
    const { data: signed, error: signErr } = await db.storage.from("videos").createSignedUrl(v.storage_path, SIGNED_URL_SECONDS);
    if (signErr || !signed?.signedUrl) throw new RenderError(`Could not make a link to the file: ${signErr?.message ?? "no URL"}`);
    // Read from a local copy when it fits (see LOCAL_COPY_MAX_BYTES); through the link otherwise.
    let input = signed.signedUrl;
    let fetchMs: number | null = null;
    const local = path.join(dir, `source${/\.[a-z0-9]{2,5}$/i.exec(v.storage_path)?.[0] ?? ".mp4"}`);
    try {
      const tFetch = Date.now();
      await fetchToFile(signed.signedUrl, local, LOCAL_COPY_MAX_BYTES, FETCH_TIMEOUT_MS);
      input = local;
      fetchMs = Date.now() - tFetch;
    } catch (e) {
      console.warn(`[render] ${v.id}: no local copy (${e instanceof Error ? e.message : String(e)}); reading through the link`);
      await rm(local, { force: true }).catch(() => {});
    }
    const p = await probe(input);
    const font = FONT_METRICS[captionFont(v.transcript_language)].ass;
    const drawing = cues.length > 0 || !!headline;
    // A video whose render failed before (so far that has meant: ran out of time) is encoded the fastest way.
    const plan = renderPlan(p, v.duration_seconds, v.render_attempts > 0);
    // The frame the captions are drawn on: the picture as displayed, scaled down first when the plan says so.
    const scaled = drawing && !!plan.scaleWidth && plan.scaleWidth < p.width;
    const width = scaled ? plan.scaleWidth! : p.width;
    const height = scaled ? Math.round((p.height * width) / p.width / 2) * 2 : p.height;
    const assPath = path.join(dir, "captions.ass");
    if (drawing) await writeFile(assPath, buildAss(cues, headline, width, height, v.transcript_language, p.seconds ?? v.duration_seconds), "utf8");
    const loud = p.hasAudio ? await measureLoudness(input) : null;
    const out = path.join(dir, "out.mp4");
    const args = ["-y", "-hide_banner", "-nostats", "-loglevel", "error", "-i", input, "-map", "0:v:0", "-map", "0:a:0?", "-sn", "-dn"];
    if (drawing) {
      const subs = `subtitles=filename='${filterPath(assPath)}':fontsdir='${filterPath(FONTS_DIR)}'`;
      args.push("-vf", scaled ? `scale=${width}:${height}:flags=bilinear,${subs}` : subs,
        "-c:v", "libx264", "-preset", plan.preset, "-crf", String(plan.crf), "-profile:v", "high", "-pix_fmt", "yuv420p");
      if (p.fps && p.fps > plan.maxFps) args.push("-r", String(plan.maxFps));
    } else {
      args.push("-c:v", "copy");
    }
    if (p.hasAudio) {
      if (loud) args.push("-af", `loudnorm=I=${TARGET_LUFS}:TP=${TARGET_TP}:LRA=${TARGET_LRA}:measured_I=${loud.input_i}:measured_LRA=${loud.input_lra}:measured_TP=${loud.input_tp}:measured_thresh=${loud.input_thresh}:offset=${loud.target_offset}:linear=true`);
      args.push("-c:a", "aac", "-b:a", "128k", "-ar", "48000");
    }
    args.push("-movflags", "+faststart", "-max_muxing_queue_size", "1024", out);
    // What is left of the function's time, less what the upload needs: a clear failure is better than a function killed mid-way.
    const r = await run(args, Math.max(60_000, Math.min(TIMEOUT_MS, BUDGET_MS - UPLOAD_ALLOWANCE_MS - (Date.now() - t0))));
    if (r.code !== 0) throw new RenderError(`ffmpeg failed: ${r.stderr.trim().split("\n").filter(Boolean).slice(-2).join(" ") || `exit ${r.code}`}`);
    const bytes = await readFile(out);
    if (bytes.length < 1000) throw new RenderError("ffmpeg produced an empty file");
    const renderPath = v.storage_path.replace(/\.[a-z0-9]+$/i, "") + "-captioned.mp4";
    const { error: upErr } = await db.storage.from("videos").upload(renderPath, bytes, { contentType: "video/mp4", upsert: true });
    if (upErr) throw new RenderError(`Could not store the rendered file: ${upErr.message}`);
    if (v.render_path && v.render_path !== renderPath) await db.storage.from("videos").remove([v.render_path]).catch(() => {});
    const meta: RenderMeta = {
      cues: cues.length, headline: !!headline, width, height, seconds: p.seconds ?? v.duration_seconds, bytes: bytes.length,
      encodeMs: Date.now() - t0, videoCopied: !drawing, loudness: loud ? { input: Number(loud.input_i), target: TARGET_LUFS } : null, font,
      source: { width: p.width, height: p.height, fps: p.fps, codec: p.codec, fetchMs }, ...(drawing ? { plan: { preset: plan.preset, work: plan.work, why: plan.why } } : {}), ...(note ? { note } : {}),
    };
    // Only while the video still has its file: one withdrawn while this ran (a parent's no, the uploader's
    // own) had its files deleted then, and a copy stored now would be one nothing ever removes.
    const { data: kept } = await db.from("videos").update({ render_state: "done", render_path: renderPath, render_key: key, render_error: null, render_meta: meta })
      .eq("id", v.id).is("file_purged_at", null).select("id");
    if (!kept?.length) {
      await db.storage.from("videos").remove([renderPath]).catch(() => {});
      return { ok: false, error: "The video was withdrawn while its captions were being added." };
    }
    return { ok: true, meta };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    // One write for the render's failure and the post's, so a poll between two writes
    // cannot see "publish queued, render failed" and queue the render again.
    const attempts = v.render_attempts + 1;
    await db.from("videos").update({
      render_state: "failed", render_error: message, render_attempts: attempts,
      ...(v.publish_state === "queued" ? { publish_state: "failed", publish_error: `Could not add the captions to the video: ${message}` } : {}),
    }).eq("id", v.id);
    return { ok: false, error: message };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

/** Render, then carry on with the post that is waiting for it (the render route and the cron). */
export async function renderThenPublish(db: Db, videoId: string): Promise<{ render: RenderOutcome; publish: PublishOutcome | null }> {
  const render = await renderVideo(db, videoId);
  if (!render.ok && !render.skipped) return { render, publish: null };
  const { data: v } = await db.from("videos").select("publish_state").eq("id", videoId).maybeSingle();
  const publish = v?.publish_state === "queued" ? await startPublish(db, videoId) : null;
  return { render, publish };
}

/**
 * Cron: one render per run for a post whose lead left the page before the render route
 * ran (or whose render died: "rendering" for longer than STALE_MINUTES), then the post.
 * `only` scopes it to those videos (tests on a local build read the live database).
 */
export async function sweepRenders(db: Db, dry = false, only: string[] | null = null): Promise<{ id: string; result: string }[]> {
  if (only && only.length === 0) return [];
  const stale = new Date(Date.now() - STALE_MINUTES * 60_000).toISOString();
  let q = db.from("videos").select("id, render_state, render_started_at").eq("publish_state", "queued").or(`render_state.eq.queued,and(render_state.eq.rendering,render_started_at.lt.${stale})`);
  if (only) q = q.in("id", only);
  else { const fresh = await justConnected(db); if (fresh.length) q = q.not("area_id", "in", `(${fresh.join(",")})`); }
  const { data, error } = await q.order("publish_requested_at", { ascending: true }).limit(1);
  if (error) throw new Error(error.message);
  const out: { id: string; result: string }[] = [];
  for (const row of (data ?? []) as { id: string; render_state: RenderState | null }[]) {
    if (dry) { out.push({ id: row.id, result: row.render_state === "rendering" ? "would take over a stale render" : "would render" }); continue; }
    if (row.render_state === "rendering") await db.from("videos").update({ render_state: "queued" }).eq("id", row.id);
    const r = await renderThenPublish(db, row.id);
    out.push({ id: row.id, result: r.render.ok ? `rendered (${r.render.meta.cues} cues, ${Math.round(r.render.meta.encodeMs / 1000)} s), post ${r.publish?.state ?? "not started"}` : `${r.render.skipped ? "skipped" : "failed"}: ${r.render.error}${r.publish ? `, post ${r.publish.state}` : ""}` });
  }
  return out;
}
