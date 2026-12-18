// End-to-end check of parental consent for minors (2026-12-18, Travis), through the real
// pages in this Mac's Chrome: the birth date in the upload flow (an adult, someone under
// 13 and the stop that stays, someone of 13 to 17), the parent step after the upload, the
// parent's own page from the emailed link (agree, say no, take a yes back), the review
// side (kept apart, locked, then released), My videos, the sending limits, the reminder
// and the withdrawal after two weeks, and a lead's "this person looks under 18".
//   1. NEXT_PUBLIC_TURNSTILE_SITE_KEY= NEXT_PUBLIC_SITE_URL=http://localhost:3003 npx next build
//      && (same env) npx next start -p 3003
//   2. node scripts/dev/consent-check.mjs http://localhost:3003 [screenshot-dir]
// Uses the Supabase project in .env.local (the live one): throwaway people and a "Klingon"
// test team, deleted at the end. Uploads go through the real flow as signed-in accounts
// (no captcha); an anonymous visitor's screens are checked up to the point a session
// would be needed. Emails are really sent, only to Resend's test inbox
// (delivered+…@resend.dev). The notify cron is only ever called with ?only=<these videos>
// or ?dry=1, and the rows a production sweep could act on are marked as already handled.
// The parent's link is worked out here the way the server does (src/lib/parent-consent.ts),
// since the email itself cannot be read.
import { createClient } from "@supabase/supabase-js";
import { execFileSync } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { ADULT, CHILD, TEEN, answerAge, passBeforeYouStart } from "./lib/upload-start.mjs";

const base = process.argv[2] ?? "http://localhost:3003";
const tmp = mkdtempSync(join(tmpdir(), "consent-check-"));
const shots = join(process.argv[3] ?? tmp, "shots");
mkdirSync(shots, { recursive: true });
const env = Object.fromEntries(readFileSync(".env.local", "utf8").split("\n").filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const RELEASE = /RELEASE_VERSION = "(\d{4}-\d{2}-\d{2})"/.exec(readFileSync("src/lib/release.ts", "utf8"))[1];
const ts = Date.now();
const PERSON_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";
const PHONE = { viewport: { width: 390, height: 844 } };
const DAY = 86400_000;
let passed = 0, failed = 0;
const check = (name, ok, detail = "") => { if (ok) passed++; else failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail && !ok ? ` · ${detail}` : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 20_000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(400); } };
const video = async (id, cols = "*") => (await db.from("videos").select(cols).eq("id", id).single()).data;
const consent = async (id) => (await db.from("video_consents").select("*").eq("video_id", id).maybeSingle()).data;
const cron = async (query) => (await fetch(`${base}/api/cron/notify?${query}`, { headers: { authorization: `Bearer ${env.CRON_SECRET}` } })).json();
const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
const body = (page) => page.textContent("body");
/** The link a parent gets, derived as the server derives it. */
const parentLink = (videoId, nonce) => `${base}/parent/${createHmac("sha256", env.SUPABASE_SERVICE_ROLE_KEY).update(`parent-consent:${videoId}:${nonce}`).digest("base64url")}`;
const sha = (s) => createHash("sha256").update(s).digest("hex");
const iso = (b) => `${b.y}-${b.m.padStart(2, "0")}-${b.d.padStart(2, "0")}`;

const created = { users: [], emails: [], areaId: null, videos: [] };
async function person(label, patch = {}) {
  const email = `delivered+consent-${label}-${ts}@resend.dev`;
  const { data, error } = await db.auth.admin.createUser({ email, email_confirm: true });
  if (error) throw new Error(error.message);
  created.users.push(data.user.id); created.emails.push(email);
  await until(async () => (await db.from("profiles").select("id").eq("id", data.user.id).maybeSingle()).data, 10_000);
  if (Object.keys(patch).length) await db.from("profiles").update(patch).eq("id", data.user.id);
  return { id: data.user.id, email };
}
async function signIn(browser, email, next, options = {}) {
  const { data: link, error } = await db.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw new Error(error.message);
  const page = await (await browser.newContext({ userAgent: PERSON_UA, ...options })).newPage();
  page.on("pageerror", (err) => console.log(`      page error: ${err.message}`));
  await page.goto(`${base}/auth/confirm?token_hash=${link.properties.hashed_token}&type=magiclink&next=${next}`);
  await page.waitForURL(new RegExp(next.replace(/\//g, "\\/")));
  return page;
}
/** Kept away from production's sweeps: no caption call, no "new video" email, no AI lead call. */
const quiet = (id) => db.from("videos").update({ caption_state: "skipped", caption_error: "Kept from the sweeps by a test.", managers_notified_at: new Date().toISOString(), ai_review_state: "skipped" }).eq("id", id);
/** From the hook step to the thank-you screen: skip the script, pick the file, send. */
async function sendFile(page, clip, name = "") {
  await page.getByRole("button", { name: /Skip the script/ }).click();
  await page.getByRole("button", { name: "Record now" }).waitFor({ timeout: 10_000 });
  if (name) await page.locator('label:has-text("first name") input').fill(name);
  const collab = await page.locator("[data-collab]").count();
  await page.locator('input[type="file"]').setInputFiles(clip);
  await page.getByRole("button", { name: "Send it in" }).click();
  await page.getByRole("heading", { name: "Thank you" }).waitFor({ timeout: 60_000 });
  return { collab };
}
const newest = (userId) => until(async () => ((await db.from("videos").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(1)).data ?? [])[0]);
/** A waiting video made directly (the flow is exercised elsewhere), with a real file so its deletion can be seen. */
async function waitingVideo(user, areaId, clip, name) {
  const path = `${user.id}/consent-${Date.now()}-${Math.round(Math.random() * 1e6)}.mp4`;
  const up = await db.storage.from("videos").upload(path, readFileSync(clip), { contentType: "video/mp4" });
  if (up.error) throw new Error(up.error.message);
  const { data, error } = await db.from("videos").insert({ user_id: user.id, area_id: areaId, language: "Klingon", storage_path: path, file_name: "c.mp4", file_size: 1000, mime_type: "video/mp4", uploader_name: name, status: "pending", minor: true, parent_consent: "needed", age_declared_at: new Date().toISOString(), caption_state: "skipped", managers_notified_at: new Date().toISOString(), ai_review_state: "skipped" }).select("id").single();
  if (error) throw new Error(error.message);
  await db.from("video_consents").insert({ video_id: data.id, declared_by: user.id, birth_date: iso(TEEN), declared_at: new Date().toISOString(), status: "needed" });
  created.videos.push(data.id);
  return data.id;
}

const TEAM = `Consent Check ${ts}`;
let browser;
try {
  check("app is up", (await fetch(`${base}/`)).ok);
  const lead = await person("lead", { display_name: "Consent Lead" });
  const adult = await person("adult", { display_name: "Ada Adult" });
  const teen = await person("teen", { display_name: "Tess Teen" });
  const kid = await person("kid");
  const PARENT = `delivered+consent-parent-${ts}@resend.dev`;
  const PARENT2 = `delivered+consent-parent2-${ts}@resend.dev`;
  created.emails.push(PARENT, PARENT2);
  const { data: area, error: aErr } = await db.from("areas").insert({ name: TEAM, language: "Klingon", is_active: true, sort_order: 999, instagram_handle: "atl_consent_check" }).select("id").single();
  if (aErr) throw new Error(aErr.message);
  created.areaId = area.id;
  await db.from("area_managers").insert({ area_id: area.id, user_id: lead.id, notified_at: new Date().toISOString() });
  await db.from("area_members").insert([{ area_id: area.id, user_id: adult.id }, { area_id: area.id, user_id: teen.id }, { area_id: area.id, user_id: kid.id }]);
  const clip = join(tmp, "clip.mp4");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=size=360x640:rate=30", "-f", "lavfi", "-i", "sine=frequency=440", "-t", "4", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", clip]);

  browser = await chromium.launch({ channel: "chrome", headless: true });

  /* ───── a visitor with no session: the screens up to the point a session is needed ───── */
  const vp = await (await browser.newContext({ userAgent: PERSON_UA, ...PHONE })).newPage();
  await vp.goto(`${base}/upload`, { waitUntil: "networkidle" });
  await vp.getByRole("button", { name: "Get started" }).click();
  check("a visitor's screens count four: two to understand, the birth date, the release", (await body(vp)).includes("1 of 4"));
  await vp.getByRole("button", { name: "I understand" }).click();
  await vp.getByRole("button", { name: "I understand" }).click();
  const age = vp.locator("[data-age]");
  await age.waitFor({ timeout: 10_000 });
  const ageText = (await age.locator("h2, p").allTextContents()).join(" ");
  check("the birth date screen asks everyone the same and says nothing of what the answer changes", ageText.includes("When were you born?") && ageText.includes("We ask everyone") && !/13|18|parent|under|adult|old enough/i.test(ageText), ageText);
  check("it cannot be passed without a date", await age.getByRole("button", { name: "Continue" }).isDisabled());
  await age.getByLabel("Month").selectOption("2"); await age.getByLabel("Day").selectOption("31"); await age.getByLabel("Year").selectOption(ADULT.y);
  await age.getByRole("button", { name: "Continue" }).click();
  check("a day that does not exist is refused in place", (await age.textContent()).includes("does not look right"));
  await answerAge(vp, TEEN);
  const note = vp.locator("[data-minor-note]");
  await note.waitFor({ timeout: 10_000 });
  check("a birth date 16 years back adds a word about a parent, before recording", (await note.textContent()).includes("a parent or guardian has to say yes") && (await body(vp)).includes("4 of 5"));
  await vp.screenshot({ path: join(shots, "upload-minor-note.png") });
  await note.getByRole("button", { name: "Got it" }).click();
  const vRelease = vp.locator("[data-release]");
  await vRelease.waitFor({ timeout: 10_000 });
  const minorRelease = await vRelease.textContent();
  check("the release for someone under 18 says a parent must agree too, and names who receives the permission", minorRelease.includes("nothing is shared until your parent or legal guardian has agreed too") && minorRelease.includes("I understand my parent or guardian must also agree") && minorRelease.includes("a project of The Holy Rebellion") && !minorRelease.includes("We ask this once"));
  await vRelease.getByRole("checkbox").check();
  await vRelease.getByRole("button", { name: "Continue" }).click();
  await vp.getByRole("button", { name: "This changed everything for me." }).click();
  await vp.waitForTimeout(300);
  check("the draft kept on the phone holds no birth date", await vp.evaluate((y) => { const d = localStorage.getItem("atl-upload-draft") ?? ""; return d.length > 10 && !d.includes(y) && !/born|birth/i.test(d); }, TEEN.y));
  await vp.getByRole("button", { name: /Skip the script/ }).click();
  await vp.getByRole("button", { name: "Record now" }).waitFor({ timeout: 10_000 });
  check("someone under 18 is not asked about their personal Instagram account", (await vp.locator("[data-collab]").count()) === 0);
  await vp.reload({ waitUntil: "networkidle" });
  check("after a reload the birth date is asked again", await vp.locator("[data-age]").isVisible());
  const through = await passBeforeYouStart(vp, { born: ADULT });
  check("an adult date this time: no word about a parent, the release in the adult wording, then back to where they were", through.join(",") === "age,release" && await vp.getByRole("button", { name: "Record now" }).isVisible() && (await vp.locator("[data-collab]").count()) === 1, through.join(","));
  // under 13, with no session: the stop, and the phone remembers
  await vp.evaluate(() => localStorage.removeItem("atl-upload-draft"));
  await vp.goto(`${base}/upload`, { waitUntil: "networkidle" });
  await vp.getByRole("button", { name: "Get started" }).click();
  await vp.getByRole("button", { name: "I understand" }).click();
  await vp.getByRole("button", { name: "I understand" }).click();
  await answerAge(vp, CHILD);
  const stop = vp.locator("[data-too-young]");
  await stop.waitFor({ timeout: 10_000 });
  check("a birth date 10 years back ends at a kind stop with no way on", (await stop.textContent()).includes("You need to be 13 or older to send a video here") && (await vp.getByRole("button").count()) === 0);
  await vp.screenshot({ path: join(shots, "upload-too-young.png") });
  await vp.goto(`${base}/upload`, { waitUntil: "networkidle" });
  await stop.waitFor({ timeout: 10_000 });
  check("coming back to the page on the same phone shows the stop again", (await vp.getByRole("button", { name: "Get started" }).count()) === 0);
  await vp.context().close();

  /* ───── an adult, signed in ───── */
  const ap = await signIn(browser, adult.email, "/upload", PHONE);
  await ap.getByRole("button", { name: "Get started" }).click();
  await ap.getByRole("button", { name: "I understand" }).click();
  await ap.getByRole("button", { name: "I understand" }).click();
  await answerAge(ap, ADULT);
  const aRelease = ap.locator("[data-release]");
  await aRelease.waitFor({ timeout: 10_000 });
  const adultRelease = await aRelease.textContent();
  check("an adult's release: everyone in the video is 13 or older, and a child of 13 to 17 only as their parent", adultRelease.includes("Everyone who appears in your video is 13 or older") && adultRelease.includes("you are their parent or legal guardian") && adultRelease.includes("We ask this once") && adultRelease.includes("a project of The Holy Rebellion"));
  await aRelease.getByRole("checkbox").check();
  await aRelease.getByRole("button", { name: "Continue" }).click();
  const sentA = await sendFile(ap, clip);
  const va = await newest(adult.id);
  await quiet(va.id);
  created.videos.push(va.id);
  check("an adult is still asked about their Instagram account, and gets the usual thank-you", sentA.collab === 1 && (await ap.locator("[data-done-minor]").count()) === 0 && (await ap.locator("[data-parent-ask]").count()) === 0);
  check("the adult's video is an ordinary one: not a minor's, nothing to ask, the declaration's time on it", va.minor === false && va.parent_consent === null && !!va.age_declared_at && va.status === "pending" && va.release_version === RELEASE, JSON.stringify({ minor: va.minor, pc: va.parent_consent, ad: va.age_declared_at }));
  const ca = await consent(va.id);
  check("its private record holds the birth date declared", ca?.birth_date === iso(ADULT) && ca.status === null);
  await ap.goto(`${base}/upload`);
  await ap.getByRole("button", { name: "Get started" }).click();
  check("the adult's next upload asks neither the birth date nor the release: two screens", (await body(ap)).includes("1 of 2"));

  /* ───── an anonymous session: asked at every upload, declared just before the file goes up ───── */
  // What most uploaders are. A script must not pass the captcha that starts such a session, so (as the
  // lead application's check does) a throwaway account signs in here and is then flagged anonymous in
  // the database, which is what the server and the database see after a real visitor passes it.
  const anon = await person("anon");
  const np = await signIn(browser, anon.email, "/upload", PHONE);
  execFileSync("psql", [env.SUPABASE_DB_URL, "-X", "-q", "-c", `update auth.users set is_anonymous = true where id = '${anon.id}'; update public.profiles set is_anonymous = true where id = '${anon.id}';`]);
  await np.goto(`${base}/upload`);
  await np.getByRole("button", { name: "Get started" }).click();
  const seenAnon = await passBeforeYouStart(np, { born: ADULT });
  check("an anonymous session is asked its birth date and shown the release", seenAnon.includes("age") && seenAnon.includes("release"), seenAnon.join(","));
  await sendFile(np, clip, "Ann");
  const vn = await newest(anon.id);
  await quiet(vn.id);
  created.videos.push(vn.id);
  check("its upload goes in, as an adult's, with the declaration's time on it", vn.minor === false && vn.parent_consent === null && !!vn.age_declared_at && vn.status === "pending", JSON.stringify({ minor: vn.minor, pc: vn.parent_consent, ad: vn.age_declared_at }));
  await np.goto(`${base}/upload`);
  await np.getByRole("button", { name: "Get started" }).click();
  const seenAnon2 = await passBeforeYouStart(np, { born: TEEN });
  check("the same phone is asked again for the next video, and a 16-year-old is told about the parent", seenAnon2.includes("age") && seenAnon2.includes("minor"), seenAnon2.join(","));
  await sendFile(np, clip, "Tia");
  const vn2 = await until(async () => { const v = ((await db.from("videos").select("*").eq("user_id", anon.id).order("created_at", { ascending: false }).limit(1)).data ?? [])[0]; return v && v.id !== vn.id ? v : null; });
  created.videos.push(vn2.id);
  check("and that video waits for a parent, with the parent step on the thank-you screen", vn2.minor === true && vn2.parent_consent === "needed" && (await np.locator("[data-parent-ask]").count()) === 1, JSON.stringify({ minor: vn2.minor, pc: vn2.parent_consent }));
  check("the adult's earlier video from that phone is unchanged", (await db.from("videos").select("minor").eq("id", vn.id).single()).data.minor === false);
  await np.context().close();

  /* ───── under 13, signed in: the stop holds on the server too ───── */
  const kp = await signIn(browser, kid.email, "/upload", PHONE);
  await kp.getByRole("button", { name: "Get started" }).click();
  await kp.getByRole("button", { name: "I understand" }).click();
  await kp.getByRole("button", { name: "I understand" }).click();
  await answerAge(kp, CHILD);
  await kp.locator("[data-too-young]").waitFor({ timeout: 10_000 });
  const block = await until(async () => (await db.from("uploader_ages").select("*").eq("user_id", kid.id).maybeSingle()).data);
  check("for an under-13 answer the server keeps no birth date, only a block until tomorrow", !!block && block.birth_date === null && new Date(block.blocked_until).getTime() - Date.now() > 23 * 3600_000, JSON.stringify(block));
  await kp.evaluate(() => localStorage.clear());
  await kp.goto(`${base}/upload`, { waitUntil: "networkidle" });
  check("clearing the phone does not get an account past it: the server remembers", await kp.locator("[data-too-young]").isVisible() && (await kp.getByRole("button", { name: "Get started" }).count()) === 0);
  check("and nothing of theirs was stored", ((await db.from("videos").select("id").eq("user_id", kid.id)).data ?? []).length === 0);
  await kp.context().close();

  /* ───── 13 to 17: record as usual, then the parent step ───── */
  const tp = await signIn(browser, teen.email, "/upload", PHONE);
  await tp.getByRole("button", { name: "Get started" }).click();
  const screensT = await passBeforeYouStart(tp, { born: TEEN });
  check("a teenager goes through: two to understand, the birth date, the word about a parent, the release", screensT.join(",") === "text,text,age,minor,release", screensT.join(","));
  const sentT = await sendFile(tp, clip, "Tess");
  const done = tp.locator("[data-done-minor]");
  await done.waitFor({ timeout: 10_000 });
  const vt = await newest(teen.id);
  await quiet(vt.id);
  created.videos.push(vt.id);
  check("their language step had no Instagram question", sentT.collab === 0);
  check("their video is stamped a minor's, waiting for a parent", vt.minor === true && vt.parent_consent === "needed" && vt.status === "pending" && vt.uploader_instagram === null, JSON.stringify({ minor: vt.minor, pc: vt.parent_consent }));
  check("and is held back from the transcription and AI services until a parent agrees", vt.caption_state === "skipped" && /Waiting for a parent/.test(vt.caption_error ?? "") && va.caption_state === null, JSON.stringify({ t: vt.caption_state, a: va.caption_state }));
  check("their profile does not remember the release: they are asked with every video", (await db.from("profiles").select("release_version").eq("id", teen.id).single()).data.release_version === null);
  const ask = tp.locator("[data-parent-ask]");
  const doneText = await done.textContent();
  check("the thank-you screen leads with the parent step and how to ask", doneText.includes("It stays private until a parent or guardian says yes") && doneText.includes("One more step: your parent's OK") && doneText.includes("How to get a quick yes") && doneText.includes("it may be in spam") && (await done.locator("[data-ask-tips]").getAttribute("open")) !== null && doneText.includes("sit with them and watch it together"));
  const words = await ask.locator("[data-ask-words]").textContent();
  const sms = await ask.locator("[data-ask-text]").getAttribute("href");
  check("with words to say, and a link that opens a text message with them", words.includes("I recorded a short video about my faith") && words.includes(TEAM) && sms.startsWith("sms:?&body=") && decodeURIComponent(sms.slice(11)) === words);
  await tp.screenshot({ path: join(shots, "upload-done-minor.png"), fullPage: true });
  check("the thank-you screen fits a phone", await noSideScroll(tp));
  await ask.getByLabel(/name/).fill("Pat Parent");
  await ask.getByLabel(/Their email/).fill(teen.email.toUpperCase());
  await ask.getByRole("button", { name: "Send it to my parent" }).click();
  await ask.locator("[data-ask-note]").waitFor({ timeout: 15_000 });
  check("the uploader's own address is refused", (await ask.locator("[data-ask-note]").textContent()).includes("That is your own email address") && (await consent(vt.id)).sends === 0);
  await ask.getByLabel(/Their email/).fill(PARENT);
  await ask.getByRole("button", { name: "Send it to my parent" }).click();
  await ask.locator("[data-sent-to]").waitFor({ timeout: 20_000 });
  const masked = await ask.locator("[data-sent-to]").textContent();
  check("a parent's address is accepted, and comes back masked", masked === `d•••@resend.dev` && !(await tp.content()).includes(PARENT), masked);
  let ct = await consent(vt.id);
  let row = await video(vt.id);
  check("the record: sent once, the address and a link's key kept privately, the video marked as asked", ct.status === "sent" && ct.sends === 1 && ct.parent_email === PARENT && ct.parent_name === "Pat Parent" && !!ct.token_nonce && ct.token_hash === sha(parentLink(vt.id, ct.token_nonce).split("/parent/")[1]) && row.parent_consent === "sent" && !!row.parent_asked_at);
  const logged = (await db.from("notifications").select("kind, recipient").eq("video_id", vt.id)).data ?? [];
  check("the email went out through Resend, logged with a masked address", logged.length === 1 && logged[0].kind === "parent_request" && logged[0].recipient === "d•••@resend.dev", JSON.stringify(logged));
  await ask.getByRole("button", { name: "Send it again" }).click();
  await until(async () => (await ask.locator("[data-ask-note]").textContent().catch(() => "")).includes("less than a minute"), 10_000);
  check("sending again inside a minute is refused", (await ask.locator("[data-ask-note]").textContent()).includes("less than a minute ago") && (await consent(vt.id)).sends === 1);

  /* ───── My videos, and the review side while it waits ───── */
  await tp.goto(`${base}/my/videos`);
  const mine = tp.locator(`[data-video="${vt.id}"]`);
  check("My videos says it is waiting for the parent, with the step still at hand and the address masked", (await mine.locator("[data-status]").textContent()) === "Waiting for your parent's OK" && (await mine.locator("[data-parent-ask]").count()) === 1 && (await mine.locator("[data-sent-to]").textContent()) === "d•••@resend.dev" && !(await tp.content()).includes(PARENT) && (await mine.locator("[data-ask-tips]").getAttribute("open")) === null);
  await tp.screenshot({ path: join(shots, "my-videos-waiting.png"), fullPage: true });
  check("My videos fits a phone", await noSideScroll(tp));
  const lp = await signIn(browser, lead.email, "/review");
  check("on Review the video is kept apart, under the list, marked as asked", (await lp.locator(`[data-review-list] [data-review-row="${vt.id}"]`).count()) === 0 && (await lp.locator(`[data-waiting-parent] [data-review-row="${vt.id}"]`).count()) === 1 && (await lp.locator(`[data-waiting-parent] [data-review-row="${vt.id}"]`).textContent()).includes("parent asked") && (await lp.locator(`[data-review-list] [data-review-row="${va.id}"]`).count()) === 1);
  await lp.goto(`${base}/review/${vt.id}`);
  const wait = lp.locator("[data-parent-wait]");
  check("its review page says why, and offers no way to approve or post", (await wait.textContent()).includes("cannot be approved or posted until a parent or guardian agrees") && (await lp.getByRole("button", { name: /Approve/ }).count()) === 0 && (await lp.getByRole("button", { name: /I posted it myself/ }).count()) === 0 && (await lp.locator("[data-consent]").textContent()).includes("Waiting for a parent"));
  check("the page shows a lead neither the birth date nor the parent's address", !(await lp.content()).includes(iso(TEEN)) && !(await lp.content()).includes(PARENT));
  await lp.screenshot({ path: join(shots, "review-waiting.png"), fullPage: true });
  const forced = await db.from("videos").update({ status: "approved" }).eq("id", vt.id);
  check("the database refuses to approve it even for the server", /waiting for a parent/.test(forced.error?.message ?? ""), forced.error?.message);
  await db.from("videos").update({ managers_notified_at: null }).eq("id", vt.id);
  let plan = (await cron("dry=1")).plan ?? [];
  check("the leads' new-video email does not count it yet", !plan.some((p) => p.kind === "new_videos" && p.to === lead.email), JSON.stringify(plan.filter((p) => p.to === lead.email)));

  /* ───── the parent's page: watch, read, agree ───── */
  const pp = await (await browser.newContext({ userAgent: PERSON_UA, ...PHONE })).newPage();
  pp.on("pageerror", (err) => console.log(`      page error: ${err.message}`));
  await pp.goto(parentLink(vt.id, ct.token_nonce), { waitUntil: "networkidle" });
  const open = pp.locator('[data-parent-state="open"]');
  await open.waitFor({ timeout: 10_000 });
  const parentText = await open.textContent();
  check("the parent's page says who sent the video, for which channel, and that nothing is shared unless they agree", parentText.includes("Tess would like to share a video") && parentText.includes(TEAM) && parentText.includes("@atl_consent_check") && parentText.includes("nothing is shared unless you agree"));
  const release = await pp.locator("[data-parent-release]").textContent();
  check("it shows the parent release: likeness, public accounts, taking it down, and who receives the permission", release.includes("your child's words, voice, image and likeness") && release.includes("Those accounts are public") && release.includes("ask for a post to be taken down at any time") && release.includes("a project of The Holy Rebellion") && release.includes(RELEASE));
  const src = await until(async () => await pp.locator("video").getAttribute("src"), 15_000);
  check("the parent can play the video with no account", !!src && src.includes("/storage/v1/object/sign/videos/"));
  const decide = pp.locator("[data-parent-decision]");
  check("agreeing needs their name and the tick", (await decide.getByRole("button", { name: "I agree" }).isDisabled()) && (await decide.textContent()).includes("I am the parent or legal guardian of Tess, and I agree."));
  await pp.screenshot({ path: join(shots, "parent-page.png"), fullPage: true });
  check("the parent's page fits a phone", await noSideScroll(pp));
  check("the page asks to be kept out of search engines and sends no referrer", (await pp.locator('meta[name="robots"]').getAttribute("content"))?.includes("noindex") && (await pp.locator('meta[name="referrer"]').getAttribute("content")) === "no-referrer");
  await decide.getByLabel("Your full name").fill("Pat Parent");
  await decide.getByRole("checkbox").check();
  await decide.getByRole("button", { name: "I agree" }).click();
  await pp.locator('[data-parent-state="signed"]').waitFor({ timeout: 15_000 });
  check("after agreeing the page thanks them by name", (await pp.locator('[data-parent-state="signed"]').textContent()).includes("Thank you, Pat Parent"));
  ct = await consent(vt.id); row = await video(vt.id);
  check("the record: who signed, when, which wording, from which browser", ct.status === "signed" && ct.signed_name === "Pat Parent" && ct.release_version === RELEASE && (ct.signed_agent ?? "").includes("Chrome") && row.parent_consent === "signed" && row.parent_signed_name === "Pat Parent" && Date.now() - new Date(row.parent_signed_at).getTime() < 120_000 && row.status === "pending");
  plan = (await cron("dry=1")).plan ?? [];
  check("now the leads' new-video email counts it", plan.some((p) => p.kind === "new_videos" && p.to === lead.email), JSON.stringify(plan.filter((p) => p.to === lead.email)));
  await db.from("videos").update({ managers_notified_at: new Date().toISOString() }).eq("id", vt.id);
  let run = await cron(`only=${vt.id}`);
  check("the uploader is emailed that their parent agreed, once", run.plan?.length === 1 && run.plan[0].kind === "parent_signed" && run.plan[0].to === teen.email && run.failures.length === 0 && (await video(vt.id)).parent_notified_state === "signed" && ((await cron(`only=${vt.id}`)).plan ?? []).length === 0, JSON.stringify(run));
  await lp.goto(`${base}/review`);
  check("on Review it has joined the list, marked as agreed", (await lp.locator(`[data-review-list] [data-review-row="${vt.id}"]`).count()) === 1 && (await lp.locator(`[data-review-row="${vt.id}"]`).textContent()).includes("parent agreed") && (await lp.locator("[data-waiting-parent]").count()) === 0);
  await lp.goto(`${base}/review/${vt.id}`);
  check("its review page names the parent and offers Approve again", (await lp.locator("[data-consent]").textContent()).includes("Parent’s permission: Pat Parent") && (await lp.getByRole("button", { name: "Approve" }).count()) === 1 && (await lp.locator("[data-parent-wait]").count()) === 0, await lp.locator("[data-consent]").textContent());
  await tp.goto(`${base}/my/videos`);
  check("My videos says the parent agreed", (await mine.locator("[data-status]").textContent()) === "Your parent agreed · awaiting review" && (await mine.locator("[data-parent-signed]").count()) === 1 && (await mine.locator("[data-parent-ask]").count()) === 0);

  /* ───── the parent takes it back before the post ───── */
  await pp.locator("[data-parent-revoke]").getByRole("button", { name: /Take your permission back/ }).click();
  await pp.locator("[data-parent-revoke]").getByRole("button", { name: "Yes, take it back" }).click();
  await pp.locator('[data-parent-state="declined"]').waitFor({ timeout: 15_000 });
  row = await until(async () => { const r = await video(vt.id); return r.file_purged_at ? r : null; });
  ct = await consent(vt.id);
  check("a parent who agreed can take it back: the video is withdrawn, its file deleted, the address forgotten", row?.status === "rejected" && row.parent_consent === "declined" && row.storage_path === null && !!row.removal_requested_at && ct.status === "declined" && ct.parent_email === null && !!ct.revoked_at && ((await db.storage.from("videos").list(teen.id)).data ?? []).length === 0);
  await lp.goto(`${base}/review/${vt.id}`);
  check("the lead sees why, and cannot move it back to review", (await lp.locator("[data-parent-closed]").textContent()).includes("did not give permission") && (await lp.getByRole("button", { name: "Move back to review" }).count()) === 0);
  run = await cron(`only=${vt.id}`);
  check("the uploader is emailed that it was withdrawn", run.plan?.length === 1 && run.plan[0].kind === "parent_declined" && run.plan[0].to === teen.email && run.failures.length === 0, JSON.stringify(run));
  await tp.goto(`${base}/my/videos`);
  check("My videos says a parent did not agree", (await mine.locator("[data-status]").textContent()) === "Withdrawn: a parent or guardian did not agree" && (await mine.locator("[data-remove]").count()) === 0);

  /* ───── a second video: asked with every video; the parent says no ───── */
  await tp.goto(`${base}/upload`);
  await tp.getByRole("button", { name: "Get started" }).click();
  const screensT2 = await passBeforeYouStart(tp, { born: ADULT });
  check("the teenager's next upload does not ask the birth date again (an account's stands), but still the release", screensT2.join(",") === "text,text,minor,release", screensT2.join(","));
  await sendFile(tp, clip);
  await tp.locator("[data-done-minor]").waitFor({ timeout: 10_000 });
  const vt2 = await newest(teen.id);
  await quiet(vt2.id);
  created.videos.push(vt2.id);
  check("and is a minor's again, whatever date the browser might send", vt2.id !== vt.id && vt2.minor === true && vt2.parent_consent === "needed");
  const ask2 = tp.locator("[data-parent-ask]");
  await ask2.getByLabel(/Their email/).fill(PARENT);
  await ask2.getByRole("button", { name: "Send it to my parent" }).click();
  await ask2.locator("[data-sent-to]").waitFor({ timeout: 20_000 });
  let c2 = await consent(vt2.id);
  const firstLink = parentLink(vt2.id, c2.token_nonce);
  // a different address: a new link, and the old one stops working
  await db.from("video_consents").update({ sent_at: new Date(Date.now() - 120_000).toISOString() }).eq("video_id", vt2.id);
  await ask2.getByRole("button", { name: "Use a different address" }).click();
  await ask2.getByLabel(/Their email/).fill(PARENT2);
  await ask2.getByRole("button", { name: "Send it to my parent" }).click();
  await until(async () => (await consent(vt2.id)).sends === 2, 20_000);
  c2 = await consent(vt2.id);
  const secondLink = parentLink(vt2.id, c2.token_nonce);
  await pp.goto(firstLink, { waitUntil: "networkidle" });
  check("a different address gets a new link, and the first address's link stops working", c2.parent_email === PARENT2 && secondLink !== firstLink && (await pp.locator('[data-parent-state="none"]').count()) === 1);
  await db.from("video_consents").update({ sent_at: new Date(Date.now() - 120_000).toISOString() }).eq("video_id", vt2.id);
  await ask2.getByRole("button", { name: "Send it again" }).click();
  await until(async () => (await consent(vt2.id)).sends === 3, 20_000);
  await until(async () => (await ask2.textContent()).includes("as many times as we can"), 10_000);
  check("after three emails for one video there is no fourth", (await consent(vt2.id)).sends === 3 && (await ask2.getByRole("button", { name: "Send it again" }).count()) === 0 && (await ask2.textContent()).includes("as many times as we can"));
  await pp.goto(secondLink, { waitUntil: "networkidle" });
  const decide2 = pp.locator("[data-parent-decision]");
  await decide2.getByRole("button", { name: "I don’t agree" }).click();
  check("saying no asks first", (await decide2.textContent()).includes("its file is deleted now"));
  await decide2.getByRole("button", { name: "Yes, I don’t agree" }).click();
  await pp.locator('[data-parent-state="declined"]').waitFor({ timeout: 15_000 });
  row = await until(async () => { const r = await video(vt2.id); return r.file_purged_at ? r : null; });
  c2 = await consent(vt2.id);
  check("a parent's no withdraws the video at once: not selected, its file deleted, the address not kept", row?.status === "rejected" && row.parent_consent === "declined" && row.storage_path === null && c2.status === "declined" && c2.parent_email === null);

  /* ───── nobody answers: one reminder after three days, withdrawn after fourteen ───── */
  const v3 = await waitingVideo(teen, area.id, clip, "Tess");
  await tp.goto(`${base}/my/videos`);
  const row3 = tp.locator(`[data-video="${v3}"]`);
  check("a video with no parent asked yet says so on My videos", (await row3.locator("[data-status]").textContent()) === "Needs your parent's OK");
  await row3.getByLabel(/Their email/).fill(PARENT);
  await row3.getByRole("button", { name: "Send it to my parent" }).click();
  await row3.locator("[data-sent-to]").waitFor({ timeout: 20_000 });
  check("the parent step works from My videos too", (await consent(v3)).sends === 1 && (await video(v3)).parent_consent === "sent");
  check("a parent asked today gets no reminder yet", ((await cron(`only=${v3}&dry=1`)).plan ?? []).length === 0);
  await db.from("video_consents").update({ first_sent_at: new Date(Date.now() - 4 * DAY).toISOString() }).eq("video_id", v3);
  run = await cron(`only=${v3}`);
  check("three days on, the parent gets one reminder, logged with a masked address", run.plan?.length === 1 && run.plan[0].kind === "parent_reminder" && run.plan[0].to === "d•••@resend.dev" && run.failures.length === 0 && !!(await consent(v3)).reminded_at, JSON.stringify(run));
  check("and never a second", ((await cron(`only=${v3}`)).plan ?? []).length === 0);
  await db.from("video_consents").update({ first_sent_at: new Date(Date.now() - 15 * DAY).toISOString() }).eq("video_id", v3);
  await db.from("videos").update({ created_at: new Date(Date.now() - 16 * DAY).toISOString() }).eq("id", v3);
  const dry = await cron(`only=${v3}&dry=1`);
  check("fourteen days on, a dry run plans the withdrawal and changes nothing", dry.plan?.some((p) => p.kind === "parent_expire") && (await video(v3)).status === "pending", JSON.stringify(dry.plan));
  run = await cron(`only=${v3}`);
  row = await until(async () => { const r = await video(v3); return r.file_purged_at ? r : null; });
  const c3 = await consent(v3);
  check("the real run withdraws it, deletes the file, forgets the address and tells the uploader", row?.status === "rejected" && row.parent_consent === "expired" && row.storage_path === null && c3.status === "expired" && c3.parent_email === null && c3.token_hash === null && run.plan.some((p) => p.kind === "parent_expired" && p.to === teen.email) && run.failures.length === 0, JSON.stringify(run.plan));
  const v4 = await waitingVideo(teen, area.id, clip, "Tess");
  await db.from("videos").update({ created_at: new Date(Date.now() - 15 * DAY).toISOString() }).eq("id", v4);
  run = await cron(`only=${v4}`);
  check("a video whose uploader never gave a parent's email goes the same way after fourteen days", (await video(v4)).parent_consent === "expired" && (await video(v4)).status === "rejected", JSON.stringify(run.plan));
  await tp.goto(`${base}/my/videos`);
  check("My videos says nobody answered", (await row3.locator("[data-status]").textContent()) === "Withdrawn: no parent's OK within 14 days");

  /* ───── a lead does not select a waiting video: nothing of the parent is kept; and the daily limit ───── */
  const v5 = await waitingVideo(teen, area.id, clip, "Tess");
  await tp.goto(`${base}/my/videos`);
  const row5 = tp.locator(`[data-video="${v5}"]`);
  await row5.getByLabel(/Their email/).fill(PARENT);
  await row5.getByRole("button", { name: "Send it to my parent" }).click();
  await row5.locator("[data-sent-to]").waitFor({ timeout: 20_000 });
  const c5 = await consent(v5);
  await lp.goto(`${base}/review/${v5}`);
  await lp.locator("[data-parent-wait] summary").click();
  await lp.locator("[data-parent-wait]").getByRole("button", { name: "Mark as not selected" }).click();
  await until(async () => (await video(v5)).status === "rejected");
  await db.from("videos").update({ uploader_notified_status: "rejected" }).eq("id", v5); // no "not selected" email from a production sweep
  await pp.goto(parentLink(v5, c5.token_nonce), { waitUntil: "networkidle" });
  check("a lead can still decline a waiting video, and the parent's link then says the request has ended", (await pp.locator('[data-parent-state="closed"]').count()) === 1);
  await cron(`only=${v5}`);
  const c5b = await consent(v5);
  await pp.goto(parentLink(v5, c5.token_nonce), { waitUntil: "networkidle" });
  check("the next sweep forgets the parent's address and kills the link", c5.parent_email === PARENT && c5b.parent_email === null && c5b.token_hash === null && c5b.sends === 0 && (await pp.locator('[data-parent-state="none"]').count()) === 1, JSON.stringify(c5b));
  const v6 = await waitingVideo(teen, area.id, clip, "Tess");
  await tp.goto(`${base}/my/videos`);
  const row6 = tp.locator(`[data-video="${v6}"]`);
  await row6.getByLabel(/Their email/).fill(PARENT);
  await row6.getByRole("button", { name: "Send it to my parent" }).click();
  await row6.locator("[data-ask-note]").waitFor({ timeout: 15_000 });
  check("one person can cause six emails to parents in a day, and no seventh", (await row6.locator("[data-ask-note]").textContent()).includes("as many emails as we send to parents for one person in a day") && (await consent(v6)).sends === 0);

  /* ───── a lead's door: "this person looks under 18" ───── */
  await lp.goto(`${base}/review/${va.id}`);
  check("an adult's video says so on its review page", (await lp.locator("[data-consent]").textContent()).includes("18 or older"));
  await lp.locator("[data-flag]").click();
  check("holding it for a parent asks first", (await lp.locator("[data-flag-confirm]").textContent()).includes("cannot be posted until a parent agrees"));
  await lp.locator("[data-flag-confirm]").getByRole("button", { name: "Yes, hold it" }).click();
  await lp.locator("[data-parent-wait]").waitFor({ timeout: 15_000 });
  row = await video(va.id);
  check("a lead can hold an adult's video for a parent: it is locked like a minor's", row.minor === true && row.parent_consent === "needed" && (await lp.getByRole("button", { name: /Approve/ }).count()) === 0 && (await lp.locator("[data-consent]").textContent()).includes("A team lead thinks this person may be under 18"));
  run = await cron(`only=${va.id}`);
  check("the person is emailed to add a parent's address", run.plan?.length === 1 && run.plan[0].kind === "parent_flagged" && run.plan[0].to === adult.email && run.failures.length === 0, JSON.stringify(run));
  await ap.goto(`${base}/my/videos`);
  check("and their My videos shows the parent step, saying the lead raised it", (await ap.locator(`[data-video="${va.id}"] [data-parent-ask]`).textContent()).includes("The team's lead thinks you may be under 18"));
  await lp.locator("[data-unflag]").click();
  await until(async () => (await lp.locator("[data-parent-wait]").count()) === 0, 15_000);
  row = await video(va.id);
  check("the lead can undo it, and Approve is back", row.minor === false && row.parent_consent === null && (await lp.getByRole("button", { name: "Approve" }).count()) === 1 && (await consent(va.id)).birth_date === iso(ADULT));

  /* ───── the limits hold against requests made at the same moment; nothing is made from a waiting video ───── */
  // The server's first step for a parent email (consent_prepare), called as the server calls it,
  // many times at once: what a script could do to the page's button. No email is sent here.
  const burster = await person("burst", { display_name: "Bea Burst" });
  const vb = await waitingVideo(burster, area.id, clip, "Bea");
  const burst = await Promise.all(Array.from({ length: 12 }, (_, i) => db.rpc("consent_prepare", { vid: vb, uploader: burster.id, p_name: "A Parent", p_email: `delivered+consent-burst${i}-${ts}@resend.dev`, p_nonce: `nonce-${i}`, p_token_hash: sha(`burst-${ts}-${i}`) })));
  const codes = burst.map((b) => b.data?.code ?? b.error?.message);
  check("twelve requests for one video at the same moment: one may send, eleven are told to wait", codes.filter((c) => c === "ok").length === 1 && codes.filter((c) => c === "too_soon").length === 11, codes.join());
  await db.rpc("consent_release", { vid: vb });
  const many = [vb];
  for (let i = 0; i < 7; i++) many.push(await waitingVideo(burster, area.id, clip, "Bea"));
  const spread = await Promise.all(many.map((vid, i) => db.rpc("consent_prepare", { vid, uploader: burster.id, p_name: "A Parent", p_email: `delivered+consent-spread${i}-${ts}@resend.dev`, p_nonce: `nonce-s${i}`, p_token_hash: sha(`spread-${ts}-${i}`) })));
  const codes2 = spread.map((b) => b.data?.code ?? b.error?.message);
  check("eight at once across eight videos of one person: six may send, two are over the day's limit", codes2.filter((c) => c === "ok").length === 6 && codes2.filter((c) => c === "day_limit").length === 2, codes2.join());
  for (const vid of many) await db.rpc("consent_release", { vid });
  const tried = await (await fetch(`${base}/api/videos/${vb}/render`, { method: "POST", headers: { authorization: `Bearer ${env.CRON_SECRET}` } })).json();
  const vbRow = await video(vb, "transcript, transcript_words, render_state, render_path");
  check("a waiting video is not rendered or sent for transcription, whoever asks", tried.render?.ok === false && /waiting for a parent/.test(tried.render?.error ?? "") && vbRow.transcript === null && vbRow.transcript_words === null && vbRow.render_path === null, JSON.stringify(tried));

  /* ───── the wording, public ───── */
  const wp = await (await browser.newContext({ userAgent: PERSON_UA })).newPage();
  await wp.goto(`${base}/parent/release`, { waitUntil: "networkidle" });
  check("the parent release can be read on its own page, with no link's key", (await wp.locator("[data-parent-release]").textContent()).includes("your child's words, voice, image and likeness") && (await body(wp)).includes("Nobody under 13 can take part"));
  await wp.screenshot({ path: join(shots, "parent-release.png"), fullPage: true });
  await wp.goto(`${base}/terms`, { waitUntil: "networkidle" });
  const terms = await body(wp);
  check("the terms say the age rules, name who we are, and carry both releases", terms.includes("Nobody under 13 may take part") && terms.includes("a project of The Holy Rebellion") && (await wp.locator("#parent-release").count()) === 1 && (await wp.locator("#age").count()) === 1 && terms.includes("December 18, 2026"));
  await wp.goto(`${base}/privacy`, { waitUntil: "networkidle" });
  const privacy = await body(wp);
  check("the privacy page says what is kept of a birth date and a parent's address", privacy.includes("Your date of birth") && privacy.includes("The volunteers on a team never see it") && privacy.includes("the address is deleted"));
  await wp.goto(`${base}/parent/not-a-real-link-0000000000000000000000`, { waitUntil: "networkidle" });
  check("a link nobody issued says so and shows nothing", (await wp.locator('[data-parent-state="none"]').count()) === 1 && (await fetch(`${base}/api/parent/not-a-real-link-0000000000000000000000/playback-url`)).status === 404);
} catch (e) {
  failed++;
  console.log(`FAIL  the check stopped: ${e instanceof Error ? e.stack : e}`);
} finally {
  await browser?.close();
  const theirs = created.users.length ? ((await db.from("videos").select("id").in("user_id", created.users)).data ?? []).map((v) => v.id) : [];
  if (theirs.length) await db.from("notifications").delete().in("video_id", theirs);
  if (created.users.length) await db.from("videos").delete().in("user_id", created.users);
  for (const id of created.users) { const { data: files } = await db.storage.from("videos").list(id); if (files?.length) await db.storage.from("videos").remove(files.map((f) => `${id}/${f.name}`)); }
  if (created.emails.length) await db.from("notifications").delete().in("recipient", created.emails);
  if (created.areaId) await db.from("areas").delete().eq("id", created.areaId);
  for (const id of created.users) await db.auth.admin.deleteUser(id);
  const left = created.users.length ? ((await db.from("uploader_ages").select("user_id").in("user_id", created.users)).data ?? []).length : 0;
  console.log(left ? `WARNING  ${left} test rows remain in uploader_ages` : "cleaned up: the test people, their videos, files, records and team are gone");
}
console.log(`\n${passed} passed, ${failed} failed`);
console.log(`screenshots: ${shots}`);
process.exit(failed ? 1 : 0);
