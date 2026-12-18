// Reads the metrics the headline layout needs straight from the font files in assets/fonts
// and writes src/lib/font-metrics.ts: units per em, the line box libass sizes text by
// (OS/2 winAscent + winDescent), the cap height, and the advance of every character a
// headline in our languages may contain. The render (src/lib/caption-ass.ts) and the review
// page's preview both lay the headline out from this table (src/lib/headline.ts), so they
// agree without loading a font in Node. Run it again whenever a file in assets/fonts changes.
//
//   node scripts/dev/font-metrics.mjs            write the table
//   node scripts/dev/font-metrics.mjs --check    also list characters a font lacks for our languages
//   node scripts/dev/font-metrics.mjs --file path/to/font.ttf   print one font's metrics (no write)
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
/** `ass` is the family name libass finds the file by; `bold` the style's Bold flag (0 for a face whose weight is in its name, or libass would thicken it again). */
const FONTS = [
  { key: "sans", ass: "Montserrat", bold: true, file: "Montserrat-Bold.ttf" },
  { key: "title", ass: "Bodoni Moda Black", bold: false, file: "BodoniModa-Black.ttf" },
  { key: "cjk", ass: "Noto Sans TC", bold: true, file: "NotoSansTC-Bold.otf" },
];
/** Everything a headline or caption in our languages can contain (Slovak, Spanish, French, Tagalog, Swahili, English). */
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"
  + "ÁÄČĎÉÍĹĽŇÓÔŔŠŤÚÝŽáäčďéíĺľňóôŕšťúýž" + "ÑñÜü¿¡" + "ÀÂÆÇÈÊËÎÏŒÙÛŸàâæçèêëîïœùûÿ" + "ÃÕãõÌÒìòŘřĚěŮů";
const MARKS = " .,;:!?'\"-–—…’‘“”&()/%+#@«»";
const CHARS = [...new Set(LETTERS + MARKS)];

export function readFont(file) {
  const b = readFileSync(file);
  const u16 = (o) => b.readUInt16BE(o), i16 = (o) => b.readInt16BE(o), u32 = (o) => b.readUInt32BE(o);
  const tables = {};
  for (let i = 0, n = u16(4); i < n; i++) { const o = 12 + i * 16; tables[b.toString("latin1", o, o + 4)] = { off: u32(o + 8), len: u32(o + 12) }; }
  const need = (t) => { if (!tables[t]) throw new Error(`${file}: no ${t} table`); return tables[t].off; };
  const upm = u16(need("head") + 18);
  const hhea = need("hhea");
  const nH = u16(hhea + 34);
  const os2 = need("OS/2");
  const os2Version = u16(os2);
  const metrics = {
    upm, hheaAscent: i16(hhea + 4), hheaDescent: i16(hhea + 6), winAscent: u16(os2 + 74), winDescent: u16(os2 + 76),
    typoAscent: i16(os2 + 68), typoDescent: i16(os2 + 70), capHeight: os2Version >= 2 ? i16(os2 + 88) : 0,
  };
  // cmap: prefer a full Unicode subtable (format 12), else the BMP one (format 4).
  const cmap = need("cmap");
  let f4 = 0, f12 = 0;
  for (let i = 0, n = u16(cmap + 2); i < n; i++) {
    const o = cmap + 4 + i * 8; const pid = u16(o), eid = u16(o + 2), sub = cmap + u32(o + 4); const fmt = u16(sub);
    if (fmt === 12 && ((pid === 3 && eid === 10) || pid === 0)) f12 = sub;
    if (fmt === 4 && ((pid === 3 && eid === 1) || pid === 0)) f4 = sub;
  }
  const glyphOf = (cp) => {
    if (f12) {
      for (let i = 0, n = u32(f12 + 12); i < n; i++) { const o = f12 + 16 + i * 12; const s = u32(o), e = u32(o + 4); if (cp >= s && cp <= e) return u32(o + 8) + (cp - s); }
      return 0;
    }
    if (!f4 || cp > 0xffff) return 0;
    const segX2 = u16(f4 + 6); const ends = f4 + 14, starts = ends + segX2 + 2, deltas = starts + segX2, ranges = deltas + segX2;
    for (let i = 0; i < segX2; i += 2) {
      if (cp > u16(ends + i)) continue;
      const s = u16(starts + i); if (cp < s) return 0;
      const ro = u16(ranges + i);
      if (ro === 0) return (cp + u16(deltas + i)) & 0xffff;
      const g = u16(ranges + i + ro + (cp - s) * 2);
      return g === 0 ? 0 : (g + u16(deltas + i)) & 0xffff;
    }
    return 0;
  };
  const hmtx = need("hmtx");
  const advanceOf = (gid) => u16(hmtx + Math.min(gid, nH - 1) * 4);
  return { metrics, glyphOf, advanceOf };
}

function table(file) {
  const f = readFont(file);
  const adv = {}; const missing = [];
  for (const ch of CHARS) { const g = f.glyphOf(ch.codePointAt(0)); if (!g) { missing.push(ch); continue; } adv[ch] = f.advanceOf(g); }
  const caps = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((c) => adv[c]).filter(Boolean);
  return { ...f.metrics, avgCap: Math.round(caps.reduce((a, c) => a + c, 0) / caps.length), adv, missing };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args[0] === "--file") {
    const t = table(args[1]);
    console.log(JSON.stringify({ ...t, adv: undefined, missing: t.missing.join("") }, null, 1));
    process.exit(0);
  }
  const out = {};
  for (const f of FONTS) {
    const t = table(path.join(root, "assets", "fonts", f.file));
    if (args.includes("--check")) console.log(`${f.ass}: ${t.missing.length ? `lacks ${t.missing.join(" ")}` : "has every character listed"}`);
    // Characters a font lacks are left out of its table; the layout then falls back (see src/lib/headline.ts).
    out[f.key] = { ass: f.ass, bold: f.bold, file: f.file, upm: t.upm, line: t.winAscent + t.winDescent, ascent: t.winAscent, capHeight: t.capHeight, avgCap: t.avgCap, adv: t.adv };
  }
  const body = Object.entries(out).map(([k, v]) => `  ${k}: ${JSON.stringify(v)},`).join("\n");
  writeFileSync(path.join(root, "src", "lib", "font-metrics.ts"), `// Generated by scripts/dev/font-metrics.mjs from the files in assets/fonts. Do not edit by hand.
export type FontKey = "sans" | "title" | "cjk";
export type FontMetrics = {
  /** The family name libass finds the file by, and the style's Bold flag. */
  ass: string; bold: boolean; file: string;
  /** Font units per em; the line box libass sizes text by (OS/2 winAscent + winDescent); winAscent; the height of a capital. */
  upm: number; line: number; ascent: number; capHeight: number;
  /** The average capital's advance, used for a character the table lacks; then each character's advance. */
  avgCap: number; adv: Record<string, number>;
};
export const FONT_METRICS: Record<FontKey, FontMetrics> = {
${body}
};
`);
  console.log("wrote src/lib/font-metrics.ts");
}
