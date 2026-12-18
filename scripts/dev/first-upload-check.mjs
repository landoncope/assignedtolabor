// The FIRST upload from a browser that has no session yet: what a visitor from a QR code
// is, and the one path the other checks do not walk (they start with a session in place).
// Since 2026-12-18 the database refuses an upload with no declared birth date, so the
// order inside "Send it in" matters: a session is made, the birth date is declared with
// it, and only then do the file and the row go in. This drives the real pages in this
// Mac's Chrome for an adult and for a 16-year-old and reads what the database kept.
//   1. NEXT_PUBLIC_TURNSTILE_SITE_KEY= NEXT_PUBLIC_SITE_URL=http://localhost:3003 npx next build
//      && (same env) npx next start -p 3003
//   2. node scripts/dev/first-upload-check.mjs http://localhost:3003
// Uses the Supabase project in .env.local (the live one): throwaway people and a "Klingon"
// test team, deleted at the end. A script must not pass the captcha that starts an
// anonymous session, and Supabase refuses one without it. So the page's own call to start
// the session (POST /auth/v1/signup) is answered here with the session of a throwaway
// account flagged anonymous in the database, which is what a real visitor holds once the
// captcha is passed. Nothing is sent to the protected endpoint. Everything after that
// call is real: the birth date, the signed upload, the row, the triggers.
// "Send it in" is tapped between two runs of production's notify sweep, and the row is
// marked as handled at once, so no real person is emailed about a test video.
import { createClient } from "@supabase/supabase-js";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { ADULT, TEEN, startUpload } from "./lib/upload-start.mjs";

const base = process.argv[2] ?? "http://localhost:3003";
const tmp = mkdtempSync(join(tmpdir(), "first-upload-check-"));
const env = Object.fromEntries(readFileSync(".env.local", "utf8").split("\n").filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const RELEASE = /RELEASE_VERSION = "(\d{4}-\d{2}-\d{2})"/.exec(readFileSync("src/lib/release.ts", "utf8"))[1];
const ts = Date.now();
const PERSON_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";
const PHONE = { viewport: { width: 390, height: 844 } };
let passed = 0, failed = 0;
const check = (name, ok, detail = "") => { if (ok) passed++; else failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail && !ok ? ` · ${detail}` : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 20_000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(400); } };
const iso = (b) => `${b.y}-${b.m.padStart(2, "0")}-${b.d.padStart(2, "0")}`;
const claims = (jwt) => JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString());

const created = { users: [], emails: [], areaId: null };
async function person(label, patch = {}) {
  const email = `delivered+first-${label}-${ts}@resend.dev`;
  const { data, error } = await db.auth.admin.createUser({ email, email_confirm: true });
  if (error) throw new Error(error.message);
  created.users.push(data.user.id); created.emails.push(email);
  await until(async () => (await db.from("profiles").select("id").eq("id", data.user.id).maybeSingle()).data, 10_000);
  if (Object.keys(patch).length) await db.from("profiles").update(patch).eq("id", data.user.id);
  return { id: data.user.id, email };
}
/** The session an anonymous visitor holds: a throwaway account, flagged anonymous, its token made after the flag. */
async function anonymousSession(label) {
  const who = await person(label);
  const pub = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: link, error: linkErr } = await db.auth.admin.generateLink({ type: "magiclink", email: who.email });
  if (linkErr) throw new Error(linkErr.message);
  const { data: first, error: otpErr } = await pub.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: "magiclink" });
  if (otpErr || !first.session) throw new Error(otpErr?.message ?? "no session");
  execFileSync("psql", [env.SUPABASE_DB_URL, "-X", "-q", "-c", `update auth.users set is_anonymous = true where id = '${who.id}'; update public.profiles set is_anonymous = true where id = '${who.id}';`]);
  const { data: again, error: refErr } = await pub.auth.refreshSession({ refresh_token: first.session.refresh_token });
  if (refErr || !again.session) throw new Error(refErr?.message ?? "no refreshed session");
  return { ...who, session: again.session };
}
/** Kept away from production's sweeps: no caption call, no "new video" email, no AI lead call. */
const quiet = (id) => db.from("videos").update({ caption_state: "skipped", caption_error: "Kept from the sweeps by a test.", managers_notified_at: new Date().toISOString(), ai_review_state: "skipped" }).eq("id", id);
/** Production's notify sweep runs on every fifth minute: wait for the stretch between two runs. */
async function betweenSweeps() {
  for (;;) { const now = new Date(); const m = now.getUTCMinutes() % 5, s = now.getUTCSeconds(); if (m >= 1 && (m < 3 || (m === 3 && s < 30))) return; await sleep(2000); }
}

/** One visitor with no session, from the welcome screen to the thank-you screen. */
async function firstUpload(browser, label, born, clip, areaId) {
  const who = await anonymousSession(label);
  check(`${label}: the stand-in session reads as anonymous in its token`, claims(who.session.access_token).is_anonymous === true, JSON.stringify(claims(who.session.access_token).is_anonymous));
  const context = await browser.newContext({ userAgent: PERSON_UA, ...PHONE });
  const page = await context.newPage();
  page.on("pageerror", (err) => console.log(`      page error: ${err.message}`));
  const seq = [];
  let asked = null;
  page.on("request", (r) => {
    const u = r.url(), m = r.method();
    if (m === "OPTIONS") return;
    if (u.includes("/auth/v1/signup")) seq.push("session");
    else if (u.includes("/rest/v1/rpc/declare_birth_date")) seq.push("birthdate");
    else if (u.includes("/storage/v1/object/upload/sign") && m === "POST") seq.push("sign");
    else if (u.includes("/storage/v1/object/upload/sign") && m === "PUT") seq.push("file");
    else if (u.includes("/rest/v1/videos") && m === "POST") seq.push("row");
  });
  await page.route("**/auth/v1/signup**", async (route) => {
    const req = route.request();
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST, OPTIONS" };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    asked = req.postDataJSON();
    await route.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify(who.session) });
  });
  await page.goto(`${base}/upload`, { waitUntil: "networkidle" });
  check(`${label}: the page opens with no session`, !(await context.cookies()).some((c) => c.name.includes("auth-token")));
  const seen = await startUpload(page, { born });
  const want = born === TEEN ? ["text", "text", "age", "minor", "release"] : ["text", "text", "age", "release"];
  check(`${label}: asked the two things to understand, the birth date${born === TEEN ? ", told about a parent" : ""} and the release`, seen.join() === want.join(), seen.join());
  await page.getByRole("button", { name: /Skip the script/ }).click();
  await page.getByRole("button", { name: "Record now" }).waitFor({ timeout: 10_000 });
  await page.getByRole("radio", { name: "Klingon" }).click();
  await page.locator('label:has-text("first name") input').fill(label === "adult" ? "Ada" : "Tia");
  check(`${label}: someone under 18 is not asked about their own Instagram account`, ((await page.locator("[data-collab]").count()) === 0) === (born === TEEN));
  await page.locator('input[type="file"]').setInputFiles(clip);
  const send = page.getByRole("button", { name: "Send it in" });
  await send.waitFor({ timeout: 10_000 });
  check(`${label}: nothing has been asked of the server before "Send it in"`, seq.length === 0 && !(await context.cookies()).some((c) => c.name.includes("auth-token")), seq.join());
  await betweenSweeps();
  await send.click();
  await page.getByRole("heading", { name: "Thank you" }).waitFor({ timeout: 90_000 }).catch(() => {});
  const row = await until(async () => ((await db.from("videos").select("*").eq("user_id", who.id).order("created_at", { ascending: false }).limit(1)).data ?? [])[0], 15_000);
  if (row) await quiet(row.id);
  const shown = await page.textContent("body");
  check(`${label}: the thank-you screen shows`, (await page.getByRole("heading", { name: "Thank you" }).count()) === 1, shown.replace(/\s+/g, " ").slice(-300));
  check(`${label}: the page asked for an anonymous session once, with no address in the request`, seq.filter((s) => s === "session").length === 1 && !!asked && !asked.email && !asked.phone, JSON.stringify(asked));
  const order = seq.filter((s, i) => seq.indexOf(s) === i).join(" > ");
  check(`${label}: in order: session, birth date, the file, the row`, order === "session > birthdate > sign > file > row", seq.join(" "));
  check(`${label}: the row is in, the uploader's own, pending, for the test team`, !!row && row.user_id === who.id && row.status === "pending" && row.area_id === areaId && row.language === "Klingon", JSON.stringify(row && { s: row.status, a: row.area_id, l: row.language }));
  if (!row) { await context.close(); return; }
  const age = (await db.from("uploader_ages").select("*").eq("user_id", who.id).maybeSingle()).data;
  const consent = (await db.from("video_consents").select("*").eq("video_id", row.id).maybeSingle()).data;
  check(`${label}: the birth date is in the private records, and only its time is on the row`, age?.birth_date === iso(born) && consent?.birth_date === iso(born) && !!row.age_declared_at && !JSON.stringify(row).includes(iso(born)), JSON.stringify({ a: age?.birth_date, c: consent?.birth_date, at: row.age_declared_at }));
  check(`${label}: the release is stamped by the database`, row.release_version === RELEASE && !!row.release_accepted_at);
  const { data: files } = await db.storage.from("videos").list(who.id);
  check(`${label}: the file is in the uploader's folder`, (files ?? []).some((f) => row.storage_path === `${who.id}/${f.name}`), row.storage_path);
  if (born === TEEN) {
    check("teen: the video waits for a parent and is kept from the transcription service", row.minor === true && row.parent_consent === "needed" && consent?.status === "needed", JSON.stringify({ m: row.minor, pc: row.parent_consent, cs: consent?.status }));
    check("teen: the thank-you screen asks for a parent's email", (await page.locator("[data-done-minor] [data-parent-ask]").count()) === 1);
    const tried = await db.from("videos").update({ status: "approved" }).eq("id", row.id).select("id");
    check("teen: even the server cannot approve it before a parent signs", !!tried.error && (await db.from("videos").select("status").eq("id", row.id).single()).data.status === "pending", JSON.stringify(tried.error?.message ?? tried.data));
  } else {
    check("adult: the video is an ordinary one, with no parent step", row.minor === false && row.parent_consent === null && (await page.locator("[data-parent-ask]").count()) === 0, JSON.stringify({ m: row.minor, pc: row.parent_consent }));
    check("adult: the thank-you screen offers to keep them posted by email", shown.includes("Keep me posted") || (await page.locator('input[type="email"]').count()) === 1);
  }
  await context.close();
}

let browser;
try {
  check("app is up", (await fetch(`${base}/`)).ok);
  const lead = await person("lead", { display_name: "First Upload Lead" });
  const { data: area, error: aErr } = await db.from("areas").insert({ name: `First Upload Check ${ts}`, language: "Klingon", is_active: true, sort_order: 999, instagram_handle: "atl_first_upload_check" }).select("id").single();
  if (aErr) throw new Error(aErr.message);
  created.areaId = area.id;
  await db.from("area_managers").insert({ area_id: area.id, user_id: lead.id, notified_at: new Date().toISOString() });
  const clip = join(tmp, "clip.mp4");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=size=360x640:rate=30", "-f", "lavfi", "-i", "sine=frequency=440", "-t", "4", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", clip]);
  browser = await chromium.launch({ channel: "chrome", headless: true });
  await firstUpload(browser, "adult", ADULT, clip, area.id);
  await firstUpload(browser, "teen", TEEN, clip, area.id);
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
process.exit(failed ? 1 : 0);
