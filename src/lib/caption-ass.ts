import { type Cue, noSpaces } from "./caption-cues";
import { FONT_METRICS, type FontKey } from "./font-metrics";
import { headlineLayout, type HeadlineLine } from "./headline";

/**
 * The subtitle file ffmpeg draws into a posted video (src/lib/render.ts): the captions
 * and the headline, as ASS for libass with our own fonts (assets/fonts). Pure, so the
 * checks can build one without a database (scripts/dev/headline-check.mjs).
 *
 * The look. Captions (Landon, 2026-11-01; the font Travis, 2026-12-18): Montserrat Bold,
 * white on a half-black box that ends at 82% of the height, above the Reel's username
 * row. Headline (Travis, 2026-12-18): a small top line in Montserrat Bold over a large
 * title in Bodoni Moda Black, capitals, white and cream, a soft shadow and no box,
 * starting at 15% of the height, under the "Reels / Friends" header; laid out by
 * src/lib/headline.ts. Chinese, Japanese and Korean are drawn in Noto Sans TC Bold.
 * Sizes follow the frame width, so every clip looks the same. Colours are ASS &HAABBGGRR.
 */

/**
 * libass sizes a font by its line box (OS/2 winAscent + winDescent), not its em, so the
 * same number is a different size in every font. Montserrat's line box is tall: 86 is an
 * em of 55 px on a 1080 frame, a little under the 59.5 px Inter was drawn at, because
 * Montserrat is wider: the stored cues wrap to a third line as rarely as they did (2.6%
 * of 765, against 2.4%; measured 2026-12-18). Noto Sans TC keeps its 72.
 */
export const CAPTION_SIZE: Record<"sans" | "cjk", number> = { sans: 86, cjk: 72 };
/** The caption's em in pixels of a frame 1080 wide, for the preview. */
export function captionEm(font: "sans" | "cjk"): number {
  const m = FONT_METRICS[font];
  return (CAPTION_SIZE[font] * m.upm) / m.line;
}
/** The space between the caption text and the edge of its box, on a frame 1080 wide. */
export const CAPTION_PAD = 18;
export const CAPTION_SIDE = 100;
/** The caption box ends this far above the bottom of the frame (82% down). */
export const CAPTION_BOTTOM = 0.18;

export function captionFont(lang: string | null | undefined): "sans" | "cjk" {
  return noSpaces(lang) ? "cjk" : "sans";
}

/**
 * How long the headline stays: null is the whole clip, which is why it is kept compact
 * (src/lib/headline.ts caps its height so the face stays clear). A number of seconds
 * would show it only at the start, fading out; a larger title would then be bearable
 * (raise TITLE_MAX, TITLE_TWO_MAX and HEADLINE_MAX_HEIGHT there). Not chosen: a viewer who
 * joins late, or a Reel that loops, would see no title. Bump RENDER_VERSION with any change.
 */
export const HEADLINE_SECONDS: number | null = null;
const HEADLINE_FADE_MS = 400;

const WHITE = "FFFFFF", CREAM = "DFEEF4"; // BGR: cream is #F4EEDF
/**
 * What makes the headline readable without a box: a tight dark edge that follows the
 * letters and a wide, faint cloud behind them (the cloud is what holds a white title on a
 * white wall). Border and blur in pixels of a 1080 frame, alpha 00 (solid) to FF (clear).
 */
export const HEADLINE_SHADOW = {
  edge: { border: 3, blur: 5, alpha: "50", dy: 3 },
  cloud: { border: 12, blur: 22, alpha: "78", dy: 4 },
} as const;

const pad2 = (n: number) => String(n).padStart(2, "0");
function assTime(s: number): string {
  const cs = Math.max(0, Math.round(s * 100));
  return `${Math.floor(cs / 360000)}:${pad2(Math.floor((cs % 360000) / 6000))}:${pad2(Math.floor((cs % 6000) / 100))}.${pad2(cs % 100)}`;
}
/** Braces start override tags and a backslash starts an escape in ASS text; neither belongs in a caption. */
function assText(t: string): string {
  return t.replace(/[\r\n]+/g, " ").replace(/[{}\\]/g, "").replace(/\s+/g, " ").trim();
}
const n1 = (n: number) => (Math.round(n * 10) / 10).toString();

/** The three events that draw one headline line: the cloud, the edge, the letters. */
function headlineEvents(l: HeadlineLine, k: number, end: string): string[] {
  const m = FONT_METRICS[l.font as FontKey];
  const size = (l.em * m.line) / m.upm;
  // \an8 places the top of the line box; the capitals start (ascent - capHeight) below it.
  const y = l.capTop - ((m.ascent - m.capHeight) / m.upm) * l.em;
  // libass adds the spacing after every letter, the last one too; half of it back keeps the line centred.
  const x = l.x + l.spacing / 2;
  const text = assText(l.text);
  if (!text) return [];
  const fade = HEADLINE_SECONDS === null ? "" : `\\fad(0,${HEADLINE_FADE_MS})`;
  const base = `${fade}\\an8\\q2\\fn${m.ass}\\b${m.bold ? 1 : 0}\\fs${n1(size)}\\fsp${n1(l.spacing)}\\fscx100\\fscy100`;
  const dark = (s: { border: number; blur: number; alpha: string; dy: number }) =>
    `{${base}\\pos(${n1(x)},${n1(y + s.dy * k)})\\1c&H000000&\\3c&H000000&\\1a&H${s.alpha}&\\3a&H${s.alpha}&\\bord${n1(s.border * k)}\\blur${n1(s.blur * k)}\\shad0}${text}`;
  const colour = l.color === "cream" ? CREAM : WHITE;
  return [
    `Dialogue: 1,${assTime(0)},${end},Headline,,0,0,0,,${dark(HEADLINE_SHADOW.cloud)}`,
    `Dialogue: 2,${assTime(0)},${end},Headline,,0,0,0,,${dark(HEADLINE_SHADOW.edge)}`,
    `Dialogue: 3,${assTime(0)},${end},Headline,,0,0,0,,{${base}\\pos(${n1(x)},${n1(y)})\\1c&H${colour}&\\1a&H00&\\bord0\\shad0}${text}`,
  ];
}

/**
 * The ASS file for a frame `width` x `height` (as displayed, rotation applied). `headline`
 * is the stored text ("top\nmain", or one line); `lang` is the transcript's language.
 */
export function buildAss(cues: Cue[], headline: string | null, width: number, height: number, lang: string | null | undefined, seconds: number | null): string {
  const k = width / 1080;
  const cap = captionFont(lang);
  const capMetrics = FONT_METRICS[cap];
  const capSize = Math.round(CAPTION_SIZE[cap] * k);
  const marginLR = Math.round(CAPTION_SIDE * k), pad = Math.round(CAPTION_PAD * k);
  const capMarginV = Math.round(height * CAPTION_BOTTOM);
  const lines = [
    "[Script Info]", "ScriptType: v4.00+", `PlayResX: ${width}`, `PlayResY: ${height}`, "ScaledBorderAndShadow: yes", "WrapStyle: 0", "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Caption,${capMetrics.ass},${capSize},&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,${capMetrics.bold ? -1 : 0},0,0,0,100,100,0,0,4,${pad},0,2,${marginLR},${marginLR},${capMarginV},1`,
    // Every headline line sets its own font, size and place; the style only carries the defaults.
    `Style: Headline,${FONT_METRICS.sans.ass},${Math.round(60 * k)},&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,8,0,0,0,1`,
    "", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];
  const end = seconds ? seconds + 1 : 36000;
  const layout = headlineLayout(headline, width, height);
  for (const l of layout?.lines ?? []) lines.push(...headlineEvents(l, k, assTime(HEADLINE_SECONDS === null ? end : Math.min(end, HEADLINE_SECONDS))));
  for (const c of cues) {
    const t = assText(c.text);
    if (t) lines.push(`Dialogue: 0,${assTime(c.s)},${assTime(c.e)},Caption,,0,0,0,,${t}`);
  }
  return lines.join("\n") + "\n";
}
