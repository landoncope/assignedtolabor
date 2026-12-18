// End-to-end check of Travis's requests of 2026-12-09, through the real pages in this
// Mac's Chrome: the release and "collaborate with my account" in the upload flow, the
// Dashboard and My videos tabs, "remove my video" (withdraw, and a request the lead
// completes), the bulletin board with mentions, and channel figures read from a shared sheet.
// (The AI lead is checked by captions-check.mjs, which has the mock Claude.)
//   1. IMPACT_SHEET_TEST_HOST=127.0.0.1:3995 NEXT_PUBLIC_TURNSTILE_SITE_KEY= \
//      NEXT_PUBLIC_SITE_URL=http://localhost:3001 npx next build && (same env) npx next start -p 3001
//   2. node scripts/dev/december-check.mjs http://localhost:3001 [screenshot-dir]
// Uses the Supabase project in .env.local (the live one): a throwaway admin, lead, two
// members and a "Klingon" test team; everything is deleted at the end. People who get
// email have Resend's test inbox as their address, since the board's mention email is
// really sent; the rows a production sweep could act on are marked as already handled.
// The sheet is a small CSV server this script runs on port 3995 (SHEET_PORT in the
// environment moves it; build with the same IMPACT_SHEET_TEST_HOST), kept under its own
// settings key, so the real sheet link in the live database is never touched.
// Since 2026-12-18 the flow asks a birth date before the release: an adult's here; the
// rules for minors have their own check (consent-check.mjs).
import { createClient } from "@supabase/supabase-js";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { answerAge } from "./lib/upload-start.mjs";

const base = process.argv[2] ?? "http://localhost:3001";
const tmp = mkdtempSync(join(tmpdir(), "december-check-"));
const shots = join(process.argv[3] ?? tmp, "shots");
mkdirSync(shots, { recursive: true });
const env = Object.fromEntries(readFileSync(".env.local", "utf8").split("\n").filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const RELEASE = /RELEASE_VERSION = "(\d{4}-\d{2}-\d{2})"/.exec(readFileSync("src/lib/release.ts", "utf8"))[1];
const ts = Date.now();
const PERSON_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";
const PHONE = { viewport: { width: 390, height: 844 } };
const SHEET_PORT = Number(process.env.SHEET_PORT ?? 3995);
let passed = 0, failed = 0;
const check = (name, ok, detail = "") => { if (ok) passed++; else failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` · ${detail}` : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 20_000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(500); } };
const video = async (id, cols = "*") => (await db.from("videos").select(cols).eq("id", id).single()).data;
const notifyPlan = async () => (await (await fetch(`${base}/api/cron/notify?dry=1`, { headers: { authorization: `Bearer ${env.CRON_SECRET}` } })).json()).plan ?? [];
const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);

const created = { users: [], emails: [], areaId: null };
async function person(label, patch = {}, inbox = false) {
  const email = inbox ? `delivered+dec-${label}-${ts}@resend.dev` : `december-${label}-${ts}@example.com`;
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

// The shared sheet: a CSV this script serves, changed between reads.
const TEAM = `December Check ${ts}`;
let csv = "";
const sheet = createServer((req, res) => {
  if (req.url?.startsWith("/totals.csv")) { res.writeHead(200, { "content-type": "text/csv; charset=utf-8" }); res.end(csv); }
  else if (req.url?.startsWith("/private.csv")) { res.writeHead(200, { "content-type": "text/html" }); res.end("<html>Sign in</html>"); }
  else { res.writeHead(404); res.end(); }
});
await new Promise((r) => sheet.listen(SHEET_PORT, "127.0.0.1", r));
const SHEET_URL = `http://127.0.0.1:${SHEET_PORT}/totals.csv`;
const realSheetBefore = JSON.stringify((await db.from("site_settings").select("value").eq("key", "impact_sheet").maybeSingle()).data);

let browser;
try {
  check("app is up", (await fetch(`${base}/`)).ok);
  const admin = await person("admin", { role: "admin", display_name: "December Admin" });
  const lead = await person("lead", { display_name: "Dec Lead" }, true);
  const member = await person("member", { display_name: "Dec Member" }, true);
  const quiet = await person("quiet"); // on the team, no name given
  const { data: area, error: aErr } = await db.from("areas").insert({ name: TEAM, language: "Klingon", is_active: true, sort_order: 999, instagram_handle: "atl_december_check", instagram_user_id: "mock-ig-user", instagram_collaborators: ["team.usual"] }).select("id").single();
  if (aErr) throw new Error(aErr.message);
  created.areaId = area.id;
  await db.from("area_managers").insert({ area_id: area.id, user_id: lead.id, notified_at: new Date().toISOString() });
  await db.from("area_members").insert([{ area_id: area.id, user_id: member.id }, { area_id: area.id, user_id: quiet.id }]);
  const clip = join(tmp, "clip.mp4");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=size=360x640:rate=30", "-f", "lavfi", "-i", "sine=frequency=440", "-t", "4", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", clip]);

  browser = await chromium.launch({ channel: "chrome", headless: true });

  /* ───── the upload flow: the release, once, and "collaborate with my account" ───── */
  const mp = await signIn(browser, member.email, "/upload", PHONE);
  await mp.getByRole("button", { name: "Get started" }).click();
  check("the consent screens count four: two to understand, the birth date, the release", (await mp.textContent("body")).includes("1 of 4"));
  await mp.getByRole("button", { name: "I understand" }).click();
  await mp.getByRole("button", { name: "I understand" }).click();
  await answerAge(mp);
  const release = mp.locator("[data-release]");
  await release.waitFor({ timeout: 10_000 });
  const releaseText = await release.textContent();
  check("the last is the release: words, voice, image and likeness, and the way to take a post down", /your words, your voice, your image and your likeness/.test(releaseText) && /taken down at any time from My videos/.test(releaseText) && releaseText.includes("We ask this once"));
  check("it cannot be passed without the tick", await release.getByRole("button", { name: "Continue" }).isDisabled());
  await mp.screenshot({ path: join(shots, "upload-release.png") });
  await release.getByRole("checkbox").check();
  await release.getByRole("button", { name: "Continue" }).click();
  await mp.getByRole("button", { name: /Skip the script/ }).click();
  const collab = mp.locator("[data-collab]");
  await collab.waitFor({ timeout: 10_000 });
  check("the language step asks about collaborating, unticked for someone new", (await collab.textContent()).includes("Would you like us to collaborate with your personal account when we post this?") && !(await collab.getByRole("checkbox").isChecked()));
  await collab.getByRole("checkbox").check();
  const handleBox = mp.getByPlaceholder("@yourname");
  check("ticking it asks for the handle, and holds the buttons until there is one", (await handleBox.isVisible()) && (await mp.getByRole("button", { name: "Upload a video I already have" }).isDisabled()));
  await handleBox.fill("Not A Handle!");
  check("something that is not a username is refused in place", (await mp.textContent("body")).includes("doesn't look like an Instagram username") && (await mp.getByRole("button", { name: "Record now" }).isDisabled()));
  await handleBox.fill(" @Dec.Member_1 ");
  check("a handle typed with an @ and capitals is accepted", await mp.getByRole("button", { name: "Record now" }).isEnabled());
  await mp.screenshot({ path: join(shots, "upload-collaborate.png"), fullPage: true });
  await mp.locator('input[type="file"]').setInputFiles(clip);
  await mp.getByRole("button", { name: "Send it in" }).click();
  await mp.getByText("Thank you").waitFor({ timeout: 60_000 });
  check("the thank-you screen says Instagram will invite the account", (await mp.textContent("body")).includes("@dec.member_1"));
  const first = await until(async () => ((await db.from("videos").select("id, status, release_version, release_accepted_at, uploader_instagram, storage_path").eq("user_id", member.id)).data ?? [])[0]);
  // Kept away from production's sweeps: no caption call, no "new video" email, no AI lead call.
  await db.from("videos").update({ caption_state: "skipped", managers_notified_at: new Date().toISOString(), ai_review_state: "skipped" }).eq("id", first.id);
  check("the upload carries the release, stamped by the server, and the handle", first?.release_version === RELEASE && Date.now() - new Date(first.release_accepted_at).getTime() < 120_000 && first.uploader_instagram === "dec.member_1" && first.status === "pending", JSON.stringify(first));
  const prof = await until(async () => { const p = (await db.from("profiles").select("release_version, release_accepted_at, instagram_handle").eq("id", member.id).single()).data; return p?.release_version ? p : null; });
  check("and the person's profile remembers both", prof?.release_version === RELEASE && prof.instagram_handle === "dec.member_1" && !!prof.release_accepted_at, JSON.stringify(prof));
  await mp.goto(`${base}/upload`);
  await mp.getByRole("button", { name: "Get started" }).click();
  check("the next upload asks neither the birth date nor the release again: two screens", (await mp.textContent("body")).includes("1 of 2"));
  await mp.getByRole("button", { name: "I understand" }).click();
  await mp.getByRole("button", { name: "I understand" }).click();
  await mp.getByRole("button", { name: /Skip the script/ }).click();
  await collab.waitFor({ timeout: 10_000 });
  check("and the collaborator box starts ticked with the handle", (await collab.getByRole("checkbox").isChecked()) && (await handleBox.inputValue()) === "@dec.member_1" && (await mp.locator("[data-release]").count()) === 0);

  /* ───── the tabs: Dashboard, and My videos on its own ───── */
  await mp.goto(`${base}/my`);
  const tabs = await mp.locator('nav[aria-label="Main"] a').allTextContents();
  check("the top bar has a Dashboard tab and a My videos tab", tabs[0] === "Dashboard" && tabs[1] === "My videos" && tabs.includes("Teams"), tabs.join(" | "));
  check("the dashboard no longer lists the videos; it links to them", (await mp.locator("h1").textContent()) === "Dashboard" && (await mp.locator("[data-video]").count()) === 0 && /My videos \(1\)/.test(await mp.locator("main").innerText()));
  check("the top bar fits a phone", await noSideScroll(mp));
  await mp.locator("[data-my-videos]").click();
  await mp.waitForURL(/\/my\/videos/);
  const row = (page, id) => page.locator(`[data-video="${id}"]`);
  check("My videos lists it, awaiting review, with a way to withdraw it", (await mp.locator("h1").textContent()) === "My videos" && (await row(mp, first.id).locator("[data-status]").textContent()) === "Awaiting review" && (await row(mp, first.id).locator("[data-remove]").textContent()) === "Withdraw this video");
  check("and the tab is marked", (await mp.locator('nav[aria-label="Main"] a[aria-current="page"]').textContent()) === "My videos");

  /* ───── the lead's review page: release, collaborator ───── */
  const lp = await signIn(browser, lead.email, `/review/${first.id}`);
  const reviewText = await lp.textContent("body");
  check("the review page says the release was agreed", /Release agreed .*permission to use their words, voice, image and likeness/.test(await lp.locator("[data-release]").textContent()));
  check("and that the uploader asked to be a collaborator", (await lp.locator("[data-uploader-instagram]").textContent()).includes("@dec.member_1") && (await lp.locator("[data-uploader-instagram] a").getAttribute("href")) === "https://www.instagram.com/dec.member_1/");
  check("the collaborators box starts with the uploader, then the team's usual", (await lp.getByPlaceholder("@username, up to 3").inputValue()) === "@dec.member_1, @team.usual" && reviewText.includes("is the person who sent the video: they asked to be invited"));

  /* ───── remove my video: withdrawn before it is posted ───── */
  const path2 = `${member.id}/december-${ts}.mp4`;
  await db.storage.from("videos").upload(path2, readFileSync(clip), { contentType: "video/mp4" });
  const { data: second } = await db.from("videos").insert({ user_id: member.id, area_id: area.id, language: "Klingon", storage_path: path2, file_name: "second.mp4", file_size: 1000, mime_type: "video/mp4", duration_seconds: 4, uploader_name: "Dec", status: "pending", caption_state: "skipped", ai_review_state: "skipped", managers_notified_at: new Date().toISOString(), release_version: RELEASE, release_accepted_at: new Date().toISOString() }).select("id").single();
  await mp.reload();
  await row(mp, second.id).locator("[data-remove]").click();
  check("withdrawing asks first and says the file is deleted", (await row(mp, second.id).locator("[data-remove-form]").textContent()).includes("its file is deleted now"));
  await row(mp, second.id).locator("textarea").fill("I said the wrong thing");
  await row(mp, second.id).getByRole("button", { name: "Yes, withdraw it" }).click();
  await row(mp, second.id).getByText("Withdrawn by you").waitFor({ timeout: 20_000 });
  const v2 = await video(second.id, "status, rejection_note, removal_requested_at, removal_reason, removed_at, storage_path, file_purged_at, uploader_notified_status");
  check("a pending video is withdrawn on the spot", v2.status === "rejected" && v2.rejection_note === "Withdrawn by the uploader." && v2.removal_reason === "I said the wrong thing" && !!v2.removal_requested_at && !!v2.removed_at && v2.uploader_notified_status === "rejected", JSON.stringify(v2));
  const { data: files } = await db.storage.from("videos").list(member.id);
  check("and its file is gone from storage", v2.storage_path === null && !!v2.file_purged_at && !(files ?? []).some((f) => path2.endsWith(f.name)), (files ?? []).map((f) => f.name).join(","));
  check("with no way left to remove it again", (await row(mp, second.id).locator("[data-remove]").count()) === 0);
  await lp.goto(`${base}/review/${second.id}`);
  check("the lead sees it was withdrawn and cannot move it back", (await lp.textContent("body")).includes("withdrew it") && (await lp.getByRole("button", { name: "Move back to review" }).count()) === 0);

  /* ───── remove my video: a request once it is posted ───── */
  await db.from("videos").update({ status: "posted", reviewed_by: lead.id, reviewed_at: new Date().toISOString(), posted_by: lead.id, posted_at: new Date().toISOString(), post_url: "https://www.instagram.com/reel/MOCKDEC/", post_media_id: "17900000000000001", post_collaborators: ["dec.member_1"], uploader_notified_status: "posted" }).eq("id", first.id);
  await mp.reload();
  check("a posted video offers to ask for it to be taken down", (await row(mp, first.id).locator("[data-status]").textContent()) === "Posted" && (await row(mp, first.id).locator("[data-remove]").textContent()) === "Ask to have it taken down");
  await row(mp, first.id).locator("[data-remove]").click();
  check("and says who takes it down and what cannot be undone", /We ask the team.s lead to delete the post/.test(await row(mp, first.id).locator("[data-remove-form]").textContent()) && (await row(mp, first.id).locator("[data-remove-form]").textContent()).includes("@atl_december_check"));
  await row(mp, first.id).locator("textarea").fill("My family asked me to");
  await row(mp, first.id).getByRole("button", { name: "Yes, ask them to take it down" }).click();
  await row(mp, first.id).getByText("you asked for it to be taken down").waitFor({ timeout: 20_000 });
  const asked = await video(first.id, "status, removal_requested_at, removal_reason, removed_at, post_url");
  check("the request is recorded and the post stays as it is", asked.status === "posted" && !!asked.removal_requested_at && asked.removal_reason === "My family asked me to" && asked.removed_at === null && !!asked.post_url);
  await mp.screenshot({ path: join(shots, "my-videos.png"), fullPage: true });
  let plan = await notifyPlan();
  check("the team's lead would be emailed about it", plan.some((p) => p.kind === "removal_request" && p.to === lead.email && /taken down/.test(p.subject)), JSON.stringify(plan.filter((p) => p.kind.startsWith("removal"))));
  await db.from("videos").update({ removal_notified_at: new Date().toISOString() }).eq("id", first.id); // so production's sweep sends nothing
  await lp.goto(`${base}/review`);
  check("the lead's review page raises it", (await lp.locator("[data-removal-banner]").textContent()).includes("asked for their posted video to be taken down"));
  await lp.locator("[data-removal-banner]").click();
  await lp.waitForURL(/status=posted/);
  check("and marks the video in the Posted list", (await lp.locator(`a[href="/review/${first.id}"]`).textContent()).includes("asked to be taken down"));
  await lp.goto(`${base}/review/${first.id}`);
  const card = lp.locator('[data-removal="requested"]');
  const cardText = await card.textContent();
  check("the video's page gives the reason and how to delete a post in Instagram", cardText.includes("My family asked me to") && cardText.includes("only Instagram can") && cardText.includes("@atl_december_check") && (await card.getByRole("link", { name: "Open the post" }).getAttribute("href")) === "https://www.instagram.com/reel/MOCKDEC/");
  check("a post someone wants down cannot be moved back to Ready to post", (await lp.getByText("Not actually posted?").count()) === 0);
  await lp.screenshot({ path: join(shots, "review-removal.png"), fullPage: true });
  await card.getByRole("button", { name: "I deleted it from Instagram" }).click();
  await card.getByRole("button", { name: "Yes, it is deleted from Instagram" }).click();
  await lp.locator('[data-removal="done"]').waitFor({ timeout: 20_000 });
  const gone = await video(first.id, "status, removed_at, removed_by");
  check("the lead records that the post is gone", gone.status === "posted" && !!gone.removed_at && gone.removed_by === lead.id && (await lp.locator('[data-removal="requested"]').count()) === 0);
  plan = await notifyPlan();
  check("the uploader would be told it is down", plan.some((p) => p.kind === "removal_done" && p.to === member.email) && !plan.some((p) => p.kind === "removal_request" && p.to === lead.email), JSON.stringify(plan.filter((p) => p.kind.startsWith("removal"))));
  await db.from("videos").update({ removal_done_notified_at: new Date().toISOString() }).eq("id", first.id);
  await mp.reload();
  check("My videos says it was taken down and no longer links the post", /^Taken down /.test(await row(mp, first.id).locator("[data-status]").textContent()) && (await row(mp, first.id).getByText("See the post").count()) === 0 && (await row(mp, first.id).locator("[data-remove]").count()) === 0);

  /* ───── the team board ───── */
  await lp.setViewportSize({ width: 1280, height: 900 });
  await lp.goto(`${base}/my`);
  const board = (page) => page.locator(`[data-board="${area.id}"]`);
  const write = (page) => board(page).getByLabel("Write to the team");
  check("the lead's dashboard has the team's board under its numbers, empty", (await board(lp).textContent()).includes("Bulletin board") && (await board(lp).textContent()).includes("Nothing here yet"));
  await write(lp).pressSequentially("Well done @De");
  const pick = board(lp).locator("[data-suggestions] button");
  await pick.first().waitFor({ timeout: 10_000 });
  check("typing @ offers the people on the team who have given a name, and no one else", (await pick.allTextContents()).join("|") === "@Dec Member", (await pick.allTextContents()).join("|"));
  await pick.first().click();
  await write(lp).pressSequentially("that video was wonderful!");
  check("picking a name completes the mention and says who gets an email", (await write(lp).inputValue()) === "Well done @Dec Member that video was wonderful!" && (await board(lp).textContent()).includes("Dec Member will get an email."));
  await board(lp).getByRole("button", { name: "Post" }).click();
  await board(lp).locator("[data-post]").first().waitFor({ timeout: 30_000 });
  const posts = async () => (await db.from("team_posts").select("id, author_id, author_name, author_is_lead, body, mentions, pinned").eq("area_id", area.id).order("created_at")).data ?? [];
  let all = await posts();
  check("the lead's message is on the board with the mention", all.length === 1 && all[0].author_id === lead.id && all[0].author_name === "Dec Lead" && all[0].author_is_lead && all[0].mentions.length === 1 && all[0].mentions[0] === member.id, JSON.stringify(all));
  const mentionMails = async () => ((await db.from("notifications").select("id").eq("kind", "board_mention").eq("recipient", member.email)).data ?? []).length;
  check("and the person mentioned was emailed, once", (await until(async () => (await mentionMails()) === 1)) === true && (await board(lp).textContent()).includes("Emailed Dec Member."));
  await write(lp).fill("@Dec Member one more thing: the Saturday call is at 9.");
  await board(lp).getByRole("button", { name: "Post" }).click();
  await until(async () => (await posts()).length === 2);
  await sleep(1500);
  check("a second mention within the hour goes on the board without another email", (await mentionMails()) === 1 && (await board(lp).textContent()).includes("will see it on the board"));
  await lp.screenshot({ path: join(shots, "board-lead.png"), fullPage: true });

  await mp.goto(`${base}/my`);
  const mine = board(mp).locator("[data-post]");
  check("the member sees both, marked as mentioning them, from the lead", (await mine.count()) === 2 && (await mine.first().textContent()).includes("Mentions you") && (await mine.first().textContent()).includes("Dec Lead") && (await mine.first().textContent()).includes("Lead"));
  check("a member has no pin and cannot remove the lead's message", (await board(mp).getByRole("button", { name: "Pin" }).count()) === 0 && (await board(mp).getByRole("button", { name: "Remove" }).count()) === 0);
  await write(mp).pressSequentially("Thank you! Sending another tonight. @De");
  await sleep(800);
  check("a member is offered no one to mention", (await board(mp).locator("[data-suggestions]").count()) === 0);
  await write(mp).fill("Thank you! Sending another tonight.");
  await board(mp).getByRole("button", { name: "Post" }).click();
  await until(async () => (await posts()).length === 3);
  all = await posts();
  check("the member's reply is theirs, with no mention", all[2].author_id === member.id && all[2].author_name === "Dec Member" && !all[2].author_is_lead && all[2].mentions.length === 0);
  await mp.reload();
  check("it shows as their own, with a way to remove it", (await board(mp).locator(`[data-post="${all[2].id}"]`).textContent()).startsWith("You") && (await board(mp).locator(`[data-post="${all[2].id}"]`).getByRole("button", { name: "Remove" }).count()) === 1);
  check("the board fits a phone", await noSideScroll(mp));
  await board(mp).screenshot({ path: join(shots, "board-member.png") });
  const showAll = async (page) => { const more = board(page).getByRole("button", { name: /Show all/ }); if (await more.count()) await more.click(); };
  await lp.reload();
  await showAll(lp);
  await board(lp).locator(`[data-post="${all[2].id}"]`).getByRole("button", { name: "Pin" }).click();
  await until(async () => (await posts()).find((p) => p.id === all[2].id)?.pinned);
  await lp.reload();
  check("the lead pins the member's reply to the top", (await board(lp).locator("[data-post]").first().getAttribute("data-post")) === all[2].id && (await board(lp).locator("[data-post]").first().textContent()).includes("Pinned"));
  // The member switches the emails off; the next mention only shows on the board.
  await mp.goto(`${base}/my/profile`);
  const about = mp.locator('section[aria-labelledby="profile-heading"]');
  check("Your details has their Instagram handle from the upload and the mention emails ticked", (await about.locator('input[name="instagram_handle"]').inputValue()) === "@dec.member_1" && (await about.getByRole("checkbox").isChecked()));
  await about.getByRole("checkbox").uncheck();
  await about.getByRole("button", { name: "Save" }).click();
  await until(async () => (await db.from("profiles").select("mention_emails").eq("id", member.id).single()).data?.mention_emails === false);
  await db.from("notifications").delete().eq("kind", "board_mention").eq("recipient", member.email); // so only the switch can be what stops the next one
  await write(lp).fill("@Dec Member thank you for that.");
  await board(lp).getByRole("button", { name: "Post" }).click();
  await until(async () => (await posts()).length === 4);
  await sleep(1500);
  check("with mention emails switched off, none is sent", (await mentionMails()) === 0);
  await mp.goto(`${base}/my`);
  await showAll(mp);
  const own = board(mp).locator(`[data-post="${all[2].id}"]`);
  await own.getByRole("button", { name: "Remove" }).click(); // asks first
  check("removing a message asks first", (await own.textContent()).includes("Remove this message for everyone?"));
  await own.getByRole("button", { name: "Remove" }).click();
  check("a member removes their own message", (await until(async () => (await posts()).length === 3)) === true);

  /* ───── channel figures from a shared sheet ───── */
  const yesterday = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
  await db.from("team_impact_reports").insert({ area_id: area.id, as_of: yesterday, requests: 10, referrals: 4, baptisms: null, source: "sheet" });
  csv = `Channel,Asked to meet the missionaries,"Sent to the missionaries",Baptized\r\n"${TEAM}","1,012",5,\r\nAtlantis,3,1,0\r\nTotal,1015,6,0\r\n`;
  const ap = await signIn(browser, admin.email, "/admin");
  const sheetCard = ap.locator("[data-impact-sheet]");
  const connect = async (link) => { await sheetCard.locator('input[name="url"]').fill(link); await sheetCard.locator("form button").click(); };
  await connect("https://example.com/totals");
  await sheetCard.getByText("Paste the link to a Google Sheet").waitFor({ timeout: 20_000 });
  check("a link that is not a Google Sheet is refused", (await db.from("site_settings").select("key").eq("key", "impact_sheet_test").maybeSingle()).data === null);
  await connect(`http://127.0.0.1:${SHEET_PORT}/private.csv`);
  await sheetCard.getByText("Anyone with the link, Viewer").last().waitFor({ timeout: 20_000 });
  check("a sheet that is not shared by link is refused, with what to change", (await sheetCard.locator("[data-sheet-result]").count()) === 0);
  // A real Google Sheet (Google's own public sample) is fetched and read; it is not a table of totals.
  await connect("https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit#gid=0");
  await sheetCard.getByText("needs a heading row").waitFor({ timeout: 30_000 });
  check("a real Google Sheet is fetched and read, and one without the columns is refused", (await sheetCard.locator("[data-sheet-result]").count()) === 0);
  await connect(SHEET_URL);
  await sheetCard.locator('[data-sheet-result="ok"]').waitFor({ timeout: 30_000 });
  const result = await sheetCard.locator("[data-sheet-result]").textContent();
  check("the totals sheet connects and says what it found", result.includes("Connected.") && result.includes("1 channel read") && result.includes('no team is called "Atlantis"') && !result.includes("Total"), result.slice(0, 200));
  check("each row shows the team it matched", (await sheetCard.locator(`[data-sheet-row="${area.id}"]`).textContent()).includes("1,012") && (await sheetCard.locator('[data-sheet-row="none"]').textContent()).includes("no team by that name"));
  const reports = async () => (await db.from("team_impact_reports").select("as_of, requests, referrals, baptisms, source").eq("area_id", area.id).order("as_of", { ascending: false })).data ?? [];
  const today = new Date().toISOString().slice(0, 10);
  let reps = await reports();
  check("the team's figures are the sheet's, and an empty cell keeps what was known", reps.length === 2 && reps[0].as_of === today && reps[0].requests === 1012 && reps[0].referrals === 5 && reps[0].baptisms === null && reps[0].source === "sheet", JSON.stringify(reps));
  await ap.screenshot({ path: join(shots, "admin-sheet.png"), fullPage: true });
  await lp.reload();
  const impact = lp.locator(`[data-impact="${area.id}"]`);
  check("the team's dashboard shows them with the growth since the last report", (await impact.locator('[data-figure="requests"]').textContent()).includes("1,012") && (await impact.locator('[data-figure="requests"]').textContent()).includes("+1,002 since") && (await impact.locator("[data-figures-source]").getAttribute("data-figures-source")) === "sheet");
  check("figures that come from the sheet are not typed over; stories still are", (await impact.getByRole("button", { name: "Update the figures" }).count()) === 0 && (await impact.getByRole("button", { name: "Add a story" }).count()) === 1);
  await sheetCard.getByRole("button", { name: "Read it now" }).click();
  await sleep(2500);
  reps = await reports();
  check("reading an unchanged sheet again adds no report", reps.length === 2 && reps[0].requests === 1012);
  csv = `Channel,Asked to meet the missionaries,"Sent to the missionaries",Baptized\r\n"${TEAM}",1020,6,1\r\n`;
  const dry = await (await fetch(`${base}/api/cron/impact?dry=1`, { headers: { authorization: `Bearer ${env.CRON_SECRET}` } })).json();
  check("the cron's dry run reads the change without writing it", dry.configured === true && dry.rows?.[0]?.requests === 1020 && dry.rows[0].wrote === "new" && (await reports())[0].requests === 1012, JSON.stringify(dry).slice(0, 200));
  const run = await (await fetch(`${base}/api/cron/impact`, { headers: { authorization: `Bearer ${env.CRON_SECRET}` } })).json();
  reps = await reports();
  check("the cron writes it", run.ok === true && reps.length === 2 && reps[0].requests === 1020 && reps[0].referrals === 6 && reps[0].baptisms === 1, JSON.stringify(reps[0]));
  check("the cron refuses a caller without the secret", (await fetch(`${base}/api/cron/impact`)).status === 401 && (await fetch(`${base}/api/cron/ai-review`)).status === 401);
  await ap.reload();
  await sheetCard.getByRole("button", { name: "Disconnect" }).click();
  await sheetCard.getByRole("button", { name: "Yes, disconnect" }).click();
  check("disconnecting forgets the link and keeps the figures", (await until(async () => (await db.from("site_settings").select("key").eq("key", "impact_sheet_test").maybeSingle()).data === null)) === true && (await reports()).length === 2);
  check("the real sheet link in the live database was never touched", JSON.stringify((await db.from("site_settings").select("value").eq("key", "impact_sheet").maybeSingle()).data) === realSheetBefore);
  check("the admin page fits a phone", await (async () => { await ap.setViewportSize({ width: 390, height: 844 }); await ap.reload(); return noSideScroll(ap); })());
} catch (e) {
  failed++;
  console.log(`FAIL  the check stopped: ${e instanceof Error ? e.stack : e}`);
} finally {
  await browser?.close();
  sheet.close();
  await db.from("site_settings").delete().eq("key", "impact_sheet_test");
  if (created.users.length) await db.from("videos").delete().in("user_id", created.users);
  for (const id of created.users) { const { data: files } = await db.storage.from("videos").list(id); if (files?.length) await db.storage.from("videos").remove(files.map((f) => `${id}/${f.name}`)); }
  if (created.emails.length) await db.from("notifications").delete().in("recipient", created.emails);
  if (created.areaId) await db.from("areas").delete().eq("id", created.areaId); // its board, figures and memberships go with it
  for (const id of created.users) await db.auth.admin.deleteUser(id);
  const left = created.areaId ? (await db.from("team_posts").select("id", { count: "exact", head: true }).eq("area_id", created.areaId)).count : 0;
  rmSync(tmp, { recursive: true, force: true });
  console.log(`cleaned up (${left ?? 0} rows left behind)`);
}
console.log(`\n${passed} passed, ${failed} failed · screenshots in ${shots}`);
process.exit(failed ? 1 : 0);
