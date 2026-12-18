import { createHash } from "node:crypto";
import { isCueList } from "./caption-cues";
import { cleanHeadline } from "./headline";

/**
 * What the publish flow needs to know about the render step without loading ffmpeg
 * (src/lib/render.ts does the work). Server only.
 */
/**
 * Bump when the look changes, so files rendered before are made again at the next post.
 * 4: placement from the first Reel on a phone (2026-11-01). 5: Travis's fonts and the
 * two-line headline (2026-12-18).
 */
export const RENDER_VERSION = 5;
/**
 * How much faster than Vercel's default (one processor) the rendering function is:
 * RENDER_SPEED=2 once the functions are given two. It scales the encode steps in
 * src/lib/render.ts and the longest video that is rendered at all.
 */
export function renderSpeed(): number {
  const n = Number(process.env.RENDER_SPEED);
  return Number.isFinite(n) && n >= 0.5 && n <= 8 ? n : 1;
}
/**
 * Longer videos are posted as they are: a render would not fit in the function's 800
 * seconds. Three minutes on one processor (it was twelve until 2026-12-18, which no
 * render could have met: a 110 s clip ran out of time on 2026-12-09).
 */
export const RENDER_MAX_SECONDS = 3 * 60;
export function renderMaxSeconds(): number {
  return Math.round(RENDER_MAX_SECONDS * renderSpeed());
}
/** A render left in "rendering" this long is taken over by the next sweep (the function died). */
export const STALE_MINUTES = 15;

export function renderDisabled(): boolean {
  return process.env.RENDER_DISABLED === "1";
}

export type RenderPlan = {
  preset: "veryfast" | "ultrafast"; crf: number;
  /** The frame is scaled to this width before the captions are drawn, or null to keep its size. */
  scaleWidth: number | null;
  /** The frame rate is capped here. */
  maxFps: number;
  /** The estimate: frames to encode, weighted by their size and by how slowly the source decodes. */
  work: number;
  why: string;
};
/** A frame 1080 x 1920. */
const FULL_FRAME = 1080 * 1920;
/** The most work (frames, weighted) each way of encoding is trusted with on one processor. */
const WORK_FULL = 3000, WORK_FAST = 4500;
/**
 * The function that renders has one slow processor and 800 seconds (Vercel's default).
 * November's renders, all x264 veryfast at full size, ran at 14 to 17 frames a second,
 * one at under 7; on 2026-12-09 a 110 s HEVC clip from an editing app ran past 700 s
 * and failed its post. (That one turned out NOT to be the encode: its picture and sound
 * are not woven together and ffmpeg was reading it over the network, see
 * LOCAL_COPY_MAX_BYTES in render.ts. The steps below stand on November's slowest
 * render, and remain the net under any clip that really is too much work.) So the encode is chosen by how much
 * there is to do, and what is given up first is what shows least:
 *   1. as before, when the clip is short enough (about 100 s at 30 frames a second);
 *   2. the same at 30 frames a second, for a clip recorded at 47 or 60;
 *   3. x264's fastest preset, for a longer one;
 *   4. that preset on a frame scaled to 720 wide, for the longest.
 * Measured on one core (2026-12-18, that HEVC clip): the fastest preset is 1.5 times as
 * fast as veryfast and at 720 wide 1.9 times; decoding HEVC is a third of the work, which
 * no preset removes, so such a file counts 1.6 times. A video whose render failed before
 * (the one failure so far ran out of time, and the next post clears the reason, so the
 * count of failures is what is left to go by) gets the last plan whatever its length.
 * RENDER_SPEED (default 1) scales the steps for a function with more processor.
 */
export function renderPlan(p: { width: number; height: number; fps: number | null; seconds: number | null; codec: string | null }, fallbackSeconds: number | null, failedBefore = false): RenderPlan {
  const seconds = p.seconds ?? fallbackSeconds ?? 60;
  const fps = Math.min(p.fps ?? 30, 60);
  const size = Math.min(1.5, (p.width * p.height) / FULL_FRAME);
  const decode = p.codec === "hevc" || p.codec === "av1" || p.codec === "vp9" ? 1.6 : 1;
  const weigh = (rate: number) => Math.round(seconds * rate * size * decode);
  const speed = renderSpeed();
  const work = weigh(fps), capped = weigh(Math.min(fps, 30));
  if (!failedBefore) {
    if (work <= WORK_FULL * speed) return { preset: "veryfast", crf: 20, scaleWidth: null, maxFps: 60, work, why: "short: as recorded" };
    if (capped <= WORK_FULL * speed) return { preset: "veryfast", crf: 20, scaleWidth: null, maxFps: 30, work, why: "many frames: 30 a second" };
    if (capped <= WORK_FAST * speed) return { preset: "ultrafast", crf: 21, scaleWidth: null, maxFps: 30, work, why: "long: the fastest preset" };
  }
  const large = Math.min(p.width, p.height) > 720;
  const scaleWidth = !large ? null : p.width <= p.height ? 720 : Math.round((p.width * 720) / p.height / 2) * 2;
  return { preset: "ultrafast", crf: 21, scaleWidth, maxFps: 30, work, why: failedBefore ? "a render of it failed before: the fastest preset at 720 wide" : "very long: the fastest preset at 720 wide" };
}

type RenderInputs = { caption_cues: unknown; captions_on: boolean; headline: string | null };

/**
 * What a rendered file was made from; a different key means the file is stale. Each cue is
 * written out field by field: the database hands a cue back with its keys in another order
 * than the code that just made it ({e, s, text} for {s, e, text}), and until 2026-12-18
 * that alone made a file rendered from freshly timed words look stale, so the post waited
 * for a second render.
 */
export function renderKey(v: RenderInputs): string {
  const cues = (v.captions_on && isCueList(v.caption_cues) ? v.caption_cues : []).map((c) => [c.s, c.e, c.text]);
  const headline = cleanHeadline(v.headline) || null;
  return createHash("sha1").update(JSON.stringify({ v: RENDER_VERSION, cues, headline })).digest("hex").slice(0, 20);
}

/** The rendered file is current for this video's cues and headline. */
export function renderCurrent(v: RenderInputs & { render_state: string | null; render_path: string | null; render_key: string | null }): boolean {
  return v.render_state === "done" && !!v.render_path && v.render_key === renderKey(v);
}

/** Why this video is posted as it is instead of rendered, or null. */
export function renderSkipReason(v: { duration_seconds: number | null }): string | null {
  if (renderDisabled()) return "Rendering is switched off (RENDER_DISABLED).";
  const max = renderMaxSeconds();
  if (v.duration_seconds && v.duration_seconds > max) return `Videos over ${Math.round(max / 60)} minutes are posted as they are, without the drawn captions: adding them takes longer than the site has.`;
  return null;
}
