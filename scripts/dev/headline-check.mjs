// Checks of the headline and caption look (2026-12-18) that need no server and no database:
// the layout rules (src/lib/headline.ts), the ASS the render draws (src/lib/caption-ass.ts)
// put through the same ffmpeg the site uses and measured in the pixels, the stored form of
// Claude's two-part answer (src/lib/captions.ts), and the encode plan (src/lib/render-state.ts).
//
//   node scripts/dev/headline-check.mjs [dir to keep the rendered frames in]
//
// It imports the TypeScript sources with jiti (which comes with Tailwind) and draws with the
// ffmpeg-static binary and the fonts in assets/fonts.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const require = createRequire(import.meta.url);
const ffmpeg = require("ffmpeg-static");
const jiti = require("jiti").createJiti(import.meta.url);
const H = await jiti.import(path.join(root, "src/lib/headline.ts"));
const A = await jiti.import(path.join(root, "src/lib/caption-ass.ts"));
const { FONT_METRICS } = await jiti.import(path.join(root, "src/lib/font-metrics.ts"));
const { draftHeadline, parseDraft } = await jiti.import(path.join(root, "src/lib/captions.ts"));
const R = await jiti.import(path.join(root, "src/lib/render-state.ts"));

let passed = 0, failed = 0;
const check = (name, ok, detail = "") => { if (ok) passed++; else failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` · ${detail}` : ""}`); };
const keep = process.argv[2] ? path.resolve(process.argv[2]) : null;
const tmp = mkdtempSync(path.join(tmpdir(), "headline-check-"));
if (keep) mkdirSync(keep, { recursive: true });
const near = (a, b, tol) => Math.abs(a - b) <= tol;

/* ───────────── the stored form ───────────── */
check("two lines are a top line and a title", JSON.stringify(H.parseHeadline("When life feels heavy\nHe carries it")) === JSON.stringify({ top: "When life feels heavy", main: "He carries it" }));
check("one line is a title on its own", JSON.stringify(H.parseHeadline("  Carrying something heavy? ")) === JSON.stringify({ top: "", main: "Carrying something heavy?" }) && JSON.stringify(H.parseHeadline("\nFaith")) === JSON.stringify({ top: "", main: "Faith" }));
check("nothing is nothing", H.parseHeadline(null).main === "" && H.cleanHeadline("  \n ") === "" && H.headlineLayout("", 1080, 1920) === null);
check("the two boxes join with a newline; a top line alone becomes the title", H.joinHeadline(" When life  feels heavy ", "He carries it") === "When life feels heavy\nHe carries it" && H.joinHeadline("Only a top", "") === "Only a top" && H.joinHeadline("", "Only a title") === "Only a title");
check("the parts are cut to what can be drawn", H.joinHeadline("x".repeat(80), "y".repeat(80)) === `${"x".repeat(H.MAX_TOP)}\n${"y".repeat(H.MAX_MAIN)}` && H.joinHeadline("", "z".repeat(90)).length === H.MAX_SINGLE);
check("cleaning twice changes nothing", ["a\nb", "one line", " a \n\n b \n c "].every((t) => H.cleanHeadline(H.cleanHeadline(t)) === H.cleanHeadline(t)) && H.cleanHeadline(" a \n\n b \n c ") === "a\nb c");
check("on one line the parts read as a phrase", H.headlineText("When life feels heavy\nHe carries it") === "When life feels heavy: He carries it" && H.headlineText("Just this") === "Just this");

/* ───────────── the layout, on a 1080 x 1920 frame ───────────── */
const W = 1080, HT = 1920, SAFE = 880;
const lay = (t, w = W, h = HT) => H.headlineLayout(t, w, h);
const tom = lay("If you're funny like\nTom Holland");
check("the sample: a small top line in the sans over the title in the Bodoni, in capitals", tom.lines.length === 2 && tom.lines[0].text === "IF YOU'RE FUNNY LIKE" && tom.lines[0].font === "sans" && tom.lines[0].color === "white" && tom.lines[1].text === "TOM HOLLAND" && tom.lines[1].font === "title" && tom.lines[1].color === "cream", JSON.stringify(tom.lines.map((l) => [l.text, l.font, l.em])));
check("the capitals start at 15% of the height", tom.top === Math.round(HT * 0.15) && tom.lines[0].capTop === tom.top);
check("the title is at least twice the top line's size and sits under it", tom.lines[1].em >= 2 * tom.lines[0].em && tom.lines[1].capTop > tom.lines[0].baseline + 12, `${tom.lines[0].em} and ${tom.lines[1].em}`);
check("the top line is between 40 and 54 px and no wider than the safe width", tom.lines[0].em >= 40 && tom.lines[0].em <= 54 && tom.lines[0].width <= SAFE + 0.5);
check("a short title stays on one line, as wide as fits", tom.lines[1].width <= SAFE + 0.5 && tom.lines[1].em <= 176 && tom.lines[1].em >= 100, `em ${tom.lines[1].em}, width ${tom.lines[1].width}`);
const cases = ["When life feels heavy\nHe carries it", "What changed everything\nOne prayer", "The moment that\nChanged everything", "Si sientes que necesitas algo\nBúscalo a Él", "Keď som sa modlila\nČo život zmení ťažké", "Kapag mabigat ang buhay\nSiya ang sagot", "A\nGod", `${"W".repeat(32)}\n${"W".repeat(24)}`, "Carrying something heavy right now?", "Bakit namin ibinabahagi ang Ebanghelyo ngayon at araw-araw", "Faith", "當生活很沉重的時候\n祂扶持我"];
const all = cases.map((t) => [t, lay(t)]);
check("nothing is ever wider than the safe width", all.every(([, l]) => l.lines.every((x) => x.width <= SAFE + 0.5)), all.map(([, l]) => Math.max(...l.lines.map((x) => x.width))).join(" "));
check("the block is never taller than 16.5% of the frame, so the face stays clear", all.every(([, l]) => l.bottom - l.top <= HT * 0.165 + 0.5), all.map(([, l]) => `${(((l.bottom - l.top) / HT) * 100).toFixed(1)}%`).join(" "));
check("lines never overlap", all.every(([, l]) => l.lines.every((x, i) => i === 0 || x.capTop >= l.lines[i - 1].baseline + 6)));
const longT = lay("The moment that\nChanged everything");
check("a long title takes two lines at a smaller size", longT.lines.length === 3 && longT.lines[1].text === "CHANGED" && longT.lines[2].text === "EVERYTHING" && longT.lines[1].em === longT.lines[2].em && longT.lines[1].em <= 124, JSON.stringify(longT.lines.map((l) => [l.text, l.em])));
const plain = lay("Lo que necesitas\nBuscalo a El"), accented = lay("Lo que necesitas\nBúscalo a Él");
check("capitals with accents get more room above them", accented.lines[1].capTop - accented.lines[0].baseline > plain.lines[1].capTop - plain.lines[0].baseline + 10, `${(plain.lines[1].capTop - plain.lines[0].baseline).toFixed(1)} and ${(accented.lines[1].capTop - accented.lines[0].baseline).toFixed(1)}`);
const single = lay("Carrying something heavy right now?");
check("a title on its own is drawn in the sans, white, on one or two lines", single.lines.every((l) => l.font === "sans" && l.color === "white") && single.lines.length <= 2 && single.lines[0].em >= 54 && single.lines[0].em <= 76, JSON.stringify(single.lines.map((l) => [l.text, l.em])));
const longest = lay("Bakit namin ibinabahagi ang Ebanghelyo ngayon at araw-araw");
check("the longest one-line title still fits, on three lines at most", longest.lines.length <= 3 && longest.lines.every((l) => l.width <= SAFE + 0.5 && l.em >= 44), JSON.stringify(longest.lines.map((l) => [l.text, l.em])));
const cjk = lay("當生活很沉重的時候\n祂扶持我");
check("Chinese is drawn in Noto Sans TC, both lines", cjk.lines.every((l) => l.font === "cjk") && cjk.lines[1].em > cjk.lines[0].em);
const cyr = lay("Когда тяжело\nОн рядом");
check("a title the Bodoni cannot draw falls back to the sans", cyr.lines[1].font === "sans" && cyr.lines[1].width <= SAFE + 0.5);
const half = lay("If you're funny like\nTom Holland", 540, 960);
check("sizes follow the frame width", half.lines.every((l, i) => near(l.em, tom.lines[i].em / 2, 0.2) && near(l.capTop, tom.lines[i].capTop / 2, 1)));
const wide = lay("The moment that\nChanged everything", 1920, 1080);
check("on a landscape frame the block is scaled to keep its share of the height", wide.bottom - wide.top <= 1080 * 0.165 + 0.5 && wide.top === Math.round(1080 * 0.15), `${(((wide.bottom - wide.top) / 1080) * 100).toFixed(1)}%`);
check("every character of our languages is in the fonts' tables", ["sans", "title"].every((f) => [..."ÁÄČĎÉÍĹĽŇÓÔŔŠŤÚÝŽÑÜ¿¡ÀÂÆÇÈÊËÎÏŒÙÛŸ’‘“”–—…?!&"].every((c) => c in FONT_METRICS[f].adv)));

/* ───────────── Claude's two parts, as stored ───────────── */
check("Claude's two parts are stored as two lines", draftHeadline("When life feels heavy", "He carries it") === "When life feels heavy\nHe carries it");
check("quotation marks, hashes and a final full stop are dropped", draftHeadline("“What changed everything”", "One prayer.") === "What changed everything\nOne prayer");
check("a title too long to draw large is kept alone, as one line", draftHeadline("When life feels heavy", "He carries every single one of my burdens") === "He carries every single one of my burdens");
check("no top line, or the old one-key answer, is one line", draftHeadline("", "Carrying something heavy?") === "Carrying something heavy?" && draftHeadline(undefined, "An old headline") === "An old headline" && draftHeadline(undefined, undefined) === "");
check("a top line too long is cut at a word", draftHeadline("When the whole of my life felt far too heavy", "He carries it") === "When the whole of my life felt\nHe carries it");
const answer = (o) => JSON.stringify({ caption: "A caption with a {brace} and a \"quote\".", summary: "A summary.", ...o });
check("an answer with text around its JSON is read", parseDraft(`Here it is:\n${answer({ headline_top: "What you put in", headline_main: "You get out" })}\nDone.`).headline === "What you put in\nYou get out");
// Seen from the real API on 2026-12-18: the object, a remark, the object again.
check("an answer Claude corrected itself is read from its last object", parseDraft(`${answer({ headline_top: "First", headline_main: "Try", headline_main_note: "" })}\n\nWait, that output included an extra key. Corrected, in the exact shape:\n\n${answer({ headline_top: "What you put in", headline_main: "You get out" })}`).headline === "What you put in\nYou get out");
check("an answer that is not JSON is refused", (() => { try { parseDraft("I'm sorry, I can't help with that."); return false; } catch (e) { return /expected JSON/.test(e.message); } })() && (() => { try { parseDraft('{"caption": "cut off'); return false; } catch (e) { return /JSON/.test(e.message); } })());

/* ───────────── the encode plan ───────────── */
const src = (o) => ({ width: 1080, height: 1920, fps: 30, seconds: 30, codec: "h264", ...o });
delete process.env.RENDER_SPEED;
check("a short clip is encoded as before", R.renderPlan(src({}), null).preset === "veryfast" && R.renderPlan(src({}), null).scaleWidth === null);
check("a clip of a minute and a half is still encoded as before", R.renderPlan(src({ seconds: 95 }), null).preset === "veryfast" && R.renderPlan(src({ seconds: 95 }), null).maxFps === 60);
check("a longer clip takes the fastest preset at full size", (() => { const p = R.renderPlan(src({ seconds: 130 }), null); return p.preset === "ultrafast" && p.scaleWidth === null && p.maxFps === 30; })());
check("the clip that ran out of time (110 s of HEVC) is also scaled to 720 wide", (() => { const p = R.renderPlan(src({ seconds: 109.5, codec: "hevc" }), null); return p.preset === "ultrafast" && p.scaleWidth === 720; })(), JSON.stringify(R.renderPlan(src({ seconds: 109.5, codec: "hevc" }), null)));
check("a clip at 60 frames a second counts double; once long it is encoded at 30 before anything else is given up", (() => { const short = R.renderPlan(src({ fps: 60, seconds: 40 }), null), long = R.renderPlan(src({ fps: 60, seconds: 80 }), null); return short.preset === "veryfast" && short.maxFps === 60 && long.preset === "veryfast" && long.maxFps === 30 && long.scaleWidth === null; })());
check("three minutes are scaled to 720 wide", R.renderPlan(src({ seconds: 175 }), null).scaleWidth === 720);
check("a video whose render failed before gets the fastest plan whatever its length", R.renderPlan(src({ seconds: 20 }), null, true).scaleWidth === 720);
check("a frame already 720 wide is not scaled", R.renderPlan(src({ width: 720, height: 1280, seconds: 400 }), null).scaleWidth === null);
check("a landscape frame is scaled to 720 high", R.renderPlan(src({ width: 1920, height: 1080, seconds: 200 }), null).scaleWidth === 1280);
process.env.RENDER_SPEED = "2";
check("RENDER_SPEED=2 doubles the steps and the longest video rendered", R.renderPlan(src({ seconds: 190 }), null).preset === "veryfast" && R.renderPlan(src({ seconds: 290 }), null).scaleWidth === null && R.renderMaxSeconds() === 360 && R.renderSkipReason({ duration_seconds: 300 }) === null);
delete process.env.RENDER_SPEED;
check("videos over three minutes are posted as they are", /posted as they are/.test(R.renderSkipReason({ duration_seconds: 200 }) ?? "") && R.renderSkipReason({ duration_seconds: 170 }) === null);
check("the render key does not depend on the order of a cue's fields (the database returns them reordered)", R.renderKey({ caption_cues: [{ s: 1, e: 2, text: "a" }], captions_on: true, headline: null }) === R.renderKey({ caption_cues: [{ e: 2, s: 1, text: "a" }], captions_on: true, headline: null }) && R.renderKey({ caption_cues: [{ s: 1, e: 2, text: "a" }], captions_on: true, headline: null }) !== R.renderKey({ caption_cues: [{ s: 1, e: 2, text: "b" }], captions_on: true, headline: null }));
check("the render key follows both lines of the headline", R.renderKey({ caption_cues: [], captions_on: true, headline: "a\nb" }) !== R.renderKey({ caption_cues: [], captions_on: true, headline: "a\nc" }) && R.renderKey({ caption_cues: [], captions_on: true, headline: " a \n b " }) === R.renderKey({ caption_cues: [], captions_on: true, headline: "a\nb" }));

/* ───────────── drawn by ffmpeg and measured ───────────── */
const GREY = 90; // a flat grey frame: letters are the bright pixels, shadows and boxes the dark ones
let BG = GREY;   // what that grey reads back as after ffmpeg's colour conversion (measured below)
const filterPath = (p) => p.replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\\'").replace(/,/g, "\\,");
function draw(name, cues, headline, lang = "eng", at = 1) {
  const ass = path.join(tmp, `${name}.ass`);
  writeFileSync(ass, A.buildAss(cues, headline, W, HT, lang, 4));
  const vf = `subtitles=filename='${filterPath(ass)}':fontsdir='${filterPath(path.join(root, "assets", "fonts"))}'`;
  const grey = GREY.toString(16).padStart(2, "0").repeat(3);
  const r = spawnSync(ffmpeg, ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", `color=c=0x${grey}:s=${W}x${HT}:r=10`, "-ss", String(at), "-vf", vf, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: W * HT * 3 + 1024 });
  if (r.status !== 0 || r.stdout.length !== W * HT * 3) throw new Error(`ffmpeg: ${r.stderr?.toString().slice(-300)}`);
  if (keep) spawnSync(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", `color=c=0x${grey}:s=${W}x${HT}:r=10`, "-ss", String(at), "-vf", vf, "-frames:v", "1", path.join(keep, `${name}.png`)]);
  return r.stdout;
}
const px = (buf, x, y) => { const i = (y * W + x) * 3; return [buf[i], buf[i + 1], buf[i + 2]]; };
const bright = (buf, x, y) => { const [r, g, b] = px(buf, x, y); return Math.min(r, g, b) > 200; };
const lum = (buf, x0, y0, x1, y1) => { let s = 0, n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const [r, g, b] = px(buf, x, y); s += (r + g + b) / 3; n++; } return s / n; };
/** The box around the bright pixels between two rows. */
function inkBox(buf, y0, y1) {
  let top = -1, bottom = -1, left = W, right = -1;
  for (let y = Math.max(0, Math.round(y0)); y < Math.min(HT, Math.round(y1)); y++) for (let x = 0; x < W; x++) if (bright(buf, x, y)) { if (top < 0) top = y; bottom = y; if (x < left) left = x; if (x > right) right = x; }
  return { top, bottom, left, right, width: right - left + 1, centre: (left + right + 1) / 2 };
}

const flat = lay("IF YOU ARE FUNNY LIKE\nTOM HOLLAND"); // no apostrophe: every mark is a capital, from the top of the capitals to the baseline
const f1 = draw("headline", [], "IF YOU ARE FUNNY LIKE\nTOM HOLLAND");
BG = lum(f1, 0, HT - 60, W, HT - 10);
const mid = (flat.lines[0].baseline + flat.lines[1].capTop) / 2;
const topBox = inkBox(f1, flat.lines[0].capTop - 30, mid), titleBox = inkBox(f1, mid, flat.lines[1].baseline + 30);
check("the top line's capitals are drawn where the layout puts them", near(topBox.top, flat.lines[0].capTop, 3) && near(topBox.bottom + 1, flat.lines[0].baseline, 3), `rows ${topBox.top} to ${topBox.bottom}, layout ${flat.lines[0].capTop} to ${flat.lines[0].baseline}`);
check("the title's capitals are drawn where the layout puts them", near(titleBox.top, flat.lines[1].capTop, 4) && near(titleBox.bottom + 1, flat.lines[1].baseline, 4), `rows ${titleBox.top} to ${titleBox.bottom}, layout ${flat.lines[1].capTop} to ${flat.lines[1].baseline}`);
check("both lines are centred", near(topBox.centre, W / 2, 6) && near(titleBox.centre, W / 2, 6), `${topBox.centre} and ${titleBox.centre}`);
check("the top line is as wide as the layout says (so it is drawn in Montserrat)", topBox.width <= flat.lines[0].width + 2 && topBox.width >= flat.lines[0].width * 0.94, `${topBox.width} of ${flat.lines[0].width}`);
check("the title is as wide as the layout says (so it is drawn in Bodoni Moda)", titleBox.width <= flat.lines[1].width + 2 && titleBox.width >= flat.lines[1].width * 0.94, `${titleBox.width} of ${flat.lines[1].width}`);
const [tr, tg, tb] = px(f1, Math.round(titleBox.left + 22), Math.round((titleBox.top + titleBox.bottom) / 2));
const stem = (() => { const y = Math.round((titleBox.top + titleBox.bottom) / 2); for (let x = titleBox.left; x < titleBox.right; x++) if (bright(f1, x, y)) return px(f1, x + 6, y); return [0, 0, 0]; })();
check("the title is cream and the top line white", stem[0] > stem[2] + 8 && stem[0] > 225 && (() => { const y = Math.round((topBox.top + topBox.bottom) / 2); for (let x = topBox.left; x < topBox.right; x++) if (bright(f1, x, y)) { const p = px(f1, x + 3, y); return Math.abs(p[0] - p[2]) < 8 && p[0] > 235; } return false; })(), `title ${stem.join(",")}`, tr + tg + tb);
check("there is no box behind the headline: the frame's edge beside it is untouched", near(lum(f1, 8, Math.round(flat.top), 40, Math.round(flat.bottom)), BG, 4) && near(lum(f1, W - 40, Math.round(flat.top), W - 8, Math.round(flat.bottom)), BG, 4), `${lum(f1, 8, Math.round(flat.top), 40, Math.round(flat.bottom)).toFixed(1)} beside ${BG}`);
check("a soft shadow darkens the frame just under the letters", lum(f1, 300, Math.round(flat.bottom) + 6, 780, Math.round(flat.bottom) + 14) < BG * 0.85, lum(f1, 300, Math.round(flat.bottom) + 6, 780, Math.round(flat.bottom) + 14).toFixed(1));
check("the headline leaves everything below 32% of the frame alone", near(lum(f1, 0, Math.round(HT * 0.32), W, Math.round(HT * 0.8)), BG, 0.5), `${lum(f1, 0, Math.round(HT * 0.32), W, Math.round(HT * 0.8)).toFixed(2)} beside ${BG.toFixed(2)}`);

// The caption: Montserrat Bold in its half-black box that ends at 82% of the height.
const f2 = draw("caption", [{ s: 0, e: 3, text: "HHHH" }], null);
const m = FONT_METRICS.sans, em = A.captionEm("sans"), line = A.CAPTION_SIZE.sans, pad = A.CAPTION_PAD;
const lineBottom = HT - Math.round(HT * A.CAPTION_BOTTOM), boxTop = lineBottom - line - pad, boxBottom = lineBottom + pad;
const capBox = inkBox(f2, boxTop, boxBottom);
check("the caption's capitals are Montserrat's size", near(capBox.bottom - capBox.top + 1, (m.capHeight / m.upm) * em, 3), `${capBox.bottom - capBox.top + 1} px, expected ${((m.capHeight / m.upm) * em).toFixed(1)}`);
check("the caption sits in a half-black box", (() => { const v = lum(f2, 520, boxTop + 3, 560, boxTop + 10); return v > BG * 0.38 && v < BG * 0.62; })(), lum(f2, 520, boxTop + 3, 560, boxTop + 10).toFixed(1));
check("the box ends at 82% of the height, above the Reel's username row", near(lum(f2, 400, boxBottom + 4, 680, boxBottom + 30), BG, 2) && lum(f2, 520, boxBottom - 8, 560, boxBottom - 2) < BG * 0.7 && near(boxBottom / HT, 0.82, 0.012), `box ${boxTop} to ${boxBottom}`);
const f3 = draw("both", [{ s: 0, e: 3, text: "I know that my Redeemer lives and he loves me." }], "When life feels heavy\nHe carries it");
check("a headline and a two-line caption are both drawn", inkBox(f3, HT * 0.14, HT * 0.3).top > 0 && inkBox(f3, HT * 0.7, HT * 0.84).top > 0);
const f4 = draw("chinese", [{ s: 0, e: 3, text: "祂扶持我" }], "當生活很沉重的時候\n祂扶持我", "zho");
check("Chinese is drawn (Noto Sans TC), headline and caption", inkBox(f4, HT * 0.14, HT * 0.3).width > 300 && inkBox(f4, HT * 0.7, HT * 0.84).width > 100);

rmSync(tmp, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
