// End-to-end check of the AI caption sweep against the mock providers
// (scripts/dev/captions-mock.mjs), through the real cron route and review pages.
//   1. node scripts/dev/captions-mock.mjs                      (port 3997)
//   2. ELEVENLABS_BASE=http://127.0.0.1:3997 ANTHROPIC_BASE=http://127.0.0.1:3997 \
//      ELEVENLABS_API_KEY=mock-el ANTHROPIC_API_KEY=mock-anthropic NEXT_PUBLIC_TURNSTILE_SITE_KEY= \
//      NEXT_PUBLIC_SITE_URL=http://localhost:3001 npx next build && (same env) npx next start -p 3001
//   3. node scripts/dev/captions-check.mjs http://localhost:3001 [http://127.0.0.1:3997] [screenshot-dir]
// Uses the Supabase project in .env.local (the live one): a throwaway admin, a Klingon
// test team and a few small videos; everything is deleted at the end.
import { createClient } from "@supabase/supabase-js";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const base = process.argv[2] ?? "http://localhost:3001";
const mock = process.argv[3] ?? "http://127.0.0.1:3997";
const env = Object.fromEntries(readFileSync(".env.local", "utf8").split("\n").filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const ts = Date.now();
let passed = 0, failed = 0;
const check = (name, ok, detail = "") => { if (ok) passed++; else failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` · ${detail}` : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const video = async (id, cols) => (await db.from("videos").select(cols).eq("id", id).single()).data;
const until = async (fn, ms = 30_000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(1000); } };
// Every run is limited to this script's own videos: the local build talks to the LIVE
// database, and an unrestricted sweep would caption real videos with the mock's answers.
const cron = async (ids, q = "") => { if (!ids.length) throw new Error("cron() needs the ids to limit the sweep to"); const url = `${base}/api/cron/captions?only=${ids.join(",")}${q}`; const r = await fetch(url, { headers: { authorization: `Bearer ${env.CRON_SECRET}` } }); const j = await r.json(); if (process.env.DEBUG) console.log("cron", url, r.status, JSON.stringify(j).slice(0, 300)); return { status: r.status, ...j }; };
const cfg = (q) => fetch(`${mock}/__config?${q}`);
const mockState = async () => (await fetch(`${mock}/__state`)).json();
const TRANSCRIPT_START = "Kumusta po.";
// The mock's whole transcript (scripts/dev/captions-mock.mjs), for the word count and the old video.
const TRANSCRIPT = "Kumusta po. Gusto ko lang ibahagi na ang panalangin ang nagbigay sa akin ng kapayapaan nang mawalan ako ng trabaho. Hindi ako nag-iisa. Subukan ninyo ring manalangin ngayong gabi.";

const created = { userId: null, areaId: null, areaId2: null, videoIds: [], paths: [] };
const tmp = mkdtempSync(join(tmpdir(), "captions-check-"));
let browser;
try {
  check("app is up", (await fetch(`${base}/`)).ok);
  check("mock is up", (await fetch(`${mock}/__state`)).ok);
  await fetch(`${mock}/__reset`, { method: "POST" });

  // A throwaway admin, a test team, a small clip.
  const email = `captions-check-${ts}@example.com`;
  const { data: u, error: uErr } = await db.auth.admin.createUser({ email, email_confirm: true });
  if (uErr) throw new Error(uErr.message);
  created.userId = u.user.id;
  await until(async () => (await db.from("profiles").select("id").eq("id", created.userId).maybeSingle()).data, 10_000);
  await db.from("profiles").update({ role: "admin", display_name: "Captions Check" }).eq("id", created.userId);
  const { data: area, error: aErr } = await db.from("areas").insert({ name: "Captions Mock Team", language: "Klingon", is_active: true, sort_order: 999 }).select("id").single();
  if (aErr) throw new Error(aErr.message);
  created.areaId = area.id;
  // Team A counts as connected to Instagram (the page only looks at these two fields); team B is not.
  await db.from("areas").update({ instagram_user_id: "mock-ig-user", instagram_handle: "captions_mock" }).eq("id", created.areaId);
  const { data: area2, error: a2Err } = await db.from("areas").insert({ name: "Captions Mock Team B", language: "Vulcan", is_active: true, sort_order: 999 }).select("id").single();
  if (a2Err) throw new Error(a2Err.message);
  created.areaId2 = area2.id;
  const file = join(tmp, "clip.mp4");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=size=360x640:rate=30", "-f", "lavfi", "-i", "sine=frequency=440", "-t", "4", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", file]);
  const bytes = readFileSync(file);
  let n = 0;
  async function addVideo(fields) {
    const path = `${created.userId}/captions-${ts}-${n++}.mp4`;
    const { error: upErr } = await db.storage.from("videos").upload(path, bytes, { contentType: "video/mp4" });
    if (upErr) throw new Error(upErr.message);
    created.paths.push(path);
    const { data: v, error: vErr } = await db.from("videos").insert({ user_id: created.userId, area_id: created.areaId, language: "Klingon", storage_path: path, file_name: `captions-${n}.mp4`, file_size: bytes.length, mime_type: "video/mp4", duration_seconds: 4, uploader_name: "Maria", status: "pending", managers_notified_at: new Date().toISOString(), ...fields }).select("id").single();
    if (vErr) throw new Error(vErr.message);
    created.videoIds.push(v.id);
    await sleep(20); // distinct created_at
    return { id: v.id, path };
  }
  const script = { hook: "Hook one", body: "A short word about faith.", cta: "Learn more at the link." };
  const A = await addVideo({ script });
  const B = await addVideo({ script: null, status: "approved", reviewed_by: created.userId, reviewed_at: new Date().toISOString(), area_id: created.areaId2 });
  const C = await addVideo({ script: null, storage_path: null, file_purged_at: new Date().toISOString() });
  const shots = join(process.argv[4] ?? tmp, "shots"); mkdirSync(shots, { recursive: true });

  check("cron without the secret is 401", (await fetch(`${base}/api/cron/captions`)).status === 401);

  // Dry run: approved first, then the newest pending; the purged one is reported as skipped.
  const dry = await cron([A.id, B.id, C.id], "&dry=1");
  check("dry run is configured and reports three videos", dry.configured === true && dry.dry === true && dry.results.length === 3, JSON.stringify(dry.results));
  check("dry run: approved video comes first, then the purged one is skipped, then A", dry.results[0]?.id === B.id && dry.results[0].result === "would" && dry.results[1]?.id === C.id && dry.results[1].result === "skipped" && dry.results[2]?.id === A.id, dry.results.map((r) => r.result).join(","));
  check("dry run changed nothing", (await video(A.id, "caption_state, transcript")).caption_state === null && (await mockState()).stt.length === 0);

  // The real sweep.
  const run1 = await cron([A.id, B.id, C.id]);
  check("sweep: B done, C skipped, A done", run1.results.length === 3 && run1.results[0].result === "done" && run1.results[1].result === "skipped" && run1.results[2].result === "done", JSON.stringify(run1.results));
  const vA = await video(A.id, "transcript, transcript_language, transcript_confidence, ai_caption, ai_summary, caption_state, caption_attempts, caption_error, captioned_at");
  check("A has the transcript, language and confidence", vA?.transcript?.startsWith(TRANSCRIPT_START) && vA.transcript_language === "tgl" && Math.abs(vA.transcript_confidence - 0.98) < 0.001, JSON.stringify({ lang: vA?.transcript_language, conf: vA?.transcript_confidence }));
  check("A has the caption and the summary, state done", vA?.ai_caption?.includes("Hindi ako nag-iisa") && vA.ai_summary?.includes("prayer") && vA.caption_state === "done" && !!vA.captioned_at && vA.caption_error === null && vA.caption_attempts === 0);
  // The words with their times, the cues made from them, and the headline (2026-11-01).
  const wA = await video(A.id, "transcript_words, caption_cues, ai_headline, headline");
  check("A has the timed words (spacing entries dropped) and cues grouped from them", Array.isArray(wA?.transcript_words) && wA.transcript_words.length === TRANSCRIPT.split(" ").length && wA.transcript_words[0].t === "Kumusta" && Array.isArray(wA.caption_cues) && wA.caption_cues.length >= 3 && wA.caption_cues[0].text.startsWith("Kumusta po.") && wA.caption_cues[0].s < wA.caption_cues[0].e, JSON.stringify({ words: wA?.transcript_words?.length, cues: wA?.caption_cues?.length, first: wA?.caption_cues?.[0] }));
  // Two parts since 2026-12-18, stored as "top line\nmain title".
  const TWO = "Nang mawalan ako ng trabaho\nHindi ako nag-iisa";
  check("A has the suggested headline in its two parts, adopted as the headline", wA?.ai_headline === TWO && wA.headline === TWO, JSON.stringify(wA?.ai_headline));
  const vC = await video(C.id, "caption_state, caption_error, transcript");
  check("C (purged) is skipped without any request", vC?.caption_state === "skipped" && /no longer stored/.test(vC.caption_error ?? "") && vC.transcript === null, vC?.caption_error);
  let st = await mockState();
  check("two transcriptions, the approved video first", st.stt.length === 2 && st.stt[0].source_url?.includes(B.path) && st.stt[1].source_url?.includes(A.path), st.stt.map((c) => c.source_url?.split("/").pop()?.split("?")[0]).join(","));
  check("transcription asked for scribe_v2 without diarization or audio events, with word times", st.stt.every((c) => c.model_id === "scribe_v2" && c.diarize === "false" && c.tag_audio_events === "false" && c.timestamps_granularity === "word"));
  check("mock fetched the signed file URL in full", st.fetched.length === 2 && st.fetched.every((f) => f.status === 200 && f.bytes === bytes.length), JSON.stringify(st.fetched[0]));
  const claudeA = st.claude[1];
  check("Claude got the transcript, the team, the name and the script", claudeA?.user.includes(TRANSCRIPT_START) && claudeA.user.includes("Captions Mock Team (Klingon)") && claudeA.user.includes("Speaker's first name: Maria") && claudeA.user.includes("A short word about faith.") && claudeA.user.includes("Language detected in the audio: tgl"), claudeA?.user.slice(0, 200));
  check("Claude got the model and a system prompt", claudeA?.model === "claude-sonnet-5-5" && claudeA.systemChars > 500, claudeA?.model);
  check("the approved video without a script says so", st.claude[0]?.user.includes("(none; they improvised)") && st.claude[0].user.includes("Captions Mock Team B (Vulcan)"));
  check("nothing left to do", (await cron([A.id, B.id, C.id])).results.length === 0);

  // A video captioned before 2026-11-01: a transcript but no timed words and no headline.
  // The sweep transcribes it again for the words (approved videos only) and asks for a headline.
  const R = await addVideo({ script: null, status: "approved", reviewed_by: created.userId, reviewed_at: new Date().toISOString(), transcript: TRANSCRIPT, transcript_language: "tgl", transcript_confidence: 0.9, ai_caption: "An old caption", ai_summary: "An old summary", caption_state: "done", captioned_at: new Date().toISOString() });
  const dryR = await cron([R.id], "&dry=1");
  check("dry run: an old approved video would be transcribed again for the words and given a headline", dryR.results.some((r) => r.id === R.id && /word times/.test(r.detail)) && dryR.results.some((r) => r.id === R.id && /headline/.test(r.detail)), JSON.stringify(dryR.results));
  const sttBeforeR = (await mockState()).stt.length;
  const runR = await cron([R.id]);
  check("sweep: the old video is retimed and headlined", runR.results.some((r) => r.id === R.id && r.result === "retimed" && /cues/.test(r.detail)) && runR.results.some((r) => r.id === R.id && r.result === "headlined"), JSON.stringify(runR.results));
  const vR = await video(R.id, "transcript, transcript_words, caption_cues, ai_caption, ai_headline, headline, caption_state");
  check("the old video keeps its caption and gains the words, cues and headline", vR?.ai_caption === "An old caption" && vR.caption_state === "done" && Array.isArray(vR.transcript_words) && vR.transcript_words.length > 10 && Array.isArray(vR.caption_cues) && vR.caption_cues.length >= 3 && vR.ai_headline === TWO && vR.headline === TWO, JSON.stringify({ words: vR?.transcript_words?.length, cues: vR?.caption_cues?.length, headline: vR?.headline }));
  check("that cost one transcription", (await mockState()).stt.length === sttBeforeR + 1);
  check("nothing left to do for it", (await cron([R.id])).results.length === 0);

  // Videos captioned before the two-line look (2026-12-18) carry a one-line suggestion. The sweep asks
  // once more: S still has the suggestion as its headline and follows; T's lead wrote their own, which stays;
  // U's thought does not split, so it keeps one line. None is asked twice.
  const old = { script: null, status: "approved", reviewed_by: created.userId, reviewed_at: new Date().toISOString(), transcript: TRANSCRIPT, transcript_language: "tgl", transcript_confidence: 0.9, transcript_words: [{ t: "Kumusta", s: 0.1, e: 0.5 }], caption_cues: [{ s: 0, e: 1, text: "Kumusta" }], ai_caption: "An old caption", ai_summary: "An old summary", caption_state: "done", captioned_at: "2026-12-01T10:00:00Z", ai_headline: "An old one-line headline" };
  const S = await addVideo({ ...old, headline: "An old one-line headline" });
  const T = await addVideo({ ...old, headline: "The lead wrote this" });
  const U = await addVideo({ ...old, headline: null });
  const dryS = await cron([S.id, T.id, U.id], "&dry=1");
  check("dry run: the old one-line headlines would be suggested again", [S, T, U].every((x) => dryS.results.some((r) => r.id === x.id && /two lines/.test(r.detail))), JSON.stringify(dryS.results));
  const claudeBeforeS = (await mockState()).claude.length;
  const runS = await cron([S.id, T.id]);
  check("sweep: both are restyled", [S, T].every((x) => runS.results.some((r) => r.id === x.id && r.result === "restyled")), JSON.stringify(runS.results));
  const vS = await video(S.id, "ai_headline, headline, captioned_at, ai_caption");
  check("the untouched one gets the two-line headline and keeps its caption", vS?.ai_headline === TWO && vS.headline === TWO && vS.ai_caption === "An old caption" && new Date(vS.captioned_at) >= new Date(ts), JSON.stringify(vS));
  const vT = await video(T.id, "ai_headline, headline");
  check("the lead's own headline stays; only the suggestion changes", vT?.ai_headline === TWO && vT.headline === "The lead wrote this", JSON.stringify(vT));
  await cfg("claude=oneline");
  const runU = await cron([U.id]);
  const vU = await video(U.id, "ai_headline, headline");
  check("a thought that does not split stays one line", runU.results.some((r) => r.id === U.id && r.result === "restyled") && vU?.ai_headline === "Hindi ako nag-iisa" && vU.headline === "Hindi ako nag-iisa", JSON.stringify(vU));
  check("that cost one draft each and no transcription", (await mockState()).claude.length === claudeBeforeS + 3 && (await mockState()).stt.length === sttBeforeR + 1);
  check("none is asked twice", (await cron([S.id, T.id, U.id])).results.length === 0);

  // The review pages, signed in through the same link our emails use.
  const { data: link, error: lErr } = await db.auth.admin.generateLink({ type: "magiclink", email });
  if (lErr) throw new Error(lErr.message);
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await (await browser.newContext({ viewport: { width: 420, height: 900 } })).newPage();
  await page.goto(`${base}/auth/confirm?token_hash=${link.properties.hashed_token}&type=magiclink&next=/review`);
  await page.waitForURL(/\/review/);
  const list = await page.textContent("body");
  check("review list shows the summary line", list.includes("Maria says prayer gave her peace"));
  await page.goto(`${base}/review/${A.id}`);
  const box = page.locator("textarea").first();
  check("caption box starts with the suggested caption", (await box.inputValue()) === vA.ai_caption);
  let body = await page.textContent("body");
  check("hint says it is suggested", body.includes("Suggested from what they say in the video"));
  check("page shows What they say with the summary", body.includes("What they say") && body.includes("Maria says prayer gave her peace"));
  await page.getByText(/^Transcript \(/).click();
  body = await page.textContent("body");
  check("transcript opens, labelled automatic with the language", body.includes(TRANSCRIPT_START) && /Transcript \(Tagalog, automatic/.test(body), body.match(/Transcript \([^)]*\)/)?.[0]);
  await page.screenshot({ path: join(shots, "review-suggested.png"), fullPage: true });
  await page.getByRole("button", { name: "Use the script" }).click();
  check("Use the script swaps the box to the script", (await box.inputValue()).includes("A short word about faith.") && (await page.textContent("body")).includes("script; edit as you like"));
  await page.getByRole("button", { name: "Use the suggested caption" }).click();
  check("Use the suggested caption swaps it back", (await box.inputValue()) === vA.ai_caption);
  await page.goto(`${base}/review/${B.id}`);
  body = await page.textContent("body");
  check("approved video on a team without Instagram shows the manual flow with the caption box prefilled", (await page.locator("textarea").first().inputValue()) === (await video(B.id, "ai_caption")).ai_caption && body.includes("Download video") && body.includes("Copy caption") && body.includes("Suggested from what they say"));
  check("its hint has no Use the script button (no script)", !(await page.getByRole("button", { name: "Use the script" }).count()));
  await page.screenshot({ path: join(shots, "review-manual.png"), fullPage: true });

  // Quota: the sweep stops at once, counts no attempt, and the other video is untouched.
  const D = await addVideo({ script: null });
  const D2 = await addVideo({ script: null });
  await cfg("stt=quota");
  const runQ = await cron([D.id, D2.id]);
  check("quota: one deferred result and the sweep stops", runQ.results.length === 1 && runQ.results[0].id === D2.id && runQ.results[0].result === "deferred" && /quota_exceeded/.test(runQ.results[0].detail), JSON.stringify(runQ.results));
  const vD2 = await video(D2.id, "caption_state, caption_attempts, caption_error");
  check("quota: no attempt counted, reason recorded", vD2?.caption_state === null && vD2.caption_attempts === 0 && /quota/.test(vD2.caption_error ?? ""));
  const vD = await video(D.id, "caption_state, caption_attempts, caption_error");
  check("quota: the next video was not touched", vD?.caption_state === null && vD.caption_attempts === 0 && vD.caption_error === null);
  const runQ2 = await cron([D.id, D2.id]);
  check("after the quota clears both are done", runQ2.results.length === 2 && runQ2.results.every((r) => r.result === "done"), JSON.stringify(runQ2.results));
  check("caption_error is cleared on success", (await video(D2.id, "caption_error")).caption_error === null);

  // A file the service cannot read: three counted attempts, then failed; the page says so.
  const E = await addVideo({ script });
  for (let i = 1; i <= 3; i++) { await cfg("stt=fail"); const r = await cron([E.id]); check(`unreadable file: attempt ${i} ${i < 3 ? "deferred" : "failed"}`, r.results[0]?.id === E.id && r.results[0].result === (i < 3 ? "deferred" : "failed") && r.results[0].detail.includes(`attempt ${i} of 3`), r.results[0]?.detail); }
  const vE = await video(E.id, "caption_state, caption_attempts, caption_error, transcript");
  check("unreadable file: state failed after 3 attempts, no transcript", vE?.caption_state === "failed" && vE.caption_attempts === 3 && /Could not download/.test(vE.caption_error ?? "") && vE.transcript === null);
  check("failed video is not retried", (await cron([E.id])).results.length === 0);
  await page.goto(`${base}/review/${E.id}`);
  body = await page.textContent("body");
  check("page falls back to the script and names the reason", (await page.locator("textarea").first().inputValue()).includes("A short word about faith.") && body.includes("No suggested caption: Speech to text") && body.includes("script; edit as you like"));
  await page.screenshot({ path: join(shots, "review-failed.png"), fullPage: true });

  // Claude trouble: an unusable answer counts and keeps the transcript; an outage counts nothing; the retry does not transcribe again.
  const F = await addVideo({ script: null });
  st = await mockState(); const sttBefore = st.stt.length;
  await cfg("claude=garbage");
  const rG = await cron([F.id]);
  check("garbage answer: deferred, attempt 1", rG.results[0]?.result === "deferred" && /expected JSON/.test(rG.results[0].detail) && /attempt 1 of 3/.test(rG.results[0].detail), rG.results[0]?.detail);
  const vF1 = await video(F.id, "transcript, caption_attempts, caption_state, ai_caption");
  check("garbage answer: transcript kept, no caption yet", vF1?.transcript?.startsWith(TRANSCRIPT_START) && vF1.caption_attempts === 1 && vF1.caption_state === null && vF1.ai_caption === null);
  await cfg("claude=overloaded");
  const rO = await cron([F.id]);
  check("overloaded: deferred without counting", rO.results[0]?.result === "deferred" && /overloaded/i.test(rO.results[0].detail) && !/attempt/.test(rO.results[0].detail), rO.results[0]?.detail);
  check("overloaded: attempts unchanged", (await video(F.id, "caption_attempts")).caption_attempts === 1);
  const rF = await cron([F.id]);
  check("then done", rF.results[0]?.result === "done");
  st = await mockState();
  check("the stored transcript was reused: one transcription for three tries", st.stt.length === sttBefore + 1, `${st.stt.length - sttBefore} transcriptions`);
  check("Claude was asked three times in all for that video", st.claude.length >= 3);

  // Silence.
  const G = await addVideo({ script: null });
  await cfg("stt=empty");
  const rS = await cron([G.id]);
  const vG = await video(G.id, "caption_state, caption_error, transcript");
  check("silent clip: skipped with the reason, transcript empty", rS.results[0]?.result === "skipped" && vG?.caption_state === "skipped" && /No speech/.test(vG.caption_error ?? "") && vG.transcript === "", vG?.caption_error);

  // ───── The AI lead (2026-12-09): a recommendation per video from the transcript and a frame. It decides nothing. ─────
  const aiCron = async (ids, q = "") => { const url = `${base}/api/cron/ai-review?${ids ? `only=${ids.join(",")}` : ""}${q}`; const r = await fetch(url, { headers: { authorization: `Bearer ${env.CRON_SECRET}` } }); const j = await r.json(); if (process.env.DEBUG) console.log("ai", url, r.status, JSON.stringify(j).slice(0, 300)); return { status: r.status, ...j }; };
  const frame = join(tmp, "frame.jpg");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=navy:s=90x160", "-frames:v", "1", frame]);
  await db.from("videos").update({ thumbnail: `data:image/jpeg;base64,${readFileSync(frame).toString("base64")}` }).eq("id", A.id);
  check("the AI lead's cron without the secret is 401", (await fetch(`${base}/api/cron/ai-review`)).status === 401);
  const aiDry = await aiCron([A.id, C.id, G.id], "&dry=1");
  check("dry run: A would be reviewed; the purged and the silent one have no speech to read", aiDry.configured === true && aiDry.results.length === 3 && aiDry.results.find((r) => r.id === A.id)?.detail === "review (pending)" && aiDry.results.filter((r) => /no speech/.test(r.detail)).length === 2, JSON.stringify(aiDry.results));
  const unscoped = await aiCron(null, "dry=1");
  check("an unscoped run leaves videos uploaded in the last minutes alone", Array.isArray(unscoped.results) && !unscoped.results.some((r) => created.videoIds.includes(r.id)), JSON.stringify(unscoped.results));
  const reviewsBefore = (await mockState()).reviews.length;
  const aiRun = await aiCron([A.id, C.id, G.id]);
  check("sweep: A reviewed, the other two skipped", aiRun.results.find((r) => r.id === A.id)?.result === "done" && aiRun.results.find((r) => r.id === A.id).verdict === "post" && aiRun.results.filter((r) => r.result === "skipped").length === 2, JSON.stringify(aiRun.results));
  const rA = await video(A.id, "status, publish_state, reviewed_by, ai_review, ai_review_state, ai_reviewed_at, ai_review_error");
  check("A carries the recommendation: verdict, reason, every check, what it saw", rA?.ai_review_state === "done" && rA.ai_review?.verdict === "post" && /prayer gave her peace/.test(rA.ai_review.reason) && Object.keys(rA.ai_review.checks).length === 9 && Object.values(rA.ai_review.checks).every((c) => c === "ok") && rA.ai_review.saw === 1 && rA.ai_review.model === "claude-opus-5-5" && !!rA.ai_review.criteria && !!rA.ai_reviewed_at, JSON.stringify(rA?.ai_review));
  check("and is otherwise untouched: still waiting for a person, nothing queued", rA.status === "pending" && rA.publish_state === null && rA.reviewed_by === null);
  st = await mockState();
  const asked = st.reviews[reviewsBefore];
  check("one request for the three videos", st.reviews.length === reviewsBefore + 1);
  check("Claude got the transcript, the team, the picture check and one frame", asked?.images === 1 && asked.text.includes(TRANSCRIPT_START) && asked.text.includes("Captions Mock Team") && asked.text.includes("Frames of the picture provided: 1") && asked.text.includes("Language detected in the audio: tgl") && asked.text.includes("A short word about faith."), asked?.text.slice(0, 160).replace(/\n/g, " "));
  check("with the model, the effort, the answer's schema and the refusal fallback", asked.model === "claude-opus-5-5" && asked.effort === "high" && asked.fallbacks === "default" && /server-side-fallback-2026-07-01/.test(asked.beta ?? "") && ["verdict", "reason", "concerns", "checks"].every((k) => asked.schemaKeys.includes(k)) && asked.systemChars > 1500, JSON.stringify({ model: asked.model, beta: asked.beta, fallbacks: asked.fallbacks, keys: asked.schemaKeys }));
  check("the request does not tell it what a person decided", !/approved|rejected|not selected|posted/i.test(asked.text));
  const vGr = await video(G.id, "ai_review_state, ai_review_error, ai_review");
  check("the silent clip is marked as needing a person, with no request made", vGr?.ai_review_state === "skipped" && /no speech to read/.test(vGr.ai_review_error ?? "") && vGr.ai_review === null);
  check("nothing left to do for them", (await aiCron([A.id, C.id, G.id])).results.length === 0);
  // The other answers.
  await cfg("review=person");
  const rD = await aiCron([D.id]);
  const vDr = await video(D.id, "ai_review");
  check("a judgement call: wants a person, with what to look at", rD.results[0]?.verdict === "person" && vDr.ai_review.verdict === "person" && vDr.ai_review.concerns.length === 1 && /neighbour Jun/.test(vDr.ai_review.concerns[0]) && vDr.ai_review.checks.privacy === "concern" && vDr.ai_review.saw === 0, JSON.stringify(vDr.ai_review));
  await cfg("review=no");
  await aiCron([D2.id]);
  check("a clear breach: would not post", (await video(D2.id, "ai_review")).ai_review?.verdict === "no");
  await cfg("review=garbage");
  const rBad = await aiCron([R.id]);
  check("an unusable answer counts an attempt and is tried again", rBad.results[0]?.result === "deferred" && /attempt 1 of 3/.test(rBad.results[0].detail) && (await video(R.id, "ai_review_state")).ai_review_state === null, JSON.stringify(rBad.results));
  await cfg("review=overloaded");
  const rOver = await aiCron([R.id]);
  check("an outage counts nothing and ends the run", rOver.results[0]?.result === "deferred" && /overloaded/i.test(rOver.results[0].detail) && !/attempt/.test(rOver.results[0].detail), JSON.stringify(rOver.results));
  await cfg("review=refusal");
  const rRef = await aiCron([R.id]);
  const vRr = await video(R.id, "status, ai_review, ai_review_state");
  check("a declined request leaves it to a person", rRef.results[0]?.verdict === "person" && /declined to assess/.test(vRr.ai_review.reason) && vRr.ai_review_state === "done" && vRr.status === "approved", JSON.stringify(vRr.ai_review));
  // Videos a lead already decided are read too (the comparison on /admin); one its uploader withdrew is not.
  const X = await addVideo({ script: null, status: "rejected", reviewed_by: created.userId, reviewed_at: new Date().toISOString(), uploader_notified_status: "rejected", caption_state: "done", transcript: TRANSCRIPT, transcript_language: "tgl", ai_caption: "x" });
  const W = await addVideo({ script: null, status: "rejected", reviewed_at: new Date().toISOString(), uploader_notified_status: "rejected", caption_state: "done", transcript: TRANSCRIPT, removal_requested_at: new Date().toISOString(), removed_at: new Date().toISOString(), rejection_note: "Withdrawn by the uploader." });
  const rX = await aiCron([X.id, W.id]);
  check("a video a lead turned down is read; one its uploader withdrew is left out", rX.results.length === 1 && rX.results[0].id === X.id && rX.results[0].result === "done" && (await video(W.id, "ai_review_state")).ai_review_state === null, JSON.stringify(rX.results));
  // What the lead sees.
  await page.goto(`${base}/review/${A.id}`);
  const aiCard = page.locator("[data-ai-lead]");
  body = await aiCard.textContent();
  check("the review page shows the recommendation, plainly a recommendation", (await aiCard.getAttribute("data-ai-lead")) === "post" && body.includes("Would post") && body.includes("prayer gave her peace") && body.includes("A recommendation only: you decide.") && body.includes("saw one frame of the picture") && body.includes("it has not watched the video"));
  await aiCard.getByText("What it checked").click();
  check("and what it checked, criterion by criterion", (await aiCard.locator("details li").count()) === 9 && (await aiCard.locator("details").textContent()).includes("The speaker.") && (await aiCard.locator("details").textContent()).includes("under 18"));
  await page.screenshot({ path: join(shots, "review-ai-lead.png"), fullPage: true });
  await page.goto(`${base}/review/${D.id}`);
  body = await page.locator("[data-ai-lead]").textContent();
  check("a hold says what to look at and that it did not see the picture", body.includes("Wants a person to look") && body.includes("neighbour Jun") && body.includes("did not see the picture"));
  await page.goto(`${base}/review/${G.id}`);
  check("a video it could not read says why", (await page.locator('[data-ai-lead="none"]').textContent()).includes("no speech to read"));
  await page.goto(`${base}/review`);
  check("the list of videos to review carries its answer on each", (await page.locator(`a[href="/review/${A.id}"] [data-ai-badge]`).getAttribute("data-ai-badge")) === "post" && (await page.locator(`a[href="/review/${D.id}"] [data-ai-badge]`).textContent()) === "AI lead: wants a person to look" && (await page.locator(`a[href="/review/${D2.id}"] [data-ai-badge]`).getAttribute("data-ai-badge")) === "no");
  await page.goto(`${base}/admin`);
  const summary = page.locator("[data-ai-summary]");
  body = await summary.textContent();
  check("admins get the count of how often it agrees with the leads, and the list it checks against", body.includes("The AI lead (trial)") && (await summary.locator('[data-agree="yes"]').count()) === 1 && (await summary.locator('[data-agree="no"]').count()) === 1 && body.includes("it held back too") && body.includes("What it checks each video against"));
  await summary.screenshot({ path: join(shots, "admin-ai-lead.png") });

  await page.close();
} catch (e) {
  failed++;
  console.log("FAIL  script error:", e?.stack ?? e);
} finally {
  if (browser) await browser.close();
  if (created.videoIds.length) await db.from("videos").delete().in("id", created.videoIds);
  if (created.paths.length) await db.storage.from("videos").remove(created.paths);
  if (created.areaId) await db.from("areas").delete().eq("id", created.areaId);
  if (created.areaId2) await db.from("areas").delete().eq("id", created.areaId2);
  if (created.userId) await db.auth.admin.deleteUser(created.userId);
  rmSync(tmp, { recursive: true, force: true });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
