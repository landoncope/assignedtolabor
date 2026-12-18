// Draws the current headline and caption look into real stored clips, for a person to look
// at before a change to the look ships (first used for Travis's fonts, 2026-12-18).
// READ-ONLY: it reads the videos' rows and files and writes only to the folder you name;
// nothing in the database or the bucket changes.
//
//   node scripts/dev/headline-samples.mjs <out dir> <video id>[="Top line|Main title"] ...
//
// For each clip: two frames (2 s in, and in the middle of a caption), the second one again
// with the parts of the screen the Instagram app covers tinted red (the header over the top
// 12%, the buttons up the right edge from 66%, the username rows under 90%; measured on an
// iPhone 17 Pro Max, 2026-11-01), and the first ten seconds as a video. Then one sheet of
// all the second frames. A clip whose stored headline is still one line is given a two-part
// one by Claude from its stored transcript, through the real API (a cent or two), exactly
// as the caption sweep will; give the headline after "=" to choose it yourself.
// Uses .env.local, the ffmpeg-static binary, and jiti to import the TypeScript sources.
import { createClient } from "@supabase/supabase-js";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
for (const l of readFileSync(path.join(root, ".env.local"), "utf8").split("\n")) {
  const i = l.indexOf("="); if (i < 1 || l.startsWith("#")) continue;
  const k = l.slice(0, i).trim(); if (!(k in process.env)) process.env[k] = l.slice(i + 1).trim().replace(/^["']|["']$/g, "");
}
const require = createRequire(import.meta.url);
const ffmpeg = require("ffmpeg-static");
const jiti = require("jiti").createJiti(import.meta.url);
const { buildAss } = await jiti.import(path.join(root, "src/lib/caption-ass.ts"));
const { headlineLayout, parseHeadline, headlineText } = await jiti.import(path.join(root, "src/lib/headline.ts"));
const { draftCaption } = await jiti.import(path.join(root, "src/lib/captions.ts"));
const { isCueList } = await jiti.import(path.join(root, "src/lib/caption-cues.ts"));

const [outArg, ...items] = process.argv.slice(2);
if (!outArg || items.length === 0) { console.error('usage: node scripts/dev/headline-samples.mjs <out dir> <video id>[="Top line|Main title"] ...'); process.exit(1); }
const out = path.resolve(outArg.replace(/^~(?=\/)/, process.env.HOME ?? "~"));
mkdirSync(out, { recursive: true });
const tmp = mkdtempSync(path.join(tmpdir(), "headline-samples-"));
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const filterPath = (p) => p.replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\\'").replace(/,/g, "\\,");
const ff = (args) => { const r = spawnSync(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", ...args], { encoding: "utf8" }); if (r.status !== 0) throw new Error(r.stderr.slice(-400)); };
const probe = (input) => {
  const e = spawnSync(ffmpeg, ["-hide_banner", "-i", input], { encoding: "utf8" }).stderr;
  const m = e.match(/Stream #\d+:\d+.*?: Video: .*?(\d{2,5})x(\d{2,5})/); let w = Number(m[1]), h = Number(m[2]);
  const rot = e.match(/rotation of (-?[\d.]+) degrees/); if (rot && Math.abs(Math.round(Number(rot[1]) / 90) % 2) === 1) [w, h] = [h, w];
  return { w, h };
};
const ZONES = "drawbox=x=0:y=0:w=iw:h=ih*0.12:color=red@0.28:t=fill,drawbox=x=iw*0.86:y=ih*0.66:w=iw*0.14:h=ih*0.24:color=red@0.28:t=fill,drawbox=x=0:y=ih*0.90:w=iw:h=ih*0.10:color=red@0.28:t=fill";

const firsts = [];
let n = 0;
for (const item of items) {
  n++;
  const [id, given] = item.split("=");
  const { data: v, error } = await db.from("videos").select("id, storage_path, file_purged_at, duration_seconds, language, script, uploader_name, transcript, transcript_language, caption_cues, captions_on, headline, ai_headline, area:areas(name, language)").eq("id", id).maybeSingle();
  if (error || !v) { console.log(`${id}: no such video${error ? ` (${error.message})` : ""}`); continue; }
  if (!v.storage_path || v.file_purged_at) { console.log(`${id}: its file is no longer stored`); continue; }
  let headline = given ? given.replace("|", "\n") : (v.headline ?? v.ai_headline ?? "");
  let how = given ? "given" : "stored";
  if (!given && !parseHeadline(headline).top && v.transcript) {
    const d = await draftCaption({ transcript: v.transcript, transcriptLanguage: v.transcript_language, declaredLanguage: v.language, script: v.script, uploaderName: v.uploader_name, teamName: v.area?.name ?? null, teamLanguage: v.area?.language ?? null, durationSeconds: v.duration_seconds });
    if (d.headline) { how = `drafted now (was "${headlineText(headline)}")`; headline = d.headline; }
  }
  const cues = v.captions_on && isCueList(v.caption_cues) ? v.caption_cues : [];
  const { data: signed, error: sErr } = await db.storage.from("videos").createSignedUrl(v.storage_path, 3600);
  if (sErr) { console.log(`${id}: ${sErr.message}`); continue; }
  const { w, h } = probe(signed.signedUrl);
  const ass = path.join(tmp, `${n}.ass`);
  writeFileSync(ass, buildAss(cues, headline || null, w, h, v.transcript_language, v.duration_seconds));
  const subs = `subtitles=filename='${filterPath(ass)}':fontsdir='${filterPath(path.join(root, "assets", "fonts"))}'`;
  const name = `${String(n).padStart(2, "0")}-${id.slice(0, 8)}`;
  // The second frame: the middle of the first caption that takes two lines, if one starts in the first 20 s.
  const mid = cues.find((c) => c.s > 2.5 && c.s < 20 && c.text.length > 30) ?? cues.find((c) => c.s > 2.5) ?? cues[0];
  const tB = mid ? (mid.s + mid.e) / 2 : 4;
  // The seek comes after the input, so the filter sees the clip's own times and draws the cue that belongs to the frame.
  ff(["-i", signed.signedUrl, "-ss", "2", "-vf", subs, "-frames:v", "1", path.join(out, `${name}-frame-a.png`)]);
  ff(["-i", signed.signedUrl, "-ss", tB.toFixed(2), "-vf", subs, "-frames:v", "1", path.join(out, `${name}-frame-b.png`)]);
  ff(["-i", signed.signedUrl, "-ss", tB.toFixed(2), "-vf", `${subs},${ZONES}`, "-frames:v", "1", path.join(out, `${name}-frame-b-phone.png`)]);
  ff(["-t", "10", "-i", signed.signedUrl, "-map", "0:v:0", "-map", "0:a:0?", "-vf", subs, "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-profile:v", "high", "-pix_fmt", "yuv420p", "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-movflags", "+faststart", path.join(out, `${name}.mp4`)]);
  const l = headlineLayout(headline, w, h);
  console.log(`${name}  ${v.area?.name ?? "no team"}, ${v.duration_seconds ?? "?"} s, ${w}x${h}, ${cues.length} cues  ·  headline ${how}: ${JSON.stringify(headline)}${l ? `  ·  block ${(((l.bottom - l.top) / h) * 100).toFixed(1)}% of the height, to ${((l.bottom / h) * 100).toFixed(1)}%` : ""}`);
  firsts.push(path.join(out, `${name}-frame-b.png`));
}
if (firsts.length > 1) {
  const args = firsts.flatMap((f) => ["-i", f]);
  ff([...args, "-filter_complex", `${firsts.map((_, i) => `[${i}:v]scale=432:768[s${i}]`).join(";")};${firsts.map((_, i) => `[s${i}]`).join("")}hstack=inputs=${firsts.length}`, "-frames:v", "1", path.join(out, "00-sheet.png")]);
  console.log(`sheet: ${path.join(out, "00-sheet.png")}`);
}
rmSync(tmp, { recursive: true, force: true });
