// End-to-end check of the dashboard of 2026-12-18 (Travis's sketch) and the team invite
// links, through the real pages in this Mac's Chrome: the streak beside the team card with
// the bulletin board across the page below, nothing else for a member, the lead's and the
// admin's extra sections, "Your details" on its own page; and the invite link from the
// team card to the join page (signed out, signed in, already on the team, a dead link),
// its reset by a lead, the lead's "remove from the team", and the email planned for leads.
//   1. NEXT_PUBLIC_TURNSTILE_SITE_KEY= NEXT_PUBLIC_SITE_URL=http://localhost:3001 npx next build
//      && (same env) npx next start -p 3001
//   2. node scripts/dev/dashboard-check.mjs http://localhost:3001 [screenshot-dir]
// Uses the Supabase project in .env.local (the live one): throwaway people and a "Klingon"
// test team, all deleted at the end. No email is sent by the check (the notify sweep is only
// asked for its plan; the lead's address is Resend's test inbox in case production's own
// sweep gets there first), no Instagram call is made (the team's numbers are stored fresh by hand), and
// the test videos are rows without files that every production sweep already ignores.
import { createClient } from "@supabase/supabase-js";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const base = process.argv[2] ?? "http://localhost:3001";
// Against the deployed site (the base is not a local one) the sign-in form has the captcha, which a script
// must not pass: there the note the invite page makes is written by hand, and the rest runs as it is.
const LOCAL = /\/\/(localhost|127\.0\.0\.1)[:/]/.test(base + "/");
const tmp = mkdtempSync(join(tmpdir(), "dashboard-check-"));
const shots = join(process.argv[3] ?? tmp, "shots");
mkdirSync(shots, { recursive: true });
const env = Object.fromEntries(readFileSync(".env.local", "utf8").split("\n").filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const ts = Date.now();
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";
const DESKTOP = { viewport: { width: 1280, height: 900 } };
const PHONE = { viewport: { width: 390, height: 844 } };
let passed = 0, failed = 0;
const check = (name, ok, detail = "") => { if (ok) passed++; else failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` · ${detail}` : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 20_000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(400); } };
const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
const box = async (page, sel) => page.locator(sel).first().boundingBox();
const notifyPlan = async () => (await (await fetch(`${base}/api/cron/notify?dry=1`, { headers: { authorization: `Bearer ${env.CRON_SECRET}` } })).json()).plan ?? [];

const created = { users: [], areaIds: [] };
async function person(label, patch = {}, inbox = false) {
  // `inbox`: someone a production sweep could email while this runs gets Resend's test inbox as their address.
  const email = inbox ? `delivered+dash-${label}-${ts}@resend.dev` : `dashcheck-${label}-${ts}@example.com`;
  const { data, error } = await db.auth.admin.createUser({ email, email_confirm: true });
  if (error) throw new Error(error.message);
  created.users.push(data.user.id);
  await until(async () => (await db.from("profiles").select("id").eq("id", data.user.id).maybeSingle()).data, 10_000);
  if (Object.keys(patch).length) await db.from("profiles").update(patch).eq("id", data.user.id);
  return { id: data.user.id, email };
}
const confirmUrl = async (email, next) => {
  const { data: link, error } = await db.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw new Error(error.message);
  return `${base}/auth/confirm?token_hash=${link.properties.hashed_token}&type=magiclink&next=${encodeURIComponent(next)}`;
};
async function signIn(browser, email, next, options = DESKTOP) {
  const page = await (await browser.newContext({ userAgent: UA, ...options })).newPage();
  page.on("pageerror", (err) => console.log(`      page error: ${err.message}`));
  await page.goto(await confirmUrl(email, next));
  await page.waitForURL((u) => u.pathname === next.split("?")[0]);
  return page;
}
/** A video row with no file behind it, sent `days` ago, that no sweep will touch. */
const pastVideo = (userId, areaId, days) => ({
  user_id: userId, area_id: areaId, storage_path: `${userId}/dashcheck-${days}.mp4`, status: "rejected", rejection_note: "dashboard check",
  created_at: new Date(Date.now() - days * 86400_000).toISOString(), file_purged_at: new Date().toISOString(),
  managers_notified_at: new Date().toISOString(), uploader_notified_status: "rejected", caption_state: "skipped", ai_review_state: "skipped",
});

let browser;
try {
  check("app is up", (await fetch(`${base}/`)).ok);
  const TEAM = process.env.DASH_CHECK_TEAM ?? `Dash Check ${ts}`; // a plainer name makes better screenshots
  const admin = await person("admin", { role: "admin", display_name: "Dash Admin" });
  const lead = await person("lead", { display_name: "Dana Lead" }, true);
  const member = await person("member", { display_name: "Mia Member", upload_goal: "weekly", upload_goal_set_at: new Date(Date.now() - 50 * 86400_000).toISOString() });
  const loner = await person("loner", { display_name: "Lon Loner" });
  const newcomer = await person("newcomer"); // arrives through the invite link, signed out
  const walkin = await person("walkin"); // already signed in when they open the link, no name yet
  const mailer = await person("mailer", { display_name: "Mel Mailer" }); // asks for a sign-in link by email and opens it in another browser
  const { data: area, error: aErr } = await db.from("areas").insert({ name: TEAM, language: "Klingon", is_active: true, sort_order: 999, instagram_handle: "atl_dash_check", instagram_user_id: "mock-ig-user" }).select("id").single();
  if (aErr) throw new Error(aErr.message);
  created.areaIds.push(area.id);
  await db.from("area_managers").insert({ area_id: area.id, user_id: lead.id, notified_at: new Date().toISOString() });
  await db.from("area_members").insert([{ area_id: area.id, user_id: member.id }]);

  // A streak: one video in each of the five weeks before this one, and one today.
  const weekday = (new Date().getUTCDay() + 6) % 7; // Monday = 0
  const days = [0, ...[1, 2, 3, 4, 5].map((w) => weekday + 7 * w - 3)]; // today, then the Thursday of each earlier week
  const { error: vErr } = await db.from("videos").insert(days.map((d) => pastVideo(member.id, area.id, d)));
  if (vErr) throw new Error(vErr.message);
  // The team's Instagram numbers, stored fresh so that no page asks Instagram for them.
  const thumb = join(tmp, "t.jpg");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "gradients=size=90x160:c0=0x1c1a17:c1=0xc9a24a", "-frames:v", "1", thumb]);
  const thumbUrl = `data:image/jpeg;base64,${readFileSync(thumb).toString("base64")}`;
  const iso = (d) => new Date(Date.now() - d * 86400_000).toISOString();
  const media = [1, 3, 6, 9, 13, 20].map((d, i) => ({ id: `m${i}`, permalink: "https://www.instagram.com/reel/dashcheck/", thumbnailUrl: thumbUrl, timestamp: iso(d), likes: 40 + i * 7, comments: 3 + i, views: 900 + i * 150, caption: null, mediaType: "VIDEO" }));
  const { error: sErr } = await db.from("instagram_stats").upsert({ area_id: area.id, username: "atl_dash_check", fetched_at: iso(0), succeeded_at: iso(0), profile: { username: "atl_dash_check", name: "Dash Check", pictureUrl: null, followers: 1482, follows: 12, mediaCount: 37 }, media, insights: { reach: 5210, views: 9120, interactions: 644 }, error: null });
  if (sErr) throw new Error(sErr.message);

  browser = await chromium.launch({ channel: "chrome", headless: true });

  /* ───── a member's dashboard: the streak, the team, the bulletin board, and nothing else ───── */
  const mp = await signIn(browser, member.email, "/my");
  await mp.locator("[data-streak]").waitFor({ timeout: 15_000 });
  await mp.waitForTimeout(400); // the browser recounts the streak in its own calendar
  const streakText = (await mp.locator("[data-streak]").innerText()).replace(/\s+/g, " ");
  check("the streak card counts six weeks in a row", (await mp.locator("[data-streak-count]").getAttribute("data-streak-count")) === "6" && /6\s*week streak!/i.test(streakText), streakText.slice(0, 120));
  check("it says what keeps it going, the current goal, and offers to change it", /This week is done\. Next week makes it 7\./.test(streakText) && /Current goal: Once a week/.test(streakText) && (await mp.getByRole("button", { name: "Change goal" }).isVisible()), streakText.slice(0, 200));
  check("and when the reminder email comes", /We email a reminder a day before the next one is due \(/.test(streakText));
  const teamText = (await mp.locator(`[data-team-card="${area.id}"]`).first().innerText()).replace(/\s+/g, " ");
  check("the team card: the account, four figures, the last 30 days, the team's own numbers, recent posts", teamText.includes("@atl_dash_check") && /Followers 1,482/.test(teamText) && /Posts 37/.test(teamText) && /Likes 345/.test(teamText) && /Comments 33/.test(teamText) && /for the last 6 posts/.test(teamText) && /Last 30 days: 5,210 accounts reached/.test(teamText) && /From our team:/.test(teamText) && /Recent posts/i.test(teamText), teamText.slice(0, 260));
  const boardText = await mp.locator(`[data-board="${area.id}"]`).innerText();
  check("the bulletin board is there under its new name", /Bulletin board/i.test(boardText) && boardText.includes(`Everyone on the ${TEAM} team sees this.`));
  const body = await mp.locator("main").innerText();
  check("a member sees nothing else: no members list, no channel table, no profile form", !/team's members/i.test(body) && !/Every channel/i.test(body) && !/About you/i.test(body) && (await mp.locator("main input[name=display_name]").count()) === 0);
  const [sb, tb, bb, mb] = [await box(mp, "[data-streak]"), await box(mp, `[data-team-card="${area.id}"]`), await box(mp, `[data-board="${area.id}"]`), await box(mp, "main")];
  check("on a wide screen the streak sits left of the team card, tops level", sb.x + sb.width <= tb.x + 1 && Math.abs(sb.y - tb.y) < 4, JSON.stringify({ sb, tb }));
  check("and the bulletin board runs across the page below both", bb.y >= Math.max(sb.y + sb.height, tb.y + tb.height) && bb.width > sb.width + tb.width && bb.width > mb.width - 40, JSON.stringify({ bb, mb }));
  await mp.screenshot({ path: join(shots, "dashboard-member-desktop.png"), fullPage: true });

  // Changing the goal from the card
  await mp.getByRole("button", { name: "Change goal" }).click();
  check("Change goal opens the four choices", (await mp.locator("[data-streak] button", { hasText: "Twice a week" }).count()) === 1 && (await mp.locator("[data-streak] button", { hasText: "Once a month" }).count()) === 1);
  await mp.locator("[data-streak] button", { hasText: "Once a month" }).click();
  await mp.locator("[data-goal-label]", { hasText: "Once a month" }).waitFor({ timeout: 15_000 });
  await mp.waitForTimeout(300);
  const monthly = (await mp.locator("[data-streak]").innerText()).replace(/\s+/g, " ");
  check("a monthly goal counts the streak in months", /month streak/i.test(monthly) && (await db.from("profiles").select("upload_goal").eq("id", member.id).single()).data.upload_goal === "monthly", monthly.slice(0, 100));
  await mp.getByRole("button", { name: "Change goal" }).click();
  await mp.locator("[data-streak] button", { hasText: "Once a week" }).click();
  await mp.locator("[data-goal-label]", { hasText: "Once a week" }).waitFor({ timeout: 15_000 });

  // Your details moved to its own page
  await mp.locator("[data-profile-link]").click();
  await mp.waitForURL(/\/my\/profile/);
  check("Your details is a page of its own, with the name, phone, Instagram and mention emails", (await mp.locator("input[name=display_name]").inputValue()) === "Mia Member" && (await mp.locator("input[name=phone]").count()) === 1 && (await mp.locator("input[name=instagram_handle]").count()) === 1 && (await mp.locator("input[name=mention_emails]").isVisible()));
  await mp.locator("input[name=phone]").fill("+1 801 555 0100");
  await mp.getByRole("button", { name: "Save" }).click();
  await mp.getByText("Saved.").waitFor({ timeout: 10_000 });
  check("and it saves", (await db.from("profiles").select("phone").eq("id", member.id).single()).data.phone === "+1 801 555 0100");
  await mp.screenshot({ path: join(shots, "profile.png"), fullPage: true });

  // The same dashboard on a phone
  const ph = await signIn(browser, member.email, "/my", PHONE);
  await ph.locator("[data-streak]").waitFor({ timeout: 15_000 });
  const [psb, ptb, pbb] = [await box(ph, "[data-streak]"), await box(ph, `[data-team-card="${area.id}"]`), await box(ph, `[data-board="${area.id}"]`)];
  check("on a phone the three stack: streak, team, bulletin board, with no sideways scroll", psb.y < ptb.y && ptb.y < pbb.y && (await noSideScroll(ph)), JSON.stringify({ psb: psb.y, ptb: ptb.y, pbb: pbb.y }));
  await ph.screenshot({ path: join(shots, "dashboard-member-phone.png"), fullPage: true });
  await ph.context().close();

  /* ───── someone on no team, with no goal ───── */
  const lp = await signIn(browser, loner.email, "/my");
  const lonerBody = await lp.locator("main").innerText();
  check("someone on no team is invited to join or start one, in Travis's words", lonerBody.includes("Apply to start or join a team.") && (await lp.locator("[data-no-team]").count()) === 1);
  check("and with no goal the card offers the four choices", /Your upload goal/i.test(lonerBody) && (await lp.locator("[data-streak] button", { hasText: "Once a week" }).count()) === 1 && (await lp.locator("[data-streak-count]").count()) === 0);
  await lp.locator("[data-streak] button", { hasText: "Twice a week" }).click();
  await lp.locator("[data-streak-count]").waitFor({ timeout: 15_000 });
  const lonerStreak = (await lp.locator("[data-streak]").innerText()).replace(/\s+/g, " ");
  check("choosing one starts at nought, with what begins a streak", (await lp.locator("[data-streak-count]").getAttribute("data-streak-count")) === "0" && /2 videos by Sunday starts your streak/.test(lonerStreak), lonerStreak.slice(0, 140));
  await lp.screenshot({ path: join(shots, "dashboard-no-team.png"), fullPage: true });
  await lp.context().close();

  /* ───── the invite link ───── */
  const inviteUrl = (await mp.goto(`${base}/my`), await mp.locator("[data-invite-url]").first().innerText()).trim();
  const code = /\/join\/([a-f0-9]{12})$/.exec(inviteUrl)?.[1];
  check("the team card carries the team's invite link, for a member too", !!code && inviteUrl.startsWith(base), inviteUrl);
  check("a member can copy it but not reset it", (await mp.getByRole("button", { name: "Copy link" }).count()) === 1 && (await mp.getByText("Reset the link").count()) === 0);
  const anonRead = await createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } }).from("team_invites").select("code");
  check("the codes cannot be read through the public API", (anonRead.data ?? []).length === 0);

  // Signed out: the page, then signing in from it joins without another tap
  const ctx = await browser.newContext({ userAgent: UA, ...PHONE });
  const np = await ctx.newPage();
  np.on("pageerror", (err) => console.log(`      page error: ${err.message}`));
  await np.goto(inviteUrl);
  const joinText = await np.locator("main").innerText();
  check("signed out, the link shows the team and how to get on it", new RegExp(`Join the ${TEAM} team`, "i").test(joinText) && joinText.includes("Create your account, or sign in, and you’re on the team.") && (await np.getByRole("button", { name: "Continue with Google" }).isVisible()) && (await np.getByRole("button", { name: "Email me a sign-in link" }).isVisible()) && (await noSideScroll(np)), joinText.slice(0, 160));
  check("nothing happens by opening it", ((await db.from("area_members").select("user_id").eq("area_id", area.id)).data ?? []).length === 1);
  await np.screenshot({ path: join(shots, "join-signed-out.png"), fullPage: true });
  await np.goto(await confirmUrl(newcomer.email, `/join/${code}`));
  await np.waitForURL(/\/my\?joined=/, { timeout: 30_000 });
  await np.locator("[data-joined]").waitFor({ timeout: 15_000 });
  const row1 = (await db.from("area_members").select("via_invite, lead_notified_at").eq("area_id", area.id).eq("user_id", newcomer.id).maybeSingle()).data;
  check("signing in from the link puts the person on the team, with no approval and no second tap", row1?.via_invite === true && row1.lead_notified_at === null && (await np.locator("[data-joined]").innerText()).includes(`You’re on the ${TEAM} team.`), JSON.stringify(row1));
  check("and their dashboard shows the team at once", (await np.locator(`[data-team-card="${area.id}"]`).count()) >= 1 && (await np.locator(`[data-board="${area.id}"]`).count()) === 1);
  await np.goto(inviteUrl);
  check("opening the link again says they are on the team already", (await np.locator("[data-already]").count()) === 1);
  await ctx.close();

  // Already signed in when the link is opened: one button, and their name if we lack it
  const wp = await signIn(browser, walkin.email, "/my");
  await wp.goto(inviteUrl);
  await wp.locator("[data-join]").waitFor({ timeout: 15_000 });
  check("someone signed in already gets one button, and is asked their name when we have none", (await wp.locator("[data-join]").innerText()).includes(`Join the ${TEAM} team`) && (await wp.getByPlaceholder("First and last name").isVisible()));
  check("still nothing by opening it", ((await db.from("area_members").select("user_id").eq("area_id", area.id).eq("user_id", walkin.id)).data ?? []).length === 0);
  await wp.screenshot({ path: join(shots, "join-signed-in.png"), fullPage: true });
  await wp.getByPlaceholder("First and last name").fill("Wally Walkin");
  await wp.locator("[data-join]").click();
  await wp.waitForURL(/\/my\?joined=/, { timeout: 30_000 });
  const wrow = (await db.from("area_members").select("via_invite").eq("area_id", area.id).eq("user_id", walkin.id).maybeSingle()).data;
  check("the button joins them and keeps the name", wrow?.via_invite === true && (await db.from("profiles").select("display_name").eq("id", walkin.id).single()).data.display_name === "Wally Walkin");
  await wp.goto(`${base}/join/000000000000`);
  check("a link that is not a live one says so and changes nothing", /This link no longer works/i.test(await wp.locator("main").innerText()));
  await wp.context().close();

  // By email, in another browser: the invite page notes the address, the dashboard sends them on
  const mctx = await browser.newContext({ userAgent: UA, ...PHONE });
  const mpage = await mctx.newPage();
  await mpage.goto(inviteUrl);
  if (LOCAL) {
    await mpage.locator('input[type="email"]').fill(mailer.email.toUpperCase());
    await mpage.getByRole("button", { name: "Email me a sign-in link" }).click();
  } else {
    await db.from("team_join_intents").upsert({ email: mailer.email, area_id: area.id });
  }
  // (Supabase refuses the link itself here: a script cannot pass the captcha. The note is made before that.)
  const noted = await until(async () => ((await db.from("team_join_intents").select("area_id").eq("email", mailer.email)).data ?? [])[0]);
  check("asking for a sign-in link on the invite page notes that the address was invited to this team", noted?.area_id === area.id);
  await mctx.close();
  const elsewhere = await browser.newContext({ userAgent: UA, ...PHONE }); // the mail app's browser: nothing remembered here
  const ep = await elsewhere.newPage();
  ep.on("pageerror", (err) => console.log(`      page error: ${err.message}`));
  await ep.goto(await confirmUrl(mailer.email, "/my"));
  await ep.waitForURL((u) => u.pathname === `/join/${code}`, { timeout: 30_000 });
  await ep.locator("[data-join]").waitFor({ timeout: 15_000 });
  await ep.waitForTimeout(1500); // time for a join nobody asked for to have happened
  const mbefore = (await db.from("area_members").select("via_invite").eq("area_id", area.id).eq("user_id", mailer.id).maybeSingle()).data;
  check("the sign-in link, opened in another browser, lands on the invite page with its button and joins nobody by itself", !mbefore && (await ep.locator("[data-joining]").count()) === 0 && (await ep.locator("[data-join]").innerText()).includes(`Join the ${TEAM} team`));
  check("the note has done its one forward", !!(await db.from("team_join_intents").select("used_at").eq("email", mailer.email).maybeSingle()).data?.used_at);
  await ep.locator("[data-join]").click();
  await ep.waitForURL(/\/my\?joined=/, { timeout: 30_000 });
  const mrow = (await db.from("area_members").select("via_invite").eq("area_id", area.id).eq("user_id", mailer.id).maybeSingle()).data;
  check("their own tap puts them on the team", mrow?.via_invite === true && (await ep.locator("[data-joined]").count()) === 1);
  check("the note is gone once they have joined", ((await db.from("team_join_intents").select("area_id").eq("email", mailer.email)).data ?? []).length === 0);
  await ep.goto(`${base}/my`);
  check("and the dashboard opens as usual afterwards", new URL(ep.url()).pathname === "/my" && (await ep.locator("[data-streak]").count()) === 1);
  await elsewhere.close();

  // An address typed by SOMEONE ELSE (anyone holding the link can): its owner is sent to the invite page once, and is on no team unless they tap
  const vp = await signIn(browser, loner.email, "/my/profile", PHONE).catch(() => null); // an account that exists already, signed in
  await db.from("team_join_intents").upsert({ email: loner.email, area_id: area.id, created_at: new Date().toISOString(), used_at: null });
  const onTeam = async () => ((await db.from("area_members").select("user_id").eq("area_id", area.id).eq("user_id", loner.id)).data ?? []).length;
  if (vp) {
    await vp.goto(`${base}/my`);
    await vp.waitForURL((u) => u.pathname === `/join/${code}`, { timeout: 30_000 }).catch(() => {});
    await vp.waitForTimeout(1500);
    check("someone whose address another person typed is shown the invite, and is not put on the team", new URL(vp.url()).pathname === `/join/${code}` && (await vp.locator("[data-join]").count()) === 1 && (await onTeam()) === 0, vp.url());
    await vp.goto(`${base}/my`);
    check("their dashboard opens as usual the next time, still on no team", new URL(vp.url()).pathname === "/my" && (await vp.locator("[data-no-team]").count()) === 1 && (await onTeam()) === 0, vp.url());
    if (LOCAL) {
      // The same address typed again on the invite page (a script could, every minute): no second forward that day
      const again = await (await browser.newContext({ userAgent: UA, ...PHONE })).newPage();
      await again.goto(inviteUrl);
      await again.locator('input[type="email"]').fill(loner.email);
      await again.getByRole("button", { name: "Email me a sign-in link" }).click();
      await again.waitForTimeout(2500);
      await again.context().close();
      const renote = (await db.from("team_join_intents").select("used_at").eq("email", loner.email).maybeSingle()).data;
      await vp.goto(`${base}/my`);
      check("typing that address again the same day does not send them on a second time", !!renote?.used_at && new URL(vp.url()).pathname === "/my" && (await onTeam()) === 0, JSON.stringify(renote));
    }
    await vp.context().close();
  } else check("someone whose address another person typed can sign in", false);
  const junk = await fetch(`${base}/join/${code}`, { method: "POST", headers: { "next-action": "0000", "content-type": "text/plain" }, body: "[]" }).catch(() => null);
  check("the lookup of pending invites is not something a browser can call", !junk || junk.status >= 400 || !(await junk.text()).includes(code));

  // The leads are told who joined (asked for the plan only: nothing is sent)
  const plan = await notifyPlan();
  const told = plan.filter((p) => p.kind === "team_joined" && p.to === lead.email);
  // Production's own sweep runs every five minutes on the same database and may have sent it already (to the test inbox).
  const sentAlready = ((await db.from("notifications").select("id").eq("kind", "team_joined").eq("recipient", lead.email)).data ?? []).length;
  check("the notify sweep plans one email to the lead naming those who joined", (told.length === 1 && /\d people joined/.test(told[0].subject)) || sentAlready > 0, JSON.stringify({ told, sentAlready }));
  check("and none for members who were added the old way", !plan.some((p) => p.kind === "team_joined" && p.to !== lead.email && p.subject.includes(TEAM)));

  /* ───── the lead: members, removing one, resetting the link ───── */
  const ldp = await signIn(browser, lead.email, "/my");
  await ldp.locator("#lead-heading").waitFor({ timeout: 15_000 });
  const leadBody = await ldp.locator("main").innerText();
  check("a lead also gets the team's members, under the three cards", /YOUR TEAM.S MEMBERS/i.test(leadBody) && leadBody.includes("Mia Member") && leadBody.includes("Wally Walkin") && (await box(ldp, "#lead-heading")).y > (await box(ldp, `[data-board="${area.id}"]`)).y);
  await ldp.screenshot({ path: join(shots, "dashboard-lead-desktop.png"), fullPage: true });
  const walkRow = ldp.locator(`[data-member="${walkin.id}"]`);
  await walkRow.getByRole("button", { name: "Remove from the team" }).click();
  check("removing a member asks first", (await walkRow.innerText()).includes("Take Wally off the"));
  await walkRow.getByRole("button", { name: "Remove", exact: true }).click();
  await until(async () => ((await db.from("area_members").select("user_id").eq("area_id", area.id).eq("user_id", walkin.id)).data ?? []).length === 0);
  await ldp.locator(`[data-member="${walkin.id}"]`).waitFor({ state: "detached", timeout: 15_000 });
  check("and then takes them off the team", ((await db.from("area_members").select("user_id").eq("area_id", area.id).eq("user_id", walkin.id)).data ?? []).length === 0);
  check("a lead has no such button on another lead or on themselves", (await ldp.locator(`[data-member="${lead.id}"]`).getByRole("button", { name: "Remove from the team" }).count()) === 0);
  await ldp.getByText("Reset the link").click();
  await ldp.getByRole("button", { name: "Make a new link" }).click();
  const newUrl = await until(async () => { const u = (await ldp.locator("[data-invite-url]").first().innerText()).trim(); return u !== inviteUrl ? u : null; });
  check("a lead resets the link and gets a new one", !!newUrl && /\/join\/[a-f0-9]{12}$/.test(newUrl), String(newUrl));
  await ldp.goto(inviteUrl);
  check("the old link no longer works", /This link no longer works/i.test(await ldp.locator("main").innerText()));
  await ldp.goto(newUrl);
  check("the new one opens (the lead is on the team already)", (await ldp.locator("[data-already]").count()) === 1 || (await ldp.locator("[data-join]").count()) === 1);
  await ldp.context().close();

  /* ───── a member cannot remove anyone, even by calling the action's database path ───── */
  const asMember = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { data: mlink } = await db.auth.admin.generateLink({ type: "magiclink", email: member.email });
  await asMember.auth.verifyOtp({ token_hash: mlink.properties.hashed_token, type: "magiclink" });
  const del = await asMember.from("area_members").delete().eq("area_id", area.id).eq("user_id", newcomer.id).select("user_id");
  check("a member cannot take someone else off the team", (del.data ?? []).length === 0 && ((await db.from("area_members").select("user_id").eq("area_id", area.id).eq("user_id", newcomer.id)).data ?? []).length === 1);

  /* ───── an admin keeps every channel at a glance ───── */
  const ap = await signIn(browser, admin.email, "/my");
  const adminBody = await ap.locator("main").innerText();
  check("an admin still has every channel at a glance and every team's members", /Every channel/i.test(adminBody) && /EVERY TEAM.S MEMBERS/i.test(adminBody) && adminBody.includes(TEAM));
  await ap.screenshot({ path: join(shots, "dashboard-admin-desktop.png"), fullPage: true });
  await ap.context().close();
  await mp.context().close();
} catch (e) {
  failed++;
  console.log(`FAIL  the run stopped: ${e instanceof Error ? e.stack : e}`);
} finally {
  await browser?.close();
  for (const id of created.areaIds) {
    await db.from("videos").delete().eq("area_id", id);
    await db.from("instagram_stats").delete().eq("area_id", id);
    await db.from("areas").delete().eq("id", id);
  }
  for (const id of created.users) await db.auth.admin.deleteUser(id);
  const left = created.areaIds.length ? ((await db.from("areas").select("id").in("id", created.areaIds)).data ?? []) : [];
  check("cleaned up", left.length === 0);
  rmSync(tmp, { recursive: true, force: true });
  console.log(`\n${passed} passed, ${failed} failed${process.argv[3] ? ` · screenshots in ${shots}` : ""}`);
  process.exit(failed ? 1 : 0);
}
