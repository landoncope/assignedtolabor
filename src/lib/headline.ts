import { FONT_METRICS, type FontKey } from "./font-metrics";

/**
 * The headline drawn at the top of a posted video (the look Travis chose, 2026-12-18): a
 * small top line in a bold sans over a large title in a heavy Bodoni, both in capitals,
 * white and cream with a soft shadow and no box. He named Gotham Bold and Bodoni Poster
 * Compressed, which are paid fonts; we draw with the closest open-licensed ones,
 * Montserrat Bold and Bodoni Moda Black (assets/fonts).
 *
 * A headline is stored as one text, "top line\nmain title". A single line is a title on
 * its own and is drawn in the bold sans (Travis's fallback, and every headline written
 * before this look).
 *
 * This file decides where every line goes and how large. The render (src/lib/caption-ass.ts)
 * and the review page's preview (src/components/VideoPlayer.tsx) both draw from it, and the
 * widths come from the fonts' own advance tables (src/lib/font-metrics.ts), so the two
 * agree. Pure functions, shared by the server and the browser.
 */
export const MAX_TOP = 32;
export const MAX_MAIN = 24;
/** A title on its own (no top line) may run this long; it wraps to two or three lines. */
export const MAX_SINGLE = 60;

export type HeadlineParts = { top: string; main: string };

const tidy = (s: string) => s.replace(/[\t\r\f\v ]+/g, " ").trim();

/** "top\nmain" -> its parts; a single line (or an empty top line) is a title on its own, top "". */
export function parseHeadline(raw: string | null | undefined): HeadlineParts {
  const lines = (raw ?? "").split(/\n+/).map(tidy).filter(Boolean);
  if (lines.length === 0) return { top: "", main: "" };
  if (lines.length === 1) return { top: "", main: lines[0] };
  return { top: lines[0], main: lines.slice(1).join(" ") };
}

/** The stored form of what was typed in the two boxes. A top line without a title is the title. */
export function joinHeadline(top: string, main: string): string {
  const t = tidy(top.replace(/\n+/g, " ")), m = tidy(main.replace(/\n+/g, " "));
  if (t && m) return `${t.slice(0, MAX_TOP).trim()}\n${m.slice(0, MAX_MAIN).trim()}`;
  return (m || t).slice(0, MAX_SINGLE).trim();
}

/** Any stored or typed headline, tidied and cut to what can be drawn. */
export function cleanHeadline(raw: string | null | undefined): string {
  const p = parseHeadline(raw);
  return joinHeadline(p.top, p.main);
}

/** Both parts on one line, for a sentence or a list ("When life feels heavy: He carries it"). */
export function headlineText(raw: string | null | undefined): string {
  const p = parseHeadline(raw);
  return p.top && p.main ? `${p.top}: ${p.main}` : p.main;
}

/* ───────────────────────────── layout ───────────────────────────── */

export type HeadlineLine = {
  /** As drawn: capitals. */
  text: string;
  font: FontKey;
  /** The font's em in frame pixels (what CSS calls font-size). */
  em: number;
  /** Letter spacing in frame pixels. */
  spacing: number;
  /** The text's width, the centre it is drawn around, the top of its capitals and its baseline, in frame pixels. */
  width: number; x: number; capTop: number; baseline: number;
  color: "white" | "cream";
};
export type HeadlineLayout = { lines: HeadlineLine[]; top: number; bottom: number };

/** Everything below is in pixels of a frame 1080 wide and scales with the frame's width. */
const BASE = 1080;
/** The text keeps this far from each side: the phone crops a sliver, and the Reel's own buttons start lower. */
const SIDE = 100;
/** The capitals start here, below the "Reels / Friends" header (the frame's top 12% on a phone). */
export const HEADLINE_TOP = 0.15;
/** The whole block is never taller than this share of the frame, so the face stays clear. */
export const HEADLINE_MAX_HEIGHT = 0.165;
/** The title: as large as fits on one line, up to TITLE_MAX; two lines (at most TITLE_TWO_MAX) only when one would be smaller than TITLE_ONE_MIN. */
const TITLE_MAX = 176, TITLE_ONE_MIN = 100, TITLE_TWO_MAX = 124;
/** The top line is set as wide as the title under it, within these sizes. */
const TOP_MIN = 40, TOP_MAX = 54, TOP_SPACING = 0.05;
/** Extra room over a line whose capitals carry accents, as a share of the capital's height. */
const ACCENT_ROOM = 0.26;
/** A title on its own, in the sans: one to three lines. */
const SINGLE_MAX = 76, SINGLE_MIN = 54, SINGLE_SPACING = 0.02, SINGLE_LINE_GAP = 0.36;

const wide = (ch: string) => (ch.codePointAt(0) ?? 0) >= 0x2e80;
const hasWide = (s: string) => [...s].some(wide);
/** Does this line rise above the top of a capital: an accent over one (É, Š, Ñ), or Chinese, Japanese or Korean characters? Such a line needs more room over it. */
function risesAbove(text: string): boolean {
  return hasWide(text) || /[\u0300-\u0315\u031a\u033d-\u0344\u0346\u034a-\u034c\u0350-\u0352\u0357\u035b]/.test(text.normalize("NFD"));
}
/** Can this font draw the text? (Letters and digits the table lacks mean no: the title then falls back to the sans.) */
function covers(font: FontKey, text: string): boolean {
  const adv = FONT_METRICS[font].adv;
  return [...text].every((ch) => ch in adv || !/[\p{L}\p{N}]/u.test(ch));
}
/** The width of a text in ems of its font, with letter spacing (also in ems) after every character, as libass sets it. */
export function unitsOf(text: string, font: FontKey, spacing = 0): number {
  const m = FONT_METRICS[font];
  let u = 0;
  for (const ch of text) u += (m.adv[ch] ?? (wide(ch) ? m.upm : m.avgCap)) / m.upm + spacing;
  return u;
}

/** The split of the words into `n` lines whose longest line is shortest. */
function balance(words: string[], n: number, font: FontKey, spacing: number): string[] {
  if (n <= 1 || words.length <= 1) return [words.join(" ")];
  let best: string[] = [words.join(" ")], bestWidth = Infinity;
  const walk = (start: number, left: number, acc: string[]) => {
    if (left === 1) {
      const lines = [...acc, words.slice(start).join(" ")];
      const w = Math.max(...lines.map((l) => unitsOf(l, font, spacing)));
      if (w < bestWidth) { bestWidth = w; best = lines; }
      return;
    }
    for (let end = start + 1; end <= words.length - (left - 1); end++) walk(end, left - 1, [...acc, words.slice(start, end).join(" ")]);
  };
  walk(0, Math.min(n, words.length), []);
  return best;
}

type Block = { text: string; font: FontKey; em: number; spacing: number; color: "white" | "cream"; gapBefore: number };

/**
 * Where the headline goes in a frame `width` x `height` (as displayed). The top of the
 * first line's capitals sits at 15% of the height; sizes follow the width; nothing is
 * wider than the frame less its side margins; the block is scaled down if it would be
 * taller than HEADLINE_MAX_HEIGHT of the frame.
 */
export function headlineLayout(raw: string | null | undefined, width: number, height: number): HeadlineLayout | null {
  const p = parseHeadline(raw);
  if (!p.main || !(width > 0) || !(height > 0)) return null;
  const k = width / BASE;
  const maxW = (BASE - 2 * SIDE) * k;
  const top = p.top.toUpperCase(), main = p.main.toUpperCase();
  const blocks: Block[] = [];

  if (top) {
    // The title: one line as large as fits, or two when one line would be small.
    const titleFont: FontKey = hasWide(main) ? "cjk" : covers("title", main) ? "title" : "sans";
    const fit = (lines: string[], max: number) => Math.min(max * k, maxW / Math.max(...lines.map((l) => unitsOf(l, titleFont))));
    let lines = [main];
    let em = fit(lines, TITLE_MAX);
    const words = main.split(" ");
    if (em < TITLE_ONE_MIN * k && (words.length > 1 || hasWide(main))) {
      const two = hasWide(main) && words.length === 1 ? [[...main].slice(0, Math.ceil([...main].length / 2)).join(""), [...main].slice(Math.ceil([...main].length / 2)).join("")] : balance(words, 2, titleFont, 0);
      const emTwo = fit(two, TITLE_TWO_MAX);
      if (emTwo > em * 1.1) { lines = two; em = emTwo; }
    }
    const titleWidth = Math.max(...lines.map((l) => unitsOf(l, titleFont))) * em;
    const cap = (FONT_METRICS[titleFont].capHeight / FONT_METRICS[titleFont].upm) * em;
    // The top line: as wide as the title, within its sizes, and never wider than the frame allows.
    const topFont: FontKey = hasWide(top) ? "cjk" : "sans";
    const topUnits = unitsOf(top, topFont, TOP_SPACING);
    const topEm = Math.min(Math.max(titleWidth / topUnits, TOP_MIN * k), TOP_MAX * k, maxW / topUnits);
    blocks.push({ text: top, font: topFont, em: topEm, spacing: TOP_SPACING * topEm, color: "white", gapBefore: 0 });
    lines.forEach((text, i) => blocks.push({ text, font: titleFont, em, spacing: 0, color: "cream", gapBefore: (i === 0 ? Math.max(18 * k, cap * 0.24) : cap * 0.2) + (risesAbove(text) ? cap * ACCENT_ROOM : 0) }));
  } else {
    // A title on its own: the bold sans, on as few lines as keep it a readable size.
    const font: FontKey = hasWide(main) ? "cjk" : "sans";
    const words = main.split(" ");
    let lines = [main], em = 0;
    for (let n = 1; n <= 3; n++) {
      lines = balance(words, n, font, SINGLE_SPACING);
      em = Math.min(SINGLE_MAX * k, maxW / Math.max(...lines.map((l) => unitsOf(l, font, SINGLE_SPACING))));
      if (em >= SINGLE_MIN * k || lines.length < n) break;
    }
    lines.forEach((text, i) => blocks.push({ text, font, em, spacing: SINGLE_SPACING * em, color: "white", gapBefore: i === 0 ? 0 : em * SINGLE_LINE_GAP + (risesAbove(text) ? em * 0.7 * ACCENT_ROOM * 0.5 : 0) }));
  }

  const capOf = (b: Block) => (FONT_METRICS[b.font].capHeight / FONT_METRICS[b.font].upm) * b.em;
  const total = blocks.reduce((a, b) => a + b.gapBefore + capOf(b), 0);
  const shrink = Math.min(1, (height * HEADLINE_MAX_HEIGHT) / total);
  const r = (n: number) => Math.round(n * 10) / 10;
  let y = Math.round(height * HEADLINE_TOP);
  const out: HeadlineLine[] = [];
  for (const b of blocks) {
    const em = b.em * shrink, spacing = b.spacing * shrink, cap = capOf(b) * shrink;
    y += b.gapBefore * shrink;
    out.push({ text: b.text, font: b.font, em: r(em), spacing: r(spacing), width: r(unitsOf(b.text, b.font, em ? spacing / em : 0) * em), x: width / 2, capTop: r(y), baseline: r(y + cap), color: b.color });
    y += cap;
  }
  return { lines: out, top: out[0].capTop, bottom: out[out.length - 1].baseline };
}
