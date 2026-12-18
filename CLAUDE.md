# Assigned To Labor

Owner: Landon Cope (landon@highpsiproducts.com). Product owner: Travis (non-technical).
Claude owns this repo: language, dependencies, architecture, and this file. Keep CLAUDE.md
current whenever a decision is made or reversed. Dates below are absolute (YYYY-MM-DD).

## Status (2026-12-18)

**MVP is live in production at https://assignedtolabor.org.** Landon and Travis are
admins and are testing. Working and verified: anonymous upload with portrait 9:16
recording (multi-clip, zoom), language-based routing to areas, review queue, assisted
Instagram posting workflow, admin (areas, managers), Google and magic-link sign-in,
cross-device email links, email notifications through Resend (managers, uploaders,
new reviewers), nightly file purge, branding (wheat-sheaf logo). Travis's first
feedback round (language step, recorder layout) shipped 2026-09-12; one-tap script
skip and Turnstile bot protection (enforced in Supabase) shipped 2026-09-15; reviewer
delete and, after a tester's frozen video, the recorder rework (1080p capture, camera
zoom, raw mic audio, frame watchdog, per-recording diagnostics on the review page)
shipped 2026-09-17. Teams (members apply to join a team or to start one; leads and
admins decide; members tag uploads with their team) shipped 2026-09-17 for Travis's
Saturday 2026-09-19 event (100+ uploads, 10+ would-be leads).

**The event (2026-09-19) ran:** 27 videos, 23 recorded in the app, no upload or sign-in
trouble. But 11 of the 13 iPhone recordings have a frozen picture (10 to 24 s of video
under 17 to 184 s of sound): every iPhone on iOS 26 that recorded longer than 17 s.
Cause and fix are under "iOS 26 frozen picture" in the recorder notes below; the fix
shipped 2026-09-20 and was PROVEN on hardware 2026-09-21: on Landon's iPhone (iOS
26.6.1, the version most of the frozen phones ran) the old way (`/upload?rec=unsliced`)
froze 11 s in, and the fixed recorder gave a clean 60 s and a clean 20 s clip on the
same phone. He watched both on the review step and uploaded neither, so there are no
file numbers from an iPhone yet; the first iPhone upload will supply them
(`capture_meta.picture`, and size over duration against `capture_meta.askedBitrate`).
Those 11 event files cannot be repaired (the frames were never written). Landon
emailed the affected uploaders himself on 2026-09-20/21.

**Since then (as of 2026-10-03):** the fix held in the field. 21 videos arrived after
it shipped (most on 2026-09-24, a second gathering), 18 of them recorded on iPhones on
iOS 26 or 27, clips up to 85 s, and `node scripts/dev/freeze-audit.mjs` finds 0 of 21
frozen. A sixth team exists (Taiwan / Mandarin Chinese, from a start request). The
review queue is the bottleneck: 53 videos in, 51 still pending, 2 approved, none
posted. Travis (2026-10-03) wants the lead's job made as light as possible, ending in
one tap that approves and posts; see "Social posting" under Decisions for what that
takes. The **team lead application** (`/lead`, below) shipped 2026-10-03 at his request.
**2026-10-13: Instagram posting from the site shipped and PROVEN on the real
Instagram** (PR #4 and follow-ups): a lead connects the team's Instagram account once
and then approves and posts with one tap. Two real posts went out from
assignedtolabor.org to the test account @landon_cope the same day (a synthetic
1080x1920 clip and a clip made by our own recorder), both published about 50 s
after the tap and both PUBLIC from a signed-out browser although the Meta app is
unpublished. See "Instagram posting from the site" under Decisions and Account setup
8 for the Meta app. Next: each real team's Instagram account connected by its lead.
**2026-10-15: AI-suggested captions shipped** (ElevenLabs Scribe transcript, Claude
draft, one-line summary; proven on a real clip, see "AI-suggested captions" under
Decisions). The first real Connect attempts were stopped by Instagram because the
team accounts are not yet testers of the Meta app; waiting on Travis for the usernames.
**2026-10-20/21: four teams connected their Instagram accounts (English, Philippines,
Slovak, Taiwan) and the English team posted the first real Reel from the site**
(2026-10-21 09:38 UTC, a 66 s iPhone clip, https://www.instagram.com/reel/DewGfhWFAHl/).
The Philippines lead's first one-tap post failed with a bare "ERROR" from Instagram:
the video was one of the frozen 2026-09-19 recordings. Fixed the same day; see the
2026-10-21 bullet under "Where we paused". The English team posted daily until
2026-10-27, when Instagram invalidated its token (code 190); handled 2026-10-28.
**2026-10-30: the dashboard** (Travis's next body of work: team Instagram numbers on
sign-in, an upload goal with reminder emails and a countdown, the lead's view of every
member with email/text/remind) was built on branch `dashboard-goals` (PR #6); see
"Dashboard" under Decisions. The same day a privilege hole was closed on production:
any account could have made itself admin with one profile update (`guard_profile_update`),
and a read-only probe found ALL FOUR teams' Instagram tokens rejected (code 190, the
English case of 10-27 was not alone); the publish cron now probes every connection
daily and the leads are emailed to connect again ("Connection health" under the
Instagram posting decision). Every team must Connect again before its next one-tap post.
**2026-11-01: captions drawn into the video, collaborators, and the way back from a
mistaken "posted".** Travis asked for captions, a description with hashtags, a headline
and a collaborator on one-tap posts; the description and hashtags were already there,
collaborators went live the same day, and after Landon's phone test showed Instagram
puts no captions on our API posts he said "go" on rendering them ourselves: every
one-tap post now re-encodes the file with the spoken words and a headline drawn in and
the loudness evened out (see "Captions drawn into the video" under Decisions). Not yet
seen on a real post: no team is connected until the leads reconnect.
**2026-11-12: the captions held in the field, and team form pages plus "what the
channel has led to" shipped.** English, Slovak and Philippines reconnected their
Instagram (Taiwan has not). The English team posted six Reels from 11-09 to 11-11, every
one on the first attempt with captions and a headline drawn in, three with collaborator
invites; the renders took 30 to 199 s on Vercel (a 61 s clip the longest), no failures.
Travis then asked (a "future feature request") for the site to sync with the
missionary-referral forms, so volunteers see how many referrals their channel has
produced and the stories of people who were baptized, and whether the forms could live
at assignedtolabor.org/<something>. Shipped the same day (PR #8): each team's form at an
address of ours with its opens counted, and figures and stories on the dashboard, typed
in by the team's leads for now. The automatic sync waits on Gathering Israel, who run
the forms; see "Team pages and what the channel has led to" under Decisions.
The same day, at Travis's request: admins get **every channel at a glance** (members,
followers, last post, posts in 7 and 30 days, videos waiting) on the dashboard and the
Admin page (PR #9), and the last three channels got their Instagram accounts: Spanish
@hasta.reconocerle, Swahili @yesu.ndiye.njia, French now @ensemble_en_christ_, all
invited as testers of the Meta app (Pending until each accepts).
**2026-12-09: a month on, and Travis's next list.** The site ran untouched for four
weeks: English posts most days (30 Reels in all, the last today), Spanish connected on
12-04 and has posted twice, Philippines and Slovak are connected, Taiwan is not, and a
Team Brazil exists. Travis then sent eight requests and Gathering Israel's answers in
one message, and Landon handed the lot over ("deal with it all for me"). Shipped the
same day: a release asked once before the first video, "collaborate with my personal
account" at upload, a "remove my video" request, separate Dashboard and My videos tabs,
a team board with @mentions, the AI lead as a trial that recommends and posts nothing,
and channel figures read from a shared sheet of totals. Scoped and not built: parental
consent for minors. And, found on the way and fixed first: any session could have put a
video on a team's Instagram without review (see "A video row from a browser" under Data
model). See the 2026-12-09 bullet below and the Decisions of that date.
**2026-12-18: Travis's answers, and what was built on them.** He answered the questions
of 12-09 (the AI lead's criteria look good; go on parental consent, with three changes;
the fonts; go on the form pages) and added a sketch of the dashboard, a page whose look
to follow, and invite links. Shipped the same day in three pull requests: the dashboard
after his sketch with a streak, the look of theholyrebellion.org/assignedtolabor across
the whole site, and team invite links (PR #11); parental consent for ages 13 to 17, a
birth date at every upload and nobody under 13 (PR #12); the two-font headline and the
caption font, with open-licensed stand-ins for the paid fonts he named (PR #13). Seen on
the way: Spanish, Philippines and Slovak lost their Instagram connections on 12-15 and
12-16 (English too, and reconnected the same day; Taiwan has been out since 11-07), so
English is the only channel connected; and nine videos from the 2026-10-12 gathering
show people who look under 18 (five approved and unposted, three waiting, one posted on
12-06). **A double-check the same evening** (Landon: "spend some time double-checking
everything before I send a message to Travis"; every claim re-read against production,
every check re-run, two independent reads of the new code) found the lock on minors'
videos sound and closed what it did find the same hour: an invite link's holder could
put someone else on a team, and the limits on emails to parents could be beaten by
asking in parallel. See the 2026-12-18 bullets below and "Travis's answers of
2026-12-18" under Decisions.

### Where we paused (2026-12-18: Travis's answers are built and live; waiting on his lawyer's read of the two releases, three channels reconnecting to Instagram, the first real post with the new headline, and Gathering Israel's sheet of totals)

Nothing is half-built. Pick up here.

- **Proven live 2026-10-13 (two Reels on @landon_cope, Landon's own test account, a
  Creator account since that day):** connect from the Review page (Instagram shows
  its login form and asks the account's password, then "Allow"; the callback stored a
  60-day token), one tap "Approve and post to @landon_cope", "Sending to Instagram…
  (IN_PROGRESS)" for about 50 s, then "Posted … Open post".
  https://www.instagram.com/reel/DecNdOxjZuK/ (synthetic 6 s 1080x1920 H.264/AAC,
  faststart) and https://www.instagram.com/reel/DecNpXXD9qI/ (a recorder-made file:
  single clip, fragmented MP4 from desktop Chrome's MediaRecorder, 202x358, 8 s,
  192 kbps AAC). Both open signed-out in a headless Chrome with og:title, a <video>
  and no login wall. So: (a) posts from an unpublished (Development mode) app ARE
  public for tester accounts, no Business Verification needed for Instagram; (b)
  Instagram accepted our native recorder format as-is, so the conversion server is
  NOT needed for now (open: iPhone files over 300 MB and whether a very low fps
  Android file is refused; the page shows Instagram's reason if one ever is).
- **The one failure on the way:** the first connect ended in "Error validating
  verification code. Please make sure your redirect_uri is identical…" because the
  wrong secret had been pasted into Vercel (the Meta app's secret under App settings
  -> Basic). The right one is the INSTAGRAM app secret on Use cases -> Customize ->
  API setup with Instagram login, next to Instagram app id 29543249735272114. Vercel
  now holds that one for Production and Preview (re-entered 2026-10-13; Landon pastes
  secrets, Claude prepares the form). The secret was also pasted into chat once;
  resetting it on the API setup page is optional (then update Vercel and redeploy).
- **Test data:** the "Instagram test" team, its two videos and the connection were
  removed by `node scripts/dev/instagram-live-test.mjs cleanup`; the two Reels stay on
  @landon_cope (delete them in the Instagram app if wanted). landon_cope remains an
  Instagram Tester of the app, useful for later tests.
- **Next, with Travis:** which Instagram account each real team uses (only
  Philippines has a handle on file), each lead logs in to it in a browser and taps
  Connect on their Review page; each account must be a public professional account
  and added as an Instagram Tester (App roles -> Roles -> Add People -> Instagram
  Tester, then accepted in Instagram under Apps and websites -> Tester invites; 50
  testers max unpublished). Then the first real approvals can be posted with one tap.
  Still open from 2026-10-03: Travis's answers (open questions 2 and 3), Travis as a
  second administrator of the Meta app (needs his Facebook account name), the app
  icon, the review criteria and AI-caption decisions.
- **Landon's Claude Code permissions (2026-10-13)**: he wants Bypass, not Auto. The
  VS Code extension refused browser clicks through the auto-mode classifier even with
  Bypass selected (an open bug, anthropics/claude-code #84390). Applied: global
  `permissions.defaultMode = bypassPermissions` plus `permissions.allow:
  ["mcp__claude-in-chrome"]`, VS Code `claudeCode.initialPermissionMode =
  bypassPermissions`, the zsh wrapper no longer passes `--permission-mode auto`, and a
  task-specific `autoMode.allow` sentence for the Meta/Instagram work in
  `~/.claude/settings.json`. A fresh session after a VS Code restart is the real test.
  The classifier also refuses "Credential Materialization" (reading a token off a
  page), which matches the rule that Landon pastes secrets and tokens himself.
- 2026-10-13: Landon sent Travis a Slack message covering the lead application, the
  one-tap posting, and the asks above (team Instagram accounts, leads, his Facebook
  name, the three decisions); waiting for his reply. Still true from 2026-10-03: test data (his declined lead application) stays on production; data rate
  8 Mbps is his call; iPhone share button and criteria checklist are offered, not
  requested; Search Console fix proposed, not built.
- **2026-10-15, Travis replied.** YES to AI-suggested captions, and he asked for an
  AI-suggested "video description" as well (an Instagram Reel has one text field, the
  caption, so one draft serves both; a separate description matters only for YouTube
  or Facebook later). And the first two real Connect attempts failed: a lead (Brady
  Gordon, made a Philippines lead on 2026-10-13 and signed in that day) "saw a screen
  that told him he didn't have access", and Travis got Instagram's own page
  instagram.com/oauth/authorize/third_party/error with "Insufficient Developer Role".
  Cause: the Meta app is unpublished, and Instagram's business login admits only
  accounts that hold a role on the app (Meta: Standard Access "is intended for apps
  that will only be used by people who have roles on them"); the only Instagram
  Tester listed is landon_cope. Not a fault in the site (the site never saw the
  request: Instagram stops it before the callback). Fix, per team account: add it as
  an Instagram Tester (App roles -> Roles -> Add People -> Instagram Tester, exact
  username), the account's owner accepts on instagram.com/accounts/manage_access in
  a browser (the Tester Invites tab; the phone app lacks it), then Connect from the
  Review page while logged in to it. The
  Review page now says this above the Connect buttons. Philippines' real account is
  @liwanag.ni.kristo (the seeded handle was misspelt; both fixed 2026-10-15); the
  other teams' usernames are still unknown, and so is which account Travis tried.
  No instagram_accounts row exists yet. Queue that day: 46 pending, 17 approved.

- **State at the end of 2026-10-15:** captions deployed from main (a4a2b2c and after);
  the cron runs every 2 minutes on production and works through the backlog, approved
  videos first. To watch it: `curl -H "authorization: Bearer $CRON_SECRET"
  https://assignedtolabor.org/api/cron/captions?dry=1` lists what the next run would
  take; `select caption_state, count(*) from videos group by 1` shows progress. Two
  dates to remember: the Claude promotional credit ends 2026-10-23 (buy credit or
  enable auto-reload before then), and ElevenLabs Starter resets its 1 h 31 m on the
  monthly renewal. Philippines' account @liwanag.ni.kristo is invited as a tester
  (Pending); once accepted, Brady or Christian can tap Connect on the Review page
  logged in to it. Still waiting on Travis: the other teams' Instagram usernames
  (then the tester invites, then Connect), his Facebook name for the Meta app, the
  review criteria. The Anthropic key was pasted into chat once (2026-10-15); rotating it is
  optional (platform.claude.com/settings/keys, then Vercel and .env.local).
- **2026-10-20, tester invites accepted:** four team accounts accepted (Philippines,
  Slovak, Taiwan, English); the French account was swapped to ensembleenchrist1 and
  is pending its acceptance; Spanish and Swahili have no account yet. The Slovak team
  exists now (no lead). NOTHING IS CONNECTED YET: the next step is each team's lead
  (or Travis as admin, from /admin) logging in to the team's Instagram in a browser
  and tapping Connect, which then shows Instagram's login and Allow. Caption backlog:
  done (59 done, 3 skipped). Landon's two mic-gain test clips (PR #5) have not been
  uploaded; the Claude API credit renews monthly with the Max plan (see Decisions). Landon
  sent Travis the per-team Connect instructions on 2026-10-20 (log in to the team's
  Instagram in a browser, tap Connect on /review or /admin, type the password, Allow);
  waiting for the first connection and the French acceptance. The working tree is on
  `main`; PR #5 lives on branch `mic-gain`.
- **2026-10-21, the first real posts.** Travis and the leads connected English,
  Philippines, Slovak and Taiwan on 2026-10-20 (rows in `instagram_accounts`, tokens
  to 2026-12-19). The English team's one-tap post went through in about two minutes
  (video e6f40f9e, 112 MB, 66 s, iPhone Chrome, `publish_attempts` 1). Brady's
  Philippines post (video 7c56ea96, two attempts) came back "Instagram could not use
  the file: ERROR": Instagram's container status was `ERROR` with the `status` field
  also just "ERROR", no code. The file is one of the frozen event recordings
  (2026-09-19, iPhone Safari 26.6.1, recorded in one piece before the slice fix): the
  picture track has 283 frames and ends at 10.5 s, the sound runs to 83.9 s, the
  last frame is held 73.4 s (ffprobe and `readPicture` agree), so Instagram's
  transcoder refuses it. Not a fault in the posting. Those recordings predate the
  on-device check, so the review page showed no warning and Brady could not know.
  Done the same day: (1) `node scripts/dev/picture-backfill.mjs --write` read every
  stored recording without a check (16, all from 2026-09-19) with the recorder's own
  reader over HTTP ranges and stored the result as `capture_meta.picture` (marked
  `audited`): 8 are frozen, 2 of them approved (7c56ea96 Philippines, 49cbbfff) and 6
  pending; the review page now shows its red line on all 8. (2) A frozen recording
  gets no one-tap button, a "This recording can't be posted" note instead, and the
  server refuses it before asking Instagram (`fileProblem` reads `capture_meta`), on
  the page, on Try again and in the cron. (3) A bare `ERROR` from Instagram is now
  reported as "could not process this file and gave no reason" with the freeze hint.
  (4) `mp4-tracks.ts` ignores a frame duration of 0xFFFFFFFF (a frame the writer never
  closed; it had made the English uploader's first clip read as "freezes 13.4s in,
  for 7158278.8s", 2^32/600; they retook it and the second clip was clean). (5) The
  publish cron takes `?only=<video ids>&area=<team id>` and the flow check uses it,
  because a local build reads the live database where real posts are now in flight
  (43 checks pass). The Philippines video's `publish_error` was set by hand to the
  frozen reason. Still to do by people: Brady (or an admin) marks 7c56ea96 not
  selected; the other 7 frozen event videos should be marked not selected too (their
  uploaders were emailed on 2026-09-20/21 to record again). While a local flow check
  runs, production's caption cron transcribes the test's 4 s clips (a few seconds of
  ElevenLabs time; harmless).
- **2026-10-28, a dead token.** The English team posted one Reel a day from 10-21 to
  10-26 (six, all one tap, `publish_attempts` 1). On 10-27 and 10-28 its posts failed
  with Instagram's "Error validating access token: The session has been invalidated
  because the user changed their password or Facebook has changed the session for
  security reasons (OAuthException code 190/0)": the stored token is dead (the lead
  changed the password, or Instagram reset the session), and "Try again" could never
  work. Fix the same day (45 checks): a code 190 at post time, at status time or at
  the refresh forgets the connection like a deauthorize (`forgetRejected` in
  `instagram-publish.ts`) and the page says "Instagram no longer accepts our
  connection to @…, connect the account again"; the Connect link is back on the
  review page and the team row. The lead reconnects on /review (Instagram accounts:
  Connect Instagram while logged in to @seek_this_jesus_, password, Allow) and taps
  Try again on the two videos (45f96777, 2bdc8532). Landon told Travis. If this
  recurs without a password change, Instagram is resetting the session itself
  (a security checkpoint on a new account posting daily), and the fix is the same.

- **2026-10-30, the dashboard, a security fix, and four dead tokens.** The two
  videos the dead token blocked were marked posted BY HAND on 2026-10-29 (it turned
  out on 10-31 that they were never posted at all; see the next bullet) and the
  English team is NOT reconnected (no `instagram_accounts` row). A read-only
  `/me` probe with each stored token then showed Philippines, Slovak and Taiwan dead
  too, all with the same code-190 "session invalidated (password changed or security)"
  message, all four connected on 2026-10-20 by Travis and the leads. Nothing in our
  code used those three tokens after 10-21 (the cron refresh only touches tokens
  within 10 days of expiry), so when they died is unknown; four at once points at the
  accounts' side (one phone or Accounts Center logging out everywhere, a password
  change, or an Instagram security sweep), not at a lead. Built the same day: the
  daily probe (`checkConnections`), the loss written on the team row and shown on the
  Review page and the dashboard, and the `instagram_lost` email to the leads (admins
  when the team has none). Deployed 17:25 UTC; the probe forgot the three dead
  connections at 17:26 and the sweep emailed five people at 17:30 (Rock Gray for
  Taiwan; Brady and Christian for Philippines; Landon and Travis for Slovak, which has
  no lead). English got no email (no row to probe, no loss record); its lead knows
  from Travis. As of 17:30 UTC NO team is connected; each lead reconnects on /review.
  Security: `update profiles set role = 'admin'` worked for any signed-in account
  (RLS update policy covered every column); proven in a rolled-back transaction,
  fixed with a trigger and pushed to main and production within the hour (b089f74).
  The dashboard shipped as PR #6: see "Dashboard" under Decisions for what it does,
  the Meta-app step that unlocks reach and views (`INSTAGRAM_INSIGHTS`), and the open
  wording question (the nav tab still says "My videos"; Travis asked for the tabs to
  stay as they are).
- **2026-10-31, two videos "posted" that never were, and Travis's answer.** Travis:
  he connected Philippines, Slovak and Taiwan from his own computer on 2026-10-20 and
  saw no "confirm it's you" prompt. That fits: the token lives in the login session
  it was made in, and a session opened in Utah on an account run from Manila,
  Bratislava or Taipei is what Instagram's security check, or the account's owner
  looking at "Where you're logged in", ends first. The English token died on its own
  (a password change or a reset). So the reconnects should be done by the person who
  runs each account, on their own device, and the account left logged in there. The
  two English videos (45f96777 Rebekah, 2bdc8532 Ty): Andrea opened them on 10-29 to
  post them; the connection had been forgotten on 10-28, so the page showed the manual
  flow with its primary "Mark as posted" button and no confirmation; she tapped it on
  both (21:53 UTC, no link pasted) and they became "posted" with no post behind them
  (`post_media_id` null, `publish_state` still `failed`). Two side effects: the notify
  sweep told Ty his video was posted (21:55 UTC), and the purge would have deleted
  both files on 11-05. Fixed the same day: (1) both rows moved back to approved by
  hand (posted fields, `publish_state`, `publish_error`, `uploader_notified_status`
  cleared; files intact); they sit on English's Ready to post tab, one tap each once
  the account is reconnected, and Ty then gets a correct email. (2) The posted card
  offers "Not actually posted? Move it back" (`unpostVideo` in `review/actions.ts`:
  leads of the team and admins, only while the file is still there, nothing on
  Instagram changes) and says "Marked as posted by hand" when there is no Instagram
  post id. (3) The by-hand button is now "I posted it myself" and asks "Is it live on
  Instagram already? This only records it here; it does not post anything." before
  marking. Flow check 70.
- **2026-11-01, Travis's five posting asks.** (1) captions on the video, (2) the
  description sent with the post, (3) hashtags at the bottom, and "maybe impossible":
  (4) a headline on the video, (5) a collaborator on the post. Checked against the
  real posts and Meta's docs (a research agent read the Instagram Platform reference
  and Help Center pages; copies under the session scratchpad only). **(2) and (3) were
  already true:** all six English Reels (10-21 to 10-26) carried the AI caption (365
  to 730 characters) and every one ends with a line of 3 to 6 hashtags; 61 of 61
  drafted captions have them (the prompt asks for hashtags on the last line). The API
  allows 2200 characters, 30 hashtags and 20 @mentions. **(5) built the same day** as
  "Collaborators" under the Instagram posting decision: Meta's container reference
  documents `collaborators` for Reels (a list of up to 3 usernames; the invitee
  accepts in the app and the Reel then shows on their profile), but whether it works
  under Instagram Login is UNCONFIRMED (the overview says that setup "cannot access
  ads or tagging"; the collaborator read endpoints are Facebook Login only): the first
  real post with an invite will tell, and a refusal shows Instagram's reason with a
  hint to clear the box. **(1) and (4) need the file changed:** the API has no
  parameter for captions, subtitles, text or stickers (the full parameter list was
  checked), and Instagram's own auto-captions are a viewer-side setting that may not
  cover Tagalog, Slovak or Swahili and is not documented for API posts. TESTED
  2026-11-01: on Landon's iPhone, with the app's Accessibility -> "Turn on closed
  captions" switched on (the app has no "Accessibility and translations" section,
  whatever the Help Center says), the English Reel DewGfhWFAHl showed no captions;
  on the web (Landon's Chrome, logged in as landon_cope) the player has no caption
  track and no CC control, the Reel's menu has no captions entry, and the web
  settings' Accessibility page holds only "Reduce motion". So viewers get no captions
  on our API-published Reels today. Untested: whether the account's owner can switch
  them on per Reel in the app (three dots -> "Manage closed captions"), which would
  still be viewer-dependent and English-centred. A prototype in
  the session scratchpad (`proto/burn.py`: ElevenLabs Scribe words with timestamps,
  cue images from PIL, ffmpeg overlay, no libass needed) burned captions and a
  headline into two real clips: Ty's 13 s Android clip in 0.7 s and Megan's 49 s
  iPhone clip (82 MB, 47 fps) in 2.7 s on an M5 Max, output 36 MB at crf 20 (so a
  posted file also shrinks, which helps the 300 MB limit). The captions sit below the
  mouth (box bottom at 75% of the height, above Instagram's own caption area), the
  headline above the head (top at 300 px, below the top 14% the UI covers). Samples
  copied to ~/Downloads/atl-captions-sample/. Vercel Pro can run it without a new
  server: functions up to 800 s, 4 GB / 2 vCPU, 250 MB bundle (5 GB in beta), with
  ffmpeg from the `ffmpeg-static` package; a 1-minute clip should take about a
  minute there. Landon then tested Instagram's own captions on his phone (the viewer
  switch on: none appeared on our Reel) and said "go": **the render step is BUILT**
  the same day, see "Captions drawn into the video" under Decisions. What the first
  real post will show: the time a real iPhone clip takes on Vercel's CPU (a minute per
  minute of video is the guess; the function allows 800 s), how the captions read on a
  phone, and whether Instagram accepts the re-encoded file (it should: plain H.264,
  AAC 128 kbps, faststart, no edit lists). If rendering misbehaves in production,
  `RENDER_DISABLED=1` in Vercel posts the originals as before. The approved backlog
  (30 videos) is being re-transcribed for word times and given headlines by the
  caption cron, three a run, about 30 minutes of this month's 91 at ElevenLabs.
  **PROVEN on production 2026-11-01 03:55 UTC** (PR #7, merge e99c8e9): the sweep run by
  hand for Ty's 13 s Android clip 2bdc8532 (`?only=`) timed its words (5 cues) and
  Claude's headline was "Sweeter than all that is sweet"; `POST /api/videos/<id>/render`
  with the cron secret then rendered it on Vercel in 28 s in all (probe, loudness
  measure, encode, upload; `render_meta.encodeMs` 28327), loudness -20.8 -> -16 LUFS,
  output 10.7 MB H.264 1080x1920 at 6.4 Mbps, AAC 135 kbps 48 kHz, faststart. Frames
  pulled back look as designed (sample in ~/Downloads/atl-captions-sample/
  ty-production-sample.png). So about two seconds of Vercel time per second of video
  on the plan's default 1 vCPU: a 3-minute clip would take 6 to 7 minutes, inside the
  800 s limit but slow; the dashboard's 4 GB / 2 vCPU setting would roughly halve it.
  That rendered file sits on Ty's row (`render_state` done) and is what the English
  lead's next one-tap post of it sends, no second render needed. **Seven real approved
  videos rendered on production with the final look (2026-11-01 04:25 to 04:40 UTC,
  commit e72a4c3):** Ty 13 s in 28 s, Mason 25 s in 75 s, Rebekah 33 s in 68 s, Lance
  34 s in 76 s, Megan 49 s in 139 s, Matt 77 s (a camera-app upload, so the rotation
  path) in 142 s, Michael (French) 89 s in 173 s: two to three seconds of Vercel time
  per second of video on 1 vCPU, outputs 10 to 45 MB. Their rendered files are stored
  and current, so their one-tap posts skip the render. Landon's phone pages: the
  seventeen style samples https://claude.ai/artifact/HfjNmgFwyYVHhFf29po47B and the
  real clips (ten-second excerpts and frames) https://claude.ai/artifact/N5Kv76aJ8KNRGU5X2gfEAy.
  **The first captioned Reel on Instagram, 2026-11-01 04:42 UTC:** a 13 s test clip
  (the Mac's voice over the logo on navy, made by `say` and ffmpeg; `node
  scripts/dev/instagram-live-test.mjs setup --file …`) on the "Instagram test" team,
  @landon_cope connected by Landon (the consent page only asked Allow this time, no
  password: the app was authorised before), the caption sweep run for it by hand
  (`?only=`: five cues, headline "This is a test post"), then one tap on the review
  page with the collaborator box set: render 11 s on Vercel (a plain picture encodes
  fast), container, published, https://www.instagram.com/reel/DfL5c4LjSB4/. Landon
  asked the same hour whether the captions should sit lower than 78%; his screenshot of
  this Reel on his iPhone 17 Pro Max settled it (see the look above): headline from 10%
  to 15%, captions from 78% to 82%, `RENDER_VERSION` 4, and a second test Reel with that
  placement, https://www.instagram.com/reel/DfL6qIEjjDd/ (04:52 UTC, no collaborator),
  for him to compare on the same screen: "That looks good." Both test Reels stay on
  @landon_cope until he deletes them in the app; the test team, its videos and the
  connection were removed (`instagram-live-test.mjs cleanup`, 05:00 UTC). **Pending
  after this (people and decisions, nothing to build):** the leads reconnect their
  teams' Instagram from their own devices (no team is connected; the first real
  captioned post is theirs); Travis declines the collaborator invite the test sent to
  @seek_this_jesus_ (or accepts and the test Reel shows on the English profile);
  Landon's call on 2 vCPU for the Vercel functions (renders take 2 to 3 s per second
  of video on 1 vCPU); the seven pre-rendered real clips render again at their next
  post (placement changed); optional: nudge the headline prompt toward the speaker's
  own words, since six videos from one event script all got "Carrying something
  heavy?". Landon said @landon_cope may be used for any and all testing. The test team and its connection stay for more tests until
  `instagram-live-test.mjs cleanup`; the Reel stays unless deleted in the app.
- **2026-11-12, Travis's "future feature request": referrals and baptism stories.**
  First the leftovers Landon asked about: both test Reels are still on @landon_cope
  (DfL5c4LjSB4, DfL6qIEjjDd), and the first still reads "seek_this_jesus_ was invited
  to be a collaborator but hasn't accepted yet" (neither accepted nor declined;
  deleting that Reel in the app withdraws the invite). The 2 vCPU setting: Landon
  said not now, maybe later.
  **What exists today** (read from the teams' Instagram bios and the public forms):
  every channel's bio links a Google Form run by **Gathering Israel**
  (gatheringisrael.org, an independent Utah 501(c)(3), support@gatheringisrael.org,
  "not owned, operated, sponsored, approved, or endorsed by" the Church), one form
  per channel, the documents named "Updated Holy Rebellion (English | Tagalog |
  Slovak | Chinese)": English forms.gle/fNAi2ubkzujWtALRA, Philippines
  forms.gle/89A9EPGH6bKd1XJB8, Slovak forms.gle/rtKDJiP5eiYPiyNr8, Taiwan
  forms.gle/wCA18347mqW12r9t7. The French account's bio has no link; Spanish and
  Swahili have no account. All four are the same 16 questions on 5 pages (interest;
  a readiness check: lessons before, topics, hopes, time, availability, language;
  WhatsApp or SMS; name, phone, street, city, country, a note, an acknowledgement;
  and a "Disqualified" page a No leads to), with consent to texts from Gathering
  Israel at the top. They follow each one up on WhatsApp and pass the confirmed ones
  to missionaries through the Church's own channels; their privacy page speaks of
  "CRM systems". So a count per channel already exists on their side (one response
  sheet per form); where they record what happened next (taught, baptized) is
  unknown, and their site describes no partner reporting.
  **Built and deployed**: see "Team pages and what the channel has led to" under
  Decisions. The four teams' pages are live with their forms:
  assignedtolabor.org/english, /philippines, /slovak, /taiwan (set by hand in the
  database on 2026-11-12 from the bio links; admins change them under Teams and leads).
  **NOT done, on purpose:** the bios still link forms.gle (a bio is its owner's to
  change, and Gathering Israel should hear first: their texting consent may be
  registered against the form's address); nothing a visitor types reaches us; nothing
  is synced automatically; no figures or stories have been entered for a real team.
  **Waiting on Travis** (Landon sent him the questions 2026-11-12): who at Gathering Israel
  to talk to; where they keep each channel's responses and what came of them (the
  forms' response sheets? a CRM?) and whether they will share counts per channel;
  whether Travis can see that data himself today; whether they are happy for their
  forms to show inside our pages and for the bios to point there; who writes the
  stories. The ways to sync are listed in the decision.
- **2026-11-12 later, the channel overview and the last three accounts.** Travis: "an
  overview of each channel" for admins (team members, followers, most recent post,
  posts in the last 7 days and the last month), and three accounts to add: Spanish
  @hasta.reconocerle, Swahili @yesu.ndiye.njia, and French changed to
  @ensemble_en_christ_. Done the same day: the overview (see "Every channel at a
  glance" under the Dashboard decision); each profile checked on instagram.com (all
  three exist and are new: 1, 2 and 0 posts); the handles set on the team rows; the
  three added as Instagram Testers on the Meta app from Landon's Chrome (one dialog
  takes several usernames; no password re-check), status Pending. The Spanish bio
  links a fifth Gathering Israel form (forms.gle/imFpy1mnBfrCgZnb7, "Reunirse con los
  misioneros", document "Updated Holy Rebellion (Spanish Mexico)"), so
  assignedtolabor.org/spanish is live with it; the Swahili and French bios have no
  form link yet. The old French invite, ensembleenchrist1, was never accepted and is
  still listed as Pending (left alone; remove it on the roles page if wanted).
  **Next, by people:** whoever runs each of the three accounts accepts the invite at
  instagram.com/accounts/manage_access (Tester Invites tab, in a browser, logged in to
  that account; the account must be a professional one), then a lead or an admin taps
  Connect on the Review or Admin page from that person's own device. Taiwan still has
  to reconnect (its row says "connection lost"). Spanish has 12 videos waiting for
  review and Swahili 4, with one and no people on the team. Landon sent Travis all of
  this the same evening (the overview, the accept-then-Connect steps, Taiwan, the
  waiting videos, and a request to start an "ASL" team waiting under Team requests
  since 2026-11-08).
  **Loose ends offered to Landon, none taken up yet:** deleting the two test Reels on
  @landon_cope (the first also withdraws the pending invite to @seek_this_jesus_);
  removing ensembleenchrist1 from the Meta app's roles; one stray 4 s test clip in the
  `videos` bucket from the 2026-10-15 captions check
  (`e68f6051-4197-49d8-94c3-fa02feb8a3bd/captions-1792081503653-2.mp4`); PR #5
  (`mic-gain`) still open.

- **2026-12-09, Travis's December list (everything is under Decisions; this is what is
  waiting on whom).** **A hole closed first:** the videos insert policy checked only the
  owner, so any session, an anonymous one included, could insert a row already approved
  and queued (or queue its own pending row by update) and the publish cron would have
  posted it to the team's Instagram; proven in a rolled-back transaction, no sign in the
  data that anyone ever did (every decided, queued or posted row has its reviewer, every
  file is in its owner's folder), fixed in the database within the hour and pushed
  (690b204). **Waiting on Travis:** (1) the AI lead's criteria (Claude's draft is on
  /admin under "What it checks each video against") and, after a few weeks of its
  answers next to the leads', whether it may ever post by itself; (2) his go on the
  parental-consent design (scoped, see Decisions) and a lawyer's eye on both releases;
  (3) the caption and headline fonts he offered to send; (4) whether board mentions
  should also reach a whole team at once. **Waiting on Gathering Israel** (Landon is in
  the WhatsApp chat with them since 2026-12-09; they agreed to share totals per channel
  and to write the baptism stories): one Google Sheet with a row per channel, shared by
  link, pasted on /admin under "Results from a shared sheet"; and their word on the
  forms showing inside assignedtolabor.org/<team> and the bios pointing there. **Still
  open from 11-12:** Taiwan reconnecting, the French and Swahili accounts accepting
  their tester invites and connecting, the "ASL" request under Team requests, the two
  test Reels on @landon_cope, ensembleenchrist1 on the Meta app's roles, one stray test
  clip in the bucket, PR #5.

- **2026-12-18, Travis's answers (everything built is under Decisions; this is what is
  waiting on whom).**
  - **Travis's lawyer friend** reads the terms and the parent release this week:
    assignedtolabor.org/terms and assignedtolabor.org/parent/release. Points for him
    that Claude decided alone: both releases name "Assigned To Labor (a project of The
    Holy Rebellion, a 501(c)(3) nonprofit based in Pleasant Grove, Utah)" as the party,
    taken from Travis's page; the record of a parent's yes is a typed name, the time,
    the release version, the IP address and the browser; a parent can take a yes back;
    whether a typed name is enough where the channels are (the EU's age of consent for
    data is 16 in Slovakia).
  - **Three channels to reconnect.** Instagram ended the connections of Spanish
    (12-15 23:20 UTC), Slovak and Philippines (12-16 19:20 UTC), each "password
    changed or session ended for security reasons"; English went at 12-15 22:25 and was
    reconnected the same day; Taiwan has been out since 11-07. Every lead was emailed
    at the time. The same thing happened on 10-27/30, so it is about monthly and hits
    the accounts together: a password change, "log out of all devices" in Accounts
    Center, or Instagram's own sweep. Nothing to build; Landon told Travis.
  - **Nine videos from the 2026-10-12 gathering show people who look under 18.** Two
    were found when the fonts work drew samples; the evening's double-check read every
    waiting, approved and posted video's AI recommendation and stored frame and found
    the rest (the AI lead says "person" on all nine, and the frames agree). **Approved,
    not posted (5, all English):** 0bc55a14 (a small child, 7 s), acda2731, d3c74403,
    0e6f73e1 ("Paisley"), aeb15a0e ("Brandon"). **Waiting (3):** 126a9f05 (a child,
    English), 81624de1 (English), f6855008 ("Ayva", Spanish). **Posted (1):** 6f82ead5
    ("Ayva", English, posted 2026-12-06, https://www.instagram.com/reel/Dgm5Z4oyJII/).
    The other 34 posted frames show nobody who plainly looks under 18, though only the
    leads know the people. Under the rule of this date: the two young children are
    marked not selected; a 13 to 17 year old needs a parent. Only Paisley can be asked
    through the site (an account with a confirmed address: move her video back to
    review, then "This person looks under 18"); the other six unposted ones came from
    signed-out phones nobody can write to, so holding them only withdraws them after 14
    days, and "not selected, record again" is the honest route. The posted Reel is the
    English leads' and Travis's call (take it down in the Instagram app, or keep it
    with the parent's word). Nothing was changed by Claude. Told Travis.
  - **Test emails reached Travis.** He and Landon each got three "new videos to review"
    emails on 12-18 (10:25, 11:00 and 15:45 UTC) and two on 11-01 for test clips that
    were deleted minutes later: the Instagram flow check and the captions check put
    pending videos on a test team with no lead and never marked them as told, so
    production's notify sweep told the admins. Both scripts (and
    `instagram-live-test.mjs`) now stamp `managers_notified_at`. Any new check that
    inserts a video must do the same, and give its team a throwaway lead.
  - **The first real post with the new headline** is the English team's next one-tap
    post: how it reads on a phone. Rebekah's 110 s clip 931196bf is rendered and
    waiting: "Try again" on its review page posts it (see the render that ran out of
    time, under Decisions).
  - **Not exercised by a person yet:** an upload through the real captcha now that the
    database wants a birth date. As of the evening of 12-18 NOBODY had uploaded since
    the rule went live (the last real upload was 12-15; no birth date had ever been
    declared on production). What a script can prove is proven: `node
    scripts/dev/first-upload-check.mjs` walks a visitor with NO session through the
    real pages against the live database, for an adult and a 16-year-old (the session
    is made at "Send it in", then the birth date, then the file, then the row; 30
    checks). What it cannot: the Turnstile widget itself, which gates "Send it in" for
    everyone on production and whose code was not touched. Also not exercised: a parent
    email opened in a real mail client; an invite link opened from a real phone through
    Google.
  - **By people, whenever:** the link in each Instagram bio changed to
    assignedtolabor.org/<team> (Travis's go; Gathering Israel not heard on it); licences
    if Travis wants the exact fonts; Gathering Israel's sheet of totals; and the loose
    ends of 11-12 and 12-09 (the French and Swahili tester invites, the two test Reels
    on @landon_cope, ensembleenchrist1 on the Meta app's roles, one stray test clip,
    PR #5). The "ASL" request under Team requests was declined on 12-15 by an admin
    (his page lists ASL as "team forming").
  - **How the day was worked, for next time:** three streams at once, the main session
    and two background copies of it, each in its own git worktree with its own port and
    its own migration timestamps, forbidden from editing CLAUDE.md and from each
    other's files; migrations applied with psql plus `supabase migration repair`
    because `db push` refuses when another branch's migration is already applied. It
    worked: one small merge conflict set. Two traps: the Mac sleeps at night and a
    browser check then dies with a launch timeout or "fetch failed" (run long checks
    under `caffeinate -dimsu`), and zsh does not split an unquoted variable, so
    `env $E npx next build` sets ONE variable and the build runs without the mock
    settings (export them in a subshell instead). Three more from the evening: the
    Instagram flow check on a build that points ElevenLabs at the captions mock fails
    three checks unless the mock is first told `curl
    'http://127.0.0.1:3997/__config?stt=empty&keep=1'` (its header says so); a rule
    check that inserts a video "as the server" must clear the JWT claims as well as the
    role, or the insert guard sees the last impersonated user and now wants a birth
    date; and when editing files from a script, JavaScript's `String.replace` reads
    `` $` ``, `$'` and `$&` in the REPLACEMENT as patterns (it tripled a file): pass a
    function, or use the Edit tool.
    And `caffeinate -dimsu` does not hold off the sleep of a closed lid: the dashboard
    check against production sat for an hour mid-run that evening with its test team
    live (it finished and cleaned up when the Mac woke; nobody real was emailed).
  - **The evening's fixes on production** (commit bca2846, deployed 18:10 UTC): pages
    and every cron's dry run clean, `dashboard-check.mjs` against assignedtolabor.org
    50 of 50 (the 51st needs a local build), both migrations applied before the deploy
    (they are compatible with the code that was live). The day's checks sent 107
    emails to Resend's test inbox and 6 to real addresses (the admins' test digests
    above); all 113 were delivered, so the free plan's 100 a day did not bite, whether
    or not test-inbox mail counts toward it.
  - **An independent read pays for itself.** The evening's two reviewers (fresh agents
    given the files and the rules, not the author's conclusions, told to report only
    defects they could trace) each found a real one in code that 400 checks had passed:
    the checks proved what the author thought of. Worth doing before telling anyone a
    security-sensitive feature is done.

### After the 2026-09-19 event (do these, then delete this list)

- iPhone data rate, measured 2026-10-03 and reported to Landon; HIS CALL, do not change
  it unasked. Every device has been asked for 8 Mbps since 2026-09-21 (his decision).
  Asked for 8, iPhones write 12.8 to 14.9 Mbps, 13.9 on average over 17 recordings
  (they wrote 8.7 when asked for 5). That is about 100 MB a minute: an 85 s clip was
  132 to 143 MB, and a 3-minute one would be ~300 MB, at Instagram's 300 MB API limit
  and slow on a phone network. Android honours the figure (7.5 to 8.1 Mbps, ~56 MB a
  minute). Asking iPhones for 5 again would give the ~8 he wanted.
- Try `?rec=camera` (direct camera recording, see below) on a real iPhone and a cheap
  Android; if upright and smooth, consider making it the default for portrait frames.
- Still open with Travis: Brady Gordon's email (Philippines lead), whether
  holyrebellionph@gmail.com stays a lead, Instagram handles for the four new teams.

## Account setup (one-time, needs dashboard access)

1. Supabase DONE 2026-09-10: project `assignedtolabor` (renamed from a typo 2026-09-11), ref `zyqualxehxopcvkqdjlo`,
   org `landoncope.dev`, region us-east-1, Free plan. Anonymous sign-ins on, Email +
   Google providers on, site URL `https://assignedtolabor.org`. Redirect allow list
   uses `/**` globs: `http://localhost:3000/**`, `https://assignedtolabor.org/**`,
   `https://assignedtolabor.vercel.app/**`,
   `https://assignedtolabor-*-assignedtolabor.vercel.app/**` (a bare `/auth/callback`
   entry does NOT match once `?next=` is appended; that bit us once). Migrations pushed via
   `supabase db push --db-url` (pooler host `aws-0-us-east-1.pooler.supabase.com`,
   user `postgres.zyqualxehxopcvkqdjlo`; password in Landon's `.env.local`).
2. Vercel DONE 2026-09-10: Travis's team was renamed **`assignedtolabor`** (Pro).
   Project `assignedtolabor` is connected to GitHub with production from `main` and
   previews per PR. Env vars set for Production + Preview (the five in `.env.example`).
   Domains: `assignedtolabor.org` = production; `www.assignedtolabor.org`,
   `assignedtolabor.com`, `www.assignedtolabor.com` = 308 redirect to the .org apex.
   Landon's Chrome Vercel login (`landoncope`) is on the team; the local Vercel CLI
   login (`landon-5551`) is NOT, so Vercel changes go through the dashboard.
   `SUPABASE_SERVICE_ROLE_KEY` and `CRON_SECRET` are stored as readable "Config"
   values and Vercel flags them "Needs Attention"; converting to Secret requires
   typing a new value, which Claude does not do. `RESEND_API_KEY` is a Secret.
3. Google Cloud DONE 2026-09-10: project `assigned-to-labor-508202`, OAuth consent
   published to production (External), web client "Supabase Auth" with redirect
   `https://zyqualxehxopcvkqdjlo.supabase.co/auth/v1/callback` and, since 2026-09-17,
   `https://api.assignedtolabor.org/auth/v1/callback` too. Branding links to
   `/privacy` and `/terms` on assignedtolabor.org (pages exist in the app). The
   consent screen showed the callback DOMAIN (the supabase.co address a tester
   flagged, then api.assignedtolabor.org) until brand verification. Brand
   verification (Google Auth Platform -> Branding -> Verify branding, then Publish
   branding) passed and was published 2026-09-17: the consent screen now shows
   "Assigned To Labor". Google's check was automated and took minutes, not days. Its
   one prerequisite was Search Console ownership of the home page: the URL-prefix
   property `https://assignedtolabor.org/` is verified for landoncope@gmail.com by
   the meta tag in `src/app/layout.tsx` (`metadata.verification.google`; keep it).
   A Domain property via DNS was attempted first but Namecheap's session had expired
   mid-way and "Failed to save record" was the only symptom; the CNAME/TXT it wanted
   were never saved and are not needed.
4. Namecheap DONE 2026-09-10 (Namecheap BasicDNS, both domains): `A @ 216.150.1.1`
   and `CNAME www 8a4deef4ce3f28c8.vercel-dns-016.com`. The default parking records
   were removed. Namecheap's locked SPF TXT record remains (harmless).
5. Supabase custom domain DONE 2026-09-17 (tester Braydon: the Google consent screen
   named zyqualxehxopcvkqdjlo.supabase.co): add-on "Custom Domain" ($10/month),
   `api.assignedtolabor.org` with `CNAME api -> zyqualxehxopcvkqdjlo.supabase.co` and
   `TXT _acme-challenge.api` at Namecheap (verification took ~15 minutes after the
   records were public; Supabase's resolver had cached the miss). Active and serving:
   REST/Auth/Storage answer on both hostnames; the app uses the custom one
   (`NEXT_PUBLIC_SUPABASE_URL=https://api.assignedtolabor.org` in Vercel and
   `.env.local`). Switching the URL changed the auth cookie name (@supabase/ssr derives
   it from the hostname), so everyone was signed out once. Delete the CNAME and the
   domain stops; the supabase.co hostname keeps working regardless.
6. Event readiness (2026-09-18, before a talk where ~100 people record at once on one
   venue network; all dashboard settings, none in the repo):
   - Supabase Auth -> Rate Limits were the defaults, which are PER IP ADDRESS and a
     room shares one: anonymous sign-ins 30/h -> 1000/h, emails 30/h -> 300/h, token
     verifications and sign-ups/sign-ins 30 -> 150 per 5 min. Turnstile stays the abuse
     control. Lower them again only if abuse shows up.
   - Storage -> Settings -> Global file size limit was 50 MB (the bucket's own 500 MB
     cap does not override it); now 500 MB. Found with
     `node scripts/dev/big-upload-check.mjs` (60 MB and 120 MB bodies through the
     custom domain; 400 "EntityTooLarge" before, 200 after). The spend cap is still on.
   - Compute is the Pro default and the database is 12 MB; nothing to scale.
   - `scripts/dev/event-watch.sh [seconds]` is a read-only live view for the day:
     uploads per 15 min/hour, by team, recorder health (avg fps, stalls, camera zoom),
     devices, sign-ins, typed-but-unconfirmed emails, waiting team requests.
   - Emergency levers, in order: people record with their own camera app and use
     "Upload a video I already have"; captcha off in Auth -> Attack Protection if
     submits fail on captcha; Auth -> Rate Limits if errors mention a rate limit.
   - Resend: Landon upgraded to Pro on 2026-09-18 for the event and moved back to the
     free plan on 2026-09-21. The free tier is 100 emails a day, and auth emails share
     it with the notification digests; event day sent about 45 in all. Upgrade again
     before any event of that size or larger.
7. Seed data lives in `supabase/seeds/` (applied by hand with psql, re-runnable).
   Philippines / Tagalog with Instagram `liwanag.ni.kristo` (seeded misspelt as
   `Liwinag.ni.kristo`; corrected in the seed and the row 2026-10-15 after checking the
   real profile, 1.4k followers) and manager invite
   `holyrebellionph@gmail.com` were seeded 2026-09-10. English, Spanish, French and
   Swahili (language-only teams, no leads yet) were seeded 2026-09-17 at Travis's
   request for the Saturday event; their leads apply from the Teams page.
8. Meta app DONE 2026-10-13, from Landon's personal Facebook account (Claude drove the
   dashboard in his Chrome with his explicit permission; he typed the password re-check
   himself): app "Assigned To Labor", app id 1447625173912481, unpublished (Development
   mode), contact email landoncope@gmail.com, no business portfolio connected. Created
   with the use case "Manage messaging & content on Instagram" (Meta now flags the old
   "Other" / Business route as going away). Use cases -> Customize -> Permissions and
   features: instagram_business_basic and instagram_business_content_publish, both
   "Ready for testing"; nothing else added (the page's "Add all required permissions"
   would also add the messaging ones, which we do not need). "API setup with Instagram
   login" shows the Instagram product's OWN id and secret (Instagram app name "Assigned
   To Labor-IG", Instagram app id 29543249735272114); those, not the Meta app id, are
   what the OAuth and token calls use: env `INSTAGRAM_APP_ID` / `INSTAGRAM_APP_SECRET`
   (Landon pastes the secret into Vercel and .env.local). Business login redirect URL:
   https://assignedtolabor.org/api/instagram/callback (Meta wants HTTPS, so the
   callback is tested on production or a preview deploy, not localhost). App settings
   -> Basic (saved 2026-10-13): app domain assignedtolabor.org, privacy and terms URLs
   on the site, user data deletion = instructions URL https://assignedtolabor.org/privacy
   (the page names the Instagram connection data and how to ask for deletion), category
   Community & government, no icon yet. Business login settings (section 4 of "API
   setup with Instagram login"), saved 2026-10-13: OAuth redirect URI as above,
   deauthorize callback https://assignedtolabor.org/api/instagram/deauthorize, data
   deletion request https://assignedtolabor.org/api/instagram/data-deletion (both
   routes live since PR #4). Instagram Testers: landon_cope (Landon's own account,
   invited and accepted 2026-10-13, switched to a Creator account that day). The
   dashboard's "Generate access tokens" also produced a token for it (shown once; not
   stored anywhere by Claude). Instagram Testers added since: liwanag.ni.kristo
   (Philippines, added 2026-10-15 on Landon's say-so, status Pending until whoever
   runs that account accepts it; no password re-check was asked). **Where the invite
   is accepted (verified 2026-10-16 on landon_cope):** on the WEB,
   https://www.instagram.com/accounts/manage_access/ (Settings -> App website
   permissions -> Apps and websites) has four tabs, Active / Expired / Removed /
   Tester Invites. The phone app's "Apps and websites" screen has only the first
   three, which is where Travis looked (screen recording, 2026-10-16). So the
   account's owner opens that address in a browser (the phone's browser is fine),
   logged in to the team account, and accepts under Tester Invites.
   **Testers added 2026-10-16** from the handles Travis sent (each profile checked on
   instagram.com first; all registered, all Pending): `seek_this_jesus_` (English,
   "Seek This Jesus", new, 0 posts), `on_es_avec_jesus` (French; the profile is
   "Kwame Yao Yapo", West African flags in the bio), `_a_new_beginning` (Taiwan /
   Mandarin, display name 新的開始; Travis pasted it with spaces, "_a _new _beginning",
   the real username has none), `milosrdenstvo.vasho.vykupitela` (Travis called it the
   Russian page; the name is Slovak, "mercy of your redeemer"; NO such team exists in
   the app yet, an admin creates it or a lead applies). These three handles are now on
   the team rows (`areas.instagram_handle`); Spanish and Swahili still have none.
   Whether each is a professional account is unknown; Instagram refuses a personal
   one at Connect with its own message.
   **Added 2026-10-30 for the dashboard** (Claude in Landon's Chrome, no password
   re-check asked): the permission `instagram_business_manage_insights` (Use cases ->
   Customize -> Permissions and features -> Add; now "Ready for testing" like the
   other two), then `INSTAGRAM_INSIGHTS=1` in Vercel (Config, Production and Preview)
   and a deploy. Each team grants it at its next Connect; see Dashboard under Decisions.
   **2026-10-20:** Travis confirmed the Slovak channel and the Chinese username, and
   said every account had accepted. The roles page agreed for liwanag.ni.kristo,
   milosrdenstvo.vasho.vykupitela, _a_new_beginning and seek_this_jesus_ (no Pending
   badge). The French entry had changed hands: on_es_avec_jesus was gone and
   `ensembleenchrist1` ("Ensemble en Christ", a French community account, 2 posts) was
   listed, Pending; only Landon can edit the roles, so he swapped it. The French team
   row now carries ensembleenchrist1. A **Slovak team** was created the same day
   (name Slovak, language Slovak, handle milosrdenstvo.vasho.vykupitela, sort_order
   60, no lead yet). Spanish and Swahili: Travis is still working on them. Still to do: Travis as a second
   administrator, the app icon, and the other five teams' accounts as testers.
   **2026-11-12:** Travis sent the last three. Added as Instagram Testers (Pending):
   `hasta.reconocerle` (Spanish), `yesu.ndiye.njia` (Swahili), `ensemble_en_christ_`
   (French, replacing ensembleenchrist1, which never accepted and is still listed).
   The Add People dialog takes several usernames at once; pick each from the
   suggestions, which list look-alikes (ensemble_en_christ without the underscore is
   someone else). All seven teams now have an account on file and a tester entry.
9. ElevenLabs and the Claude API DONE 2026-10-15 (Claude drove the pages in Landon's
   Chrome; Landon paid and pasted): ElevenLabs account of Landon's, upgraded Free ->
   Starter (monthly, $6, first month $1; Speech to Text 1 h 31 m a month, extra API
   hours only from Creator up), API key "Assigned To Labor (speech to text)" restricted
   to Speech to Text, never expires, no usage cap (Developers -> API Keys). Claude API
   key from platform.claude.com/settings/keys (Landon's account). Both are in Vercel
   (Production + Preview, Secret) as `ELEVENLABS_API_KEY` and `ANTHROPIC_API_KEY`,
   and in Landon's .env.local for the local live check. The browser tools refuse to
   act on Stripe checkout and on the Claude Platform pages, so those steps are his.

## What this is

Assigned To Labor is a standalone web service for spreading faith-promoting videos
about The Church of Jesus Christ of Latter-day Saints. Members of the public record or
upload short videos; **managers** who are responsible for a geographic area (possibly
area + language) review the videos in a queue; approved videos are shared to social
media. Travis is the product owner. Landon pays for hosting.

In Travis's prototype it was one piece of a larger site ("The Holy Rebellion" /
"WagePeace" at theholyrebellion.org):

- An **anonymous "Quick Upload"** flow: a visitor scans a QR code, is guided through a
  3-step script builder (hook / body / call-to-action), records a short testimony video
  in the browser with a teleprompter (multi-clip, merged client-side with ffmpeg.wasm),
  and submits it with no account. Videos land in an admin review queue.
- A **member dashboard** behind login: my videos, teams ("channels") with managers who
  review/route content, team chat, gamified progress (XP, streaks, badges, weekly goals,
  reflections journal), an AI script assistant, admin review of videos and roles.
- A **native iOS/Android shell** (Capacitor) that just loads the live website in a
  WebView. It is on TestFlight as build 1.0. Bundle id `org.theholyrebellion.assignedtolabor`.

The prototype's own docs are vendored verbatim in `docs/prototype-handoff/` (written by
Travis's AI session on 2026-09-04), and the reusable source files are in
`docs/prototype-handoff/source/` (received 2026-09-09). Read `README.md`, `ARCHITECTURE.md`, and
`FEATURE-MAP.md` there for the full picture. They describe the prototype, not this repo.

## The prototype (what exists today)

- **Code:** received 2026-09-09 as `~/Downloads/wagepeace-source.zip` (8 MB, no
  secrets beyond the public anon key). Originals live on Travis's Mac at
  `~/Documents/wagepeace`. Next.js 15 App Router, React 19, TypeScript,
  inline-style React components (no Tailwind except the account page), Supabase JS.
- **Hosting:** Vercel project `wagepeace`, team `travislish-8017s-projects`, deployed by
  `vercel --prod` from Travis's laptop. No staging, no CI. That team is the one renamed
  `assignedtolabor` on 2026-09-10, so the old `wagepeace` project sat next to ours.
  **2026-10-12: theholyrebellion.org left our team.** Travis's Claude session made a
  NEW `wagepeace` project in a new scope of his ("travislish-8017's projects",
  `wagepeace-iota.vercel.app`) and claimed the domain with `_vercel` TXT records at
  DreamHost; Vercel emailed Landon "Domain ownership changed". Verified the same day:
  www.theholyrebellion.org serves that new project's deployment, and the old project
  (still in our team, `wagepeace.vercel.app`) serves an older build with no domain.
  The old project is an orphan: it still holds Travis's secrets (Anthropic key, Meta
  app id/secret, the old Supabase service-role key) and possibly a cron. Claude did
  not touch it; deleting it is Landon's/Travis's call once the new project has what
  it needs. **2026-10-28:** theholyrebellion.org/wagepeace/login (the prototype's
  login box, still its own email/password form) was still sending people to the old
  dashboard. Travis asked for a prompt for HIS Claude Code session; Landon sent one
  that redirects /wagepeace/login to https://assignedtolabor.org/login (next.config
  redirect, nav links, middleware's unauthenticated bounce) and leaves the rest of
  the prototype alone. Once he runs it, sign-ins arrive at our /login from that site
  and the TestFlight shell (server.url = that login page) lands on our site too.
- **Data:** Supabase project `wagepeace`, ref `rmiwnhvabqhhcsixyvao`, us-west-2, PG17.
  Postgres + Auth (email/password, Google OAuth, anonymous sign-ins) + Storage (private
  `videos` bucket served via signed URLs, public `avatars` bucket). Schema was applied
  by pasting SQL into the dashboard; SQL files supposedly live in `supabase/` in his tree.
- **Access:** Travis is inviting `landoncope@gmail.com` as owner on Vercel and Supabase.
  The local Vercel CLI is logged in as a different account (`landon-5551`, team
  `drafted-commerce`) and cannot see Travis's team; log in with the gmail account or use
  the web dashboards. The `supabase` CLI is not installed.
- **Verdict so far:** treat the prototype as a spec and a source of reusable pieces (the
  recorder, the upload pipeline, the quick-upload script flow, the Supabase schema), not
  as a codebase to inherit wholesale. It bundles an unrelated ministry site, has no
  version control, and deploys straight to prod. Final call after we get the code and
  the MVP scope.

## Domains

- `assignedtolabor.org` is the **primary** domain.
- `assignedtolabor.com` **redirects** to the .org (301, preserve path).
- Both registered at Namecheap by Landon. DNS: point nameservers at DigitalOcean if we
  host there (matches Landon's other apps), otherwise Namecheap DNS with records.

## Landon's environment and conventions

- Node via asdf; `.tool-versions` pins `nodejs 24.16.0`. In non-interactive shells run
  `export ASDF_NODEJS_VERSION=24.16.0` first or node/npm/vercel will not resolve.
- Preferred hosting: **DigitalOcean App Platform** (doctl account `landoncope@gmail.com`,
  team `landoncope.dev`). Reference spec: `../landoncope.dev/.do/app.yaml` (Next.js,
  `npm run build` / `npm start`, GitHub deploy-on-push from `main`, managed Postgres,
  DO-managed domains). Vercel is acceptable if Supabase stays.
- Sibling Next.js project for conventions: `../landoncope.dev` (Next.js + Drizzle + pg +
  Tailwind v4, migrations run at container start via `scripts/migrate.mjs`).
- GitHub: `landoncope/assignedtolabor`, `gh` authenticated. `main` deploys to
  production; Landon has said merges need no sign-off, so small fixes go straight to
  `main` and larger work goes through a PR.
- Claude in Chrome: the registry can show the Mac Mini's browser (it runs the
  drafted-advertising Rails app on :3000). Verify with `http://127.0.0.1:3000` before
  trusting a tab; only this MacBook's Chrome reaches this machine's dev server.
- `psql` 17 available locally. No Docker.
- Commits end with `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>` (the model
  doing the work; it was 5.1 until 2026-11-12).

## Decisions (2026-09-04, confirmed by Landon unless marked proposed)

- **Standalone product** on assignedtolabor.org. Fresh codebase in this repo; the
  prototype is a spec and a parts bin, not a base.
- **MVP scope:** anonymous quick upload (QR + script builder + in-browser recorder),
  accounts with "my videos", areas with managers and a review queue, admin (roles,
  areas, review), social media sharing of approved videos. **Out:** gamification,
  native app, AI fact-checker. AI script drafting is a post-MVP nice-to-have; the
  template-based script builder (hook / body / CTA) is in.
- **Supabase** for Postgres, Auth, and video Storage. A NEW Supabase project named
  `assignedtolabor` in **Landon's own Supabase account** (Landon lacked permission to
  create projects in Travis's org, and Landon pays anyway). Free tier to start; expect
  to move to Pro ($25/mo) because Free caps uploads at 50 MB and pauses idle projects.
  Invite Travis as a read-only org member later. Storage sits behind one small module
  so it can move to an S3-compatible bucket if egress cost grows. Original video files
  are purged ~7 days after posting or rejection; metadata stays. The site never serves
  videos publicly; social media is the only outlet.
- **Hosting:** Vercel, a NEW project `assignedtolabor` in Travis's team, connected to
  GitHub `landoncope/assignedtolabor` with production deploys from `main` and preview
  deploys per PR. Never `vercel --prod` from a laptop. Uploads go browser-to-Supabase
  directly, so the app server stays small. Check which Vercel plan the team is on;
  Hobby forbids team members, so the invite implies Pro billing.
- **Stack:** Next.js (App Router) + TypeScript + Tailwind v4, supabase-js
  with generated DB types, RLS as the authorization layer, Supabase CLI migrations in
  `supabase/migrations/`. Playwright for the handful of end-to-end flows that matter
  (quick upload, review, role gating).
- **Vocabulary (2026-09-17):** the UI says **team** and **team lead** everywhere
  (Travis's words); the schema keeps `areas`, `area_managers`, `manager_invites`.
  Members of a team are `area_members`.
- **Areas:** an admin-defined name plus a language, no geo logic in the app. Travis's
  examples (2026-09-09): "Philippines / Tagalog", "West Africa / French",
  "East Africa / Swahili"; some future areas are language-only ("Spanish",
  "English"). A manager can be assigned to several areas. Uploaders pick their area
  from a list; "not sure" routes to the admin queue.
- **Social accounts:** each area (Travis calls them teams) has its own accounts.
  **Instagram first.** The area record stores the Instagram handle; posting is manual
  (assisted) for the MVP.
- **First admins:** Landon Cope (landoncope@gmail.com) and Travis Lish
  (travis.lish@gmail.com). Seed them in a migration or the first-run setup.
- **Auth:** Google sign-in + email magic link for everyone; no passwords.
  Anonymous Supabase sessions for quick upload, upgradeable to a real account. Managers
  and admins are promoted by an admin, never self-signup.
- **Social posting (two phases):** Phase 1 "assisted posting": approved videos
  land in a ready-to-post queue with the file, caption, and hashtags; a human posts from
  the platform app and marks it posted. Phase 2: automate Meta (Instagram/Facebook
  Reels) and YouTube Shorts via their APIs once app review and quota increases are
  granted. Both platforms require reviews that take weeks and cap posts per day, so
  automation cannot gate the MVP.

- **Team lead application (2026-10-03, Travis):** a public page, `/lead`, where a
  first-time visitor applies to lead a team with no account. Part 1 is a form: name,
  email, phone, the language the channel will speak, the audience or location they
  want to reach, why. An email then carries part 2, a short video on why they would
  like to lead; its link is what creates and confirms the account. Admins review
  answers plus video under Team requests and approve the person onto an existing team
  or a new one. Travis's reason: "we'll get more qualified leads if I can have them
  jump straight into that application". Claude's additions, flagged to Landon: a name
  field; one team per language still holds (a new team is refused when the language
  is covered; "audience or location" is information for the admin, not a team
  boundary); the older, lighter routes to lead (the "I'd like to lead this team" tick
  on a join request, "Start a team") still exist until Travis says to retire them.
- **Instagram posting from the site (built 2026-10-13, Travis's one-tap request).**
  Migration `20261013120000_instagram_publish.sql`. Code: `src/lib/instagram.ts` (the
  Instagram API with Instagram Login: authorize URL, code exchange, long-lived token
  and refresh, /me, Reel container, status, publish, permalink, signed_request parsing;
  every base URL overridable with `INSTAGRAM_AUTHORIZE_BASE`, `INSTAGRAM_OAUTH_BASE`,
  `INSTAGRAM_GRAPH_BASE` for the mock), `src/lib/instagram-publish.ts` (the state
  machine, service role), `src/components/InstagramConnections.tsx` (connect and
  disconnect per team, on /review for leads and /admin for admins).
  - Connection: `instagram_accounts`, one row per team, holds the long-lived token (60
    days; the publish cron refreshes it 10 days before expiry). RLS on with NO policies,
    so a browser session can never read a token; the server uses the service role after
    checking the viewer. The team row carries the public part (`areas.instagram_user_id`,
    `instagram_connected_at`, and `instagram_handle` set to the real username). Flow:
    `/api/instagram/connect?area=&back=` (a lead of that team or an admin, logged in to
    the team's Instagram in that browser) sets a nonce cookie and sends them to
    Instagram's dialog; `/api/instagram/callback` checks nonce and viewer, trades the
    code for a short then a long-lived token, reads /me, stores it, and returns to
    `back` with `?instagram_connected=<username>` or `?instagram_error=<why>` (read by
    `instagramNotice()` on /review and /admin). Scopes `instagram_business_basic` and
    `instagram_business_content_publish`; a grant missing one is refused.
    Seen live 2026-10-13: Instagram's business login ALWAYS shows its login form first
    (`force_authentication`), even when the browser is logged in to the account, so
    connecting means typing the team account's password once; the `force_reauth`
    parameter was dropped as it changed nothing. Claude never types that password.
  - Posting: `videos.publish_state` queued -> processing -> published | failed, with
    `publish_container_id`, `publish_error`, `post_caption` (what was sent; the script
    by default, editable in a box before the tap), `post_media_id`, `publish_attempts`.
    The server action `postToInstagram(videoId, caption)` approves a pending video (same
    reviewer fields as Approve), queues it and calls `startPublish`: a 6-hour signed
    Storage URL and one `POST /me/media` (REELS, share_to_feed) create the container;
    Instagram fetches the file itself, so nothing large passes through Vercel. The page
    then polls `/api/videos/[id]/publish-status` every 4 s (leads of that team only);
    `advancePublish` checks the container and, on FINISHED, calls `media_publish`, reads
    the permalink and sets `status = 'posted'`, `post_url`, `posted_by` = the lead who
    tapped. `/api/cron/publish` (every 2 minutes, `CRON_SECRET`) does the same for posts
    whose lead left the page, and refreshes tokens; `?dry=1` reports only;
    `?only=<video ids>&area=<team id>` (2026-10-21) scopes a run to those rows, for
    tests on a local build, which reads the live database (either parameter makes
    the run scoped, and a missing one then means none). A failure
    (file refused, etc.) leaves the video approved with the reason on
    the page, a "Try again" button and the manual download-and-paste flow underneath.
    A token Instagram rejects (OAuthException code 190, since 2026-10-28) instead
    forgets the connection like a deauthorize and says to connect the account again,
    because no retry can succeed; the same at the cron's refresh.
    Pre-checks before asking Instagram: file present, at most 300 MB, 3 s to 15 min,
    and (2026-10-21) no frozen picture in `capture_meta.picture`, which also removes
    the one-tap button from the page.
    **Connection health (2026-10-30):** `checkConnections` in the publish cron probes
    each connection with one `/me` call once a day (`instagram_accounts.checked_at`),
    skipping connections or probes younger than a day (a test build's mock connection
    lives for minutes; production must never send its token to the real Instagram).
    Wherever a token is rejected (code 190: a post, a status check, the refresh, the
    probe, a dashboard stats fetch), `forgetRejected` removes the connection and writes
    `areas.instagram_lost_at` / `instagram_lost_reason`; the Review page's account row
    and the dashboard's team card show the reason, and the notify sweep (section 9)
    emails the team's leads once (`instagram_lost`, admins when the team has no lead;
    `instagram_lost_notified_at`). The next Connect clears all three columns.
    Migration `20261030150000_instagram_health.sql`.
    Without a connected account the review page shows the manual flow as before plus
    a link to connect.
    **Collaborators (2026-11-01, Travis):** migration `20261101120000_collaborators.sql`
    adds `areas.instagram_collaborators text[]` (the team's usual invitees, set per team
    under Instagram accounts on /review and /admin by its leads and admins,
    `setInstagramCollaborators`) and `videos.post_collaborators text[]` (what the post
    was sent with). The one-tap box has a "Collaborators" field prefilled with the
    team's usual (`@a, @b`, up to 3; `parseCollaborators` in `instagram.ts` strips the
    @, lower-cases, de-duplicates and refuses anything that is not letters, digits,
    periods and underscores up to 30); `createReelContainer` sends
    `collaborators=["a","b"]` (the reference's example is a list of usernames). The
    invitee accepts in the Instagram app; the posted card says the invite was sent. A
    container refusal while collaborators were sent appends "clear the collaborators
    box and try again" to Instagram's reason, because whether the parameter works
    under Instagram Login was unconfirmed until **2026-11-01 04:42 UTC: CONFIRMED.** A
    test post from the "Instagram test" team to @landon_cope with `collaborators=
    ["seek_this_jesus_"]` was accepted by Instagram: container created, published,
    https://www.instagram.com/reel/DfL5c4LjSB4/ (public signed-out). Whether the invite
    then shows for the invitee is seen in the app (Travis runs that account). The mock
    records the list on the container and `/__config?nocollab=1` makes it refuse the
    next one.
  - Meta's callbacks: `POST /api/instagram/deauthorize` and `/api/instagram/data-deletion`
    take Meta's `signed_request` (HMAC-SHA256 with the Instagram app secret), forget the
    token for that account id (either of its two ids) and, for deletion, answer with
    the privacy page URL and a confirmation code. They are to be registered in the Meta
    app's business login settings once deployed (see Account setup 8).
  - Env: `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET` (the Instagram product's, see Account
    setup 8). The connect buttons say "not set up" until both exist.
  - Tests: `node scripts/dev/instagram-mock.mjs` is a stand-in for Instagram (login
    redirect, token exchange, /me, container that finishes after two checks or fails
    when the caption contains MOCKFAIL, publish, permalink). `node
    scripts/dev/instagram-flow-check.mjs http://localhost:3001` (30 checks, build and
    start the app with the mock bases, `INSTAGRAM_APP_ID=mock-app-id`,
    `INSTAGRAM_APP_SECRET=mock-app-secret`, `NEXT_PUBLIC_SITE_URL=http://localhost:3001`,
    no Turnstile key; the header of the script has the exact commands) drives the real
    pages in headless Chrome as a throwaway admin with a Klingon test team: connect,
    one-tap post, a refused file, the cron finishing a post, token refresh near
    expiry, a signed-in member of no team getting 403, oversize and purged files
    refused before any request, a post queued but never started (the cron starts and
    finishes it), the account disconnected mid-post, a code Instagram rejects, stale
    and denied callbacks, token unreadable through the public API, deauthorize, data
    deletion, disconnect, and (2026-10-21) a frozen-picture recording that gets no
    one-tap button and is refused before any request; it also saves phone-width
    screenshots of the pending, failed and frozen states to the optional third
    argument; and (2026-10-28) a token Instagram rejects at post time, which fails
    the post with "connect again", forgets the connection and brings Connect back.
    All 41 passed on 2026-10-13, 43 on 2026-10-21, 45 on 2026-10-28, 65 on 2026-10-30
    (the dashboard, see Dashboard under Decisions, and the daily probe: a connection
    checked within the day left alone, a healthy one noted, a rejected one forgotten
    with the loss on the team row, the `instagram_lost` email planned, the reason on
    the Review page, Connect clearing it), 70 on 2026-10-31 (marking posted by hand
    asks first and "Not yet" changes nothing, the mark leaves no post id, "Move it
    back" returns the video to approved with the posting bookkeeping cleared, and a
    posted video whose file is purged offers no way back), 77 on 2026-11-01 (the
    team's usual collaborators saved from the row, prefilled on the one-tap post, a
    bad username refused before anything is sent, the mock refusing the invite shows
    the reason and the hint, the list stored with the post and received by the mock,
    the posted card naming the invitees), 92 later the same day (the render step, see
    "Captions drawn into the video" under Decisions), 96 the same night (the by-hand
    flow's captioned download and "prepare the captioned video", the lock, a render
    failure counted once), 97 on 2026-11-12 (an unscoped sweep leaves a
    just-connected team's post alone). Its cron calls are scoped to its own rows (see
    the cron above): real posts are in flight now.
    **The other direction (2026-11-12):** production's cron is NOT scoped, and during a
    run it found the check's queued post ("Hook four", the one left for the cron),
    claimed its render, then sent the mock token to the real Instagram: refused (190),
    the mock team's connection forgotten, the rest of the run failed ("This video is
    being rendered already", then no one-tap button). No real team was touched. Since
    that day an unscoped `sweepPublishing` / `sweepRenders` skips teams whose account
    was connected in the last 15 minutes (`justConnected`, `FRESH_CONNECTION_MINUTES`
    in `instagram-publish.ts`): a test's mock connection is always that young, and a
    real lead who connects and posts at once is served by the page, the cron taking
    over once the connection is 15 minutes old. The probe and the token refresh
    already skipped connections younger than a day. If the mock team's loss is ever
    written while its row exists, the notify sweep would email the real admins about
    "Instagram Mock Team"; the check marks it told at once where it provokes a loss.
    The mock takes `/__config?badcode=1` to hand back a bad code once and
    `/__config?deadtoken=1` to reject the token (code 190) on the next Graph call.
    Against the real Instagram, two helpers: `node scripts/dev/instagram-live-test.mjs
    setup | status | cleanup` prepares the first real post THROUGH THE SITE on
    production (an active "Instagram test" / Klingon team, a pending synthetic 6 s
    1080x1920 clip for the admin, printed review links; status fetches the permalink
    signed-out and reports og tags or a not-found page; cleanup removes everything
    but the Reel itself), and `scripts/dev/instagram-post-test.mjs` posts one file
    outside the app with a dashboard token (`INSTAGRAM_TEST_TOKEN` in .env.local).
    Neither has run against Instagram yet: the app secret and the token are values
    Claude does not handle (the auto-mode classifier also refused to read the token
    off the Meta page, "Credential Materialization"); Landon pastes them.
- **AI-suggested captions (Travis: yes, 2026-10-15; BUILT the same day, see "Where we
  paused" for what is proven).** He also asked for an "AI suggested video description":
  an Instagram Reel has one text field, the caption, so one draft serves both; a title
  and description are separate fields only on Facebook and YouTube and would come from
  the same transcript when those platforms are added. The lead also gets a one-line
  English summary of what the person says, on the review page and in the review list.
  - First live sample (2026-10-15, local build, real keys, `?only=` one approved 13 s
    English clip): ElevenLabs transcribed it in about 3 s, language eng at 0.997, the
    words matching the planned script almost exactly. The Claude call was refused:
    "This API key is not scoped to a workspace, so this request must include the
    anthropic-workspace-id header" (Landon's key is an organization-level key). The
    code now sends that header when `ANTHROPIC_WORKSPACE_ID` is set, and a 400 about
    the key or workspace is a "stop" (nothing counted) rather than a counted attempt.
    The transcript stayed stored, so the retry cost no audio. Landon then made a new
    workspace (wrkspc_01VfLN2PP333cLfLwK5c86cq) and a key scoped to it, and claimed
    the $200 promotional API credit his Max plan offered. **Checked 2026-10-20: that
    credit is a MONTHLY grant of the Max 20x plan** ("API credit (Max 20x)", $200 on
    10/15 expiring 10/23, another $200 on 10/20 expiring 11/23, $399.70 available,
    $0.30 spent on captions so far), so nothing needs buying while the Max plan
    continues; if it ever lapses, Claude refuses every call ("credit balance is too
    low", a "stop", nothing counted) and captions pause, the page falling back to the
    script, until credit is bought or auto-reload turned on (both off today). The
    console organisation is "Landon / landoncope.dev"; the claude.ai account's own
    usage credits are a different balance. Sonnet 5.5 also refused `temperature` ("deprecated for this model", which
    did count an attempt), so the request no longer sends one. Then the same clip
    got its caption in 3 s from the stored transcript: Ty's own words quoted, one
    emoji, five hashtags on the last line, 351 characters, and a one-line summary.
    **PROVEN end to end 2026-10-15**, pushed to main the same hour; the production
    cron captions the backlog (46 min of audio, approved first) over its first runs.
  - Facts checked 2026-10-15 by a research agent against the vendors' docs: the Claude
    API takes no audio or video (its OpenAI-compatible endpoint says audio input "will
    be ignored and stripped from input"), so a speech-to-text provider makes the
    transcript and Claude drafts the text. Providers that fetch the file from a URL we
    hand them (so the 300 MB file never passes through Vercel), accept MP4, cover
    English, Spanish, French, Tagalog, Swahili and Mandarin, and detect the language:
    ElevenLabs Scribe v2 (claims 5 to 10% word error for Filipino, Swahili and
    Mandarin) and AssemblyAI Universal-2 (Tagalog "Good", Swahili only "Moderate", 25
    to 50%). Ruled out: OpenAI (25 MB upload cap, no URL), Google STT v2 and Amazon
    Transcribe (need the bytes in GCS/S3), Mistral Voxtral (no Tagalog or Swahili),
    Deepgram Nova-3 (no Swahili), Gemini (URL input capped at 15 MB). **Landon chose
    ElevenLabs** (he has used it before and is happy with it; accuracy over price).
  - Accounts (Account setup 9): ElevenLabs Starter ($6/month, first month $1; 1 h 31 m
    of transcription a month, then it stops until the next month; the Free plan was
    only 12 min) and the Claude API (Sonnet 5.5 by default, about a cent per caption;
    `CAPTION_MODEL` overrides). A normal month here is under an hour of audio; if a
    month's allowance runs out the review page simply falls back to the script.
  - Since 2026-12-09 the Claude call goes through the Anthropic SDK (`src/lib/claude.ts`,
    no retries inside a call, `ANTHROPIC_BASE` still points it at the mock); the request
    itself is unchanged.
  - Code: `src/lib/captions.ts` (ElevenLabs `POST /v1/speech-to-text` with
    `model_id=scribe_v2` and `source_url` = a 1-hour signed Storage URL, synchronous,
    language auto-detected; one Claude Messages call with a system prompt that asks for
    JSON `{caption, summary}`, the caption in the language actually spoken, faithful
    to what was said, hashtags on the last line; `ELEVENLABS_BASE` / `ANTHROPIC_BASE`
    point both at the mock), `/api/cron/captions` (every 2 minutes, `CRON_SECRET`,
    `maxDuration` 300 s; `?dry=1` reports; `?only=<id>,<id>` limits the sweep to
    those videos, which the tests use and which re-runs one video by hand). Migration
    `20261015120000_ai_captions.sql`: `videos.transcript`, `transcript_language`,
    `transcript_confidence`, `ai_caption`, `ai_summary`, `caption_state` (null =
    waiting; done, failed, skipped), `caption_attempts`, `caption_error`,
    `captioned_at`; partial index `videos_captioning` on the waiting ones.
  - The sweep takes 3 videos a run, approved ones first (they are about to be posted),
    then the newest pending; files that are gone or over 15 minutes are "skipped";
    the transcript is stored as soon as it arrives so a failed draft never pays for the
    audio twice; a quota, key or outage error ("stop") leaves the video untouched and
    ends the run; a per-video error counts an attempt and three of them mean "failed";
    a silent clip is "skipped". The review page prefills the caption box with the
    suggestion when there is one (the script otherwise) and lets the lead flip between
    "Use the suggested caption" and "Use the script"; a "What they say" card holds the
    summary and a collapsed transcript; while a fresh video is still waiting it says a
    suggestion is on the way; a failed or skipped one shows the reason. The one-tap
    post and the publish cron fall back to `ai_caption` before the script. The privacy
    page names both processors.
  - Tests: `node scripts/dev/captions-mock.mjs` (port 3997: a Scribe that fetches the
    URL it is given and answers a canned Tagalog transcript, a Claude that answers a
    canned caption; switches `/__config?stt=quota|fail|empty` and
    `?claude=garbage|overloaded`) and `node scripts/dev/captions-check.mjs
    http://localhost:3001` (build and start with the mock bases, see its header): dry
    run, the real sweep and its order, the purged file, the review page and list, the
    two flip buttons, quota, three failed attempts, a garbage answer keeping the
    transcript, an outage counting nothing, the stored transcript reused, silence;
    every run limited with `?only=` to the script's own videos; since 2026-11-01 also the
    timed words, the cues and the headline stored with a new transcript, and an old
    approved video retimed and headlined by the sweep (52 checks); since 2026-12-09 also
    the AI lead (its request, each kind of answer, the review page, the list and the
    admins' readout; 76 checks), and the mock answers the SDK, which sends a key that
    does not look like a real one as a bearer token. **Why: the local build
    talks to the LIVE database, and the first run of this check (2026-10-15) ran the
    sweep unrestricted, which captioned five real approved videos with the mock's fake
    transcript; they were reset by hand within the minute, before anything was
    deployed or seen.** Never call a sweep route bare from a local test.
- **Dashboard (2026-10-30, Travis's request, built the same day; PR #6).** `/my`,
  where sign-in lands, is the dashboard. (Until 2026-12-09 its tab still said "My
  videos" and the list sat at the bottom; Travis then asked for two tabs, and the list
  is `/my/videos`, which is also all an anonymous session gets.) **Since 2026-12-18 the
  page follows Travis's sketch** (see "Travis's answers of 2026-12-18" below): a streak
  card took the place of the goal card with its countdown, the team card and the
  bulletin board are what a member sees besides it, and "About you" is `/my/profile`.
  What follows describes the pieces, which are the same ones. Signed in, top to
  bottom:
  - **Your team(s):** for each team the person is on (member or lead), a card with
    what Instagram says about the team's account and what this site knows
    (`src/app/my/TeamStats.tsx`). From Instagram, with the permissions we already
    hold: followers, following, post count, the newest 24 posts with likes and
    comments (shown as a thumbnail strip). With `instagram_business_manage_insights`
    (NOT held yet, see below): the last 30 days of reach, views and interactions, and
    each of the newest 12 posts' views. From this site (`team_overview(aid)`, a
    security-definer function for members, leads and admins): videos sent in 30 days,
    posted in 30 days, waiting for review, people on the team. Not connected: the card
    says so and leads get a link to Connect. Not on a team: Travis's words, "Apply to
    start or join a team. After joining, you will see your team's data here", with
    buttons to /my/teams and /lead.
  - **Every channel at a glance (2026-11-12, Travis; PR #9).** Admins get one table of
    all active teams, on the dashboard under their own team cards and at the top of
    /admin (`src/components/ChannelOverview.tsx`, a table on a wide screen and a card
    per channel on a phone; `src/lib/channel-overview.ts`): people on the team (leads
    included), followers, the most recent post with its link and how long ago, posts
    in the last 7 and 30 days, and videos waiting for review. It replaced the one-line
    list of other teams. Followers and the post columns come from Instagram when the
    account is connected and its stored numbers are under a day old (everything on
    the account counts, posted from the site or by hand; Instagram hands us the newest
    24, so a busy month reads "24+"); otherwise the post columns count what this site
    recorded as posted and carry an asterisk, and an older follower count shows its
    day. "Results and stories" on a row opens the channel's figures and stories, which
    an admin can edit for ANY team there (until this, only for teams the admin was on).
  - **Upload goal** (`GoalCard.tsx`, `src/lib/goals.ts`): four buttons, Twice a week
    (every 84 h), Once a week (7 d), Twice a month (15 d), Once a month (30 d).
    Choosing one is the agreement to reminder emails (the small print says so and
    names the address). The clock runs from the later of the last upload and the
    moment the goal was chosen; the card shows "Due in N days / Due today / N days
    overdue", the due day, a progress bar (accent, gold when the reminder window has
    started, red when overdue), videos in the last 30 days, Change and Remove.
    Columns on `profiles`: `upload_goal`, `upload_goal_set_at`, `goal_reminded_for`;
    `guard_profile_update` restarts the clock and clears the reminder whenever the
    goal changes, so the app only ever writes `upload_goal`.
  - **Reminder emails:** section 8 of `/api/cron/notify` (every 5 min), kind
    `goal_reminder`, one per due date, sent when the due date is within the goal's
    window (12 h for twice a week, 1 d weekly, 2 d twice a month, 3 d monthly);
    `goal_reminded_for` = the due date sent for, so the next upload (a new due date)
    earns the next reminder and an overdue person is emailed once, not daily. The
    footer links the dashboard to change or remove the goal.
  - **The lead's view** (`LeadTeams.tsx`; `team_goal_report(aid)`, leads of that team
    and admins, no rows for anyone else): every member and lead with a status pill
    (Overdue / Due soon / On track / No goal), goal and due line, last video with the
    date, uploads in 30 days and in all, most overdue first. Reaching them: an
    **Email** link (`mailto:` with a prefilled subject and body, opens the lead's own
    mail app), a **Text** link (`sms:` with the body prefilled, works on iPhone and
    Android) when the member has given a phone number, and **Send a reminder from the
    site** (server action `nudgeMember`: our email through Resend naming the lead,
    their optional line, the member's last video and the recorder link; one per
    member per team per day; logged in `notifications` as `goal_nudge`). SMS from the
    server is NOT built (no provider; Twilio would need A2P registration and
    international numbers), so texting is the lead's own phone.
  - **About you** (`ProfileCard.tsx`): name and optional phone (`profiles.phone`),
    which `profiles_select_for_leads` already exposes to the person's team leads; the
    privacy page says so.
  - **Instagram numbers cache:** `instagram_stats` (one row per team, RLS on with no
    policies), `src/lib/instagram-stats.ts`. A first dashboard view after connecting
    fetches inline (2 to 15 requests); a view of numbers older than 6 h refreshes them
    after the response (`after()` from next/server). A view by someone on the team
    fetches that team only, and never a cron: a local test build talks to the mock
    Instagram with the live database, and a real token sent to the mock (or a mock
    token sent to the real Instagram by production's cron) comes back code 190, which
    forgets the connection. A 190 during a stats refresh forgets the connection too,
    like a failed post. Since 2026-11-12 the admins' overview refreshes EVERY
    connected team whose numbers are older than 6 h (`freshStatsForOverview`: in
    parallel, waited on for at most 5 s, the rest finishing after the response),
    under two guards against that hazard: only when the client is pointed at the real
    Instagram (`usingRealInstagram()`, false whenever `INSTAGRAM_GRAPH_BASE` is set),
    and only for connections older than a day (a test's mock connection lives for
    minutes). Keep both if this is ever touched.
  - **Reach and views (done 2026-10-30):** `instagram_business_manage_insights` is on
    the Meta app (Use cases -> Customize -> Permissions; Standard Access, no review for
    tester accounts) and `INSTAGRAM_INSIGHTS=1` is set in Vercel, so Connect now asks
    for three scopes; a team grants it the next time its lead connects (connections
    made before keep working without it, and the card shows followers, posts, likes
    and comments until then). The order mattered: the variable before the permission
    would have made Instagram refuse every login. Checked live 2026-10-30 after the
    deploy: the Slovak team's Connect link, opened in Landon's signed-in Chrome,
    reached Instagram's consent page ("continue sharing information about
    landon_cope") with no scope error; the tab was closed there, nothing allowed.
  - **Tests:** `scripts/dev/dashboard-sql-check.sh` (23 rolled-back checks: the goal
    columns and trigger, who gets `team_goal_report` and `team_overview` rows, the
    phone number's visibility, `instagram_stats` unreadable); the Instagram flow check
    gained 14 checks (the mock answers `/me` with counts, `GET /me/media`, `/me/insights`
    and per-post insights; the run sets `INSTAGRAM_INSIGHTS=1`): the numbers on the
    page and in the cache, choosing a goal and its countdown, the lead's view, the
    email and text links, a reminder really sent to Resend's test inbox and the
    second one refused, the notify dry run planning a `goal_reminder`, the stale
    refresh after a view, and a phone-width screenshot `shots/dashboard.png`.
- **Captions drawn into the video (2026-11-01; Travis's asks 1 and 4, Landon's go).**
  Every one-tap post now goes through a render step before the Reel container is
  created: the file is re-encoded once with the spoken words drawn in as captions (on
  by default), a headline at the top (optional), and the loudness brought to -16 LUFS
  (iPhone browser recordings arrive 15 to 25 dB quiet, measured 2026-10-15). Migration
  `20261101160000_caption_render.sql`: `videos.transcript_words` (Scribe's words with
  times, `[{t,s,e}]`), `caption_cues` (`[{s,e,text}]`, grouped from the words, the
  lead's to edit), `captions_on`, `headline`, `ai_headline` (Claude's suggestion,
  adopted as the headline when none is set), `render_state` (queued, rendering, done,
  failed, skipped), `render_path`, `render_key`, `render_error`, `render_attempts`,
  `render_started_at`, `render_meta`; `guard_video_update` pins all of them for an
  uploader editing their own pending video (`scripts/dev/render-sql-check.sh`).
  - Code. `src/lib/caption-cues.ts` (pure, shared with the browser): words -> cues (at
    most 56 characters or 3.5 s per cue, 22 characters for Chinese, Japanese and Korean,
    which are joined without spaces; a break after a sentence; 0.1 s lead-in, 0.45 s
    hold), `cueAt` for the preview, `retextCues` for the lead's edits, `MAX_HEADLINE`
    60. `src/lib/render-state.ts` (server, no ffmpeg): `renderKey` (sha1 of the cues,
    the headline and `RENDER_VERSION`; a rendered file is current only while its key
    matches), `renderSkipReason` (videos over 12 minutes post as they are; so does
    everything when `RENDER_DISABLED=1`). `src/lib/render.ts` (server): ffmpeg from the
    `ffmpeg-static` package (ffmpeg 6.0 with libass, FreeType and x264 on both macOS
    and Linux; `next.config.ts` lists it in `serverExternalPackages` and traces the
    binary and `assets/fonts/**` into the render route and the publish cron with
    `outputFileTracingIncludes`; if the deploy loses the mode bit the binary is copied
    to /tmp and made executable). The captions are an ASS file (`buildAss`: PlayRes =
    the frame as displayed, rotation applied; (the fonts and the headline's look below
    are those of 2026-11-01; since 2026-12-18 they are Montserrat Bold and a two-font
    headline with no box, see "Travis's answers of 2026-12-18") style Caption: Inter Bold 72 px on a
    1080 px wide frame, white, BorderStyle 4 box at 50% black, bottom edge at 82% of
    the height; style Headline: 92 px, white on a 60% black box, top edge at 15%.
    The placement was measured on the first Reel on a phone (Landon's iPhone 17 Pro
    Max, 2026-11-01): the app scales the 9:16 frame to the screen's height (about
    1.37x, a sliver cropped each side), the "Reels / Friends" header covers the
    frame's top 12% (a headline at 10% sat right on it), the like column runs up the
    right edge from 66%, and the username and caption rows sit below 90% of the frame,
    so captions ending at 82% clear them with room. Other screens may differ; this is
    the one data point. **Landon chose this (sample 6) on 2026-11-01** from seventeen frames of
    Ty's clip (Inter, Liberation Sans, Montserrat, Poppins, Noto Sans; boxes,
    outlines, capitals, larger sizes; a private claude.ai page of them,
    https://claude.ai/artifact/HfjNmgFwyYVHhFf29po47B, sheets in
    ~/Downloads/atl-captions-sample/, the generator `proto/style-samples*.mjs` in the
    session scratchpad), after a first Noto Sans look (title lower, captions higher)
    and a gold-on-navy title were tried. His question, whether leads should get a few
    looks to choose from: not now (Travis wants the lead's job light, one look keeps a
    team's feed consistent, the lead already decides captions on/off and the
    headline); a per-team preset is a small addition if a team asks. A cue holds at
    most 44 characters (two lines at 72 px). `RENDER_VERSION` 3 makes files rendered
    before it stale, so the next post of such a video renders again) rendered by the
    `subtitles` filter with `fontsdir=assets/fonts` (Inter Bold since Landon's choice,
    below; Noto Sans TC Bold for Chinese, Japanese and Korean transcripts; both OFL,
    licences in the folder). Loudness:
    a first `loudnorm` pass measures (audio only, fast), the second applies it
    linearly; output AAC 128 kbps 48 kHz. Video: libx264 veryfast crf 20, high profile,
    yuv420p, faststart, frame rate capped at 60; when there is nothing to draw (captions
    off, no headline) the picture is COPIED and only the sound re-encoded, seconds of
    work. ffmpeg reads the original over its signed URL (nothing is downloaded first),
    writes to /tmp, and the result is uploaded as `{original}-captioned.mp4` in the
    same folder; the purge and Delete remove it with the original.
  - Flow. `postToInstagram` queues the post as before; `startPublish` now posts the
    rendered file when it is current, and otherwise sets `render_state = queued` and
    answers `rendering: true` without asking Instagram. The review page then calls
    `POST /api/videos/[id]/render` (a lead of the team, an admin, or the cron secret;
    `maxDuration` 800) which claims the row (queued -> rendering, one worker), renders,
    and calls `startPublish` itself, so the post continues the moment the file is
    ready; the publish cron (`sweepRenders`, now `maxDuration` 800 too) renders one
    waiting video per run for a page that was closed, taking over a "rendering" older
    than 15 minutes. A failed render counts an attempt, fails the post with "Could not
    add the captions to the video: ...", and the page offers Try again and "Post the
    original file instead" (`skipRender`: `render_state = skipped`, then the original).
    The size pre-check moved to the file being posted: an original over 300 MB is fine
    if the rendered file is under. **One worker at a time** (found by the flow check
    the same evening): the page's polling, the render route and the cron can all reach
    the Instagram step the moment a render finishes, and two of them did, one
    overwriting the other's error (and in principle two containers could be created).
    So `startPublish` and `advancePublish` claim the row first (`videos.publish_lock_at`,
    migration `20261101180000_publish_lock.sql`: null or older than 5 minutes -> now,
    returning the fresh row), run their one Instagram call, and release; a loser answers
    with the row as it stands. The claimed row goes ahead only while its post is still
    `queued` (a render that failed a moment ago has already failed the post), and a
    failed render writes its own failure and the post's in ONE update, so no poll can
    see the half-written state and queue the render again. Words missing at render time (a video transcribed
    before 2026-11-01) are fetched then by one Scribe call (`retimeVideo`, seconds);
    without ElevenLabs configured the render goes ahead without captions and says so
    in `render_meta.note`.
  - The lead's side. On the review page, above the caption box, an "On the video" card
    (`CaptionsCard.tsx`): the switch "Draw the spoken words on the video", "Check the
    words (N lines)" with one input per line (timings kept), the Headline box
    (prefilled with Claude's suggestion, "Use the suggestion" to get it back), Save
    (`saveCaptions`, through the session so RLS decides), and "Prepare the captions"
    (`prepareCaptions`, a Scribe call now) when the words are not timed yet. Unsaved
    changes hold the post button. The player previews the cues and the headline over
    the picture as the render will place them (`VideoPlayer` `overlay`: the picture's
    rectangle inside the letterboxed box is measured, sizes follow its width; marked
    "Preview", the real captions are drawn into the file). While the post waits for
    the render the page says "Adding the captions to the video…"; the posted card
    says what was drawn in. **Posting by hand** (a team not connected, or by choice)
    gets the same: the card sits above the caption box there too, "Download video"
    downloads the rendered file when it is current (`/api/videos/[id]/playback-url?
    rendered=1`, signed with the service role once RLS has shown the caller the row;
    "Original file instead" for the raw one) and otherwise the page offers "prepare
    the captioned video", which calls the render route and refreshes. Found 2026-11-01
    when Landon asked to see the captions: no team was connected, so every review page
    showed the by-hand flow, where the card had not been placed. The caption sweep stores words and cues with every new
    transcript, asks Claude for a `headline` with the caption (two to six words, the
    hook, in the speaker's language), and has two more branches, three videos a run
    each: approved videos transcribed before word times were kept are transcribed
    again (`retimed`), and captions drafted before headlines existed get one
    (`headlined`, the same draft keeping only its headline).
  - Switches: `RENDER_DISABLED=1` (post originals), `RENDER_TEST_HOOKS=1` (tests: a
    headline of RENDERFAIL fails the render). Vercel: the functions' memory is the
    plan default (2 GB, 1 vCPU); if real clips take too long, the dashboard can set
    4 GB / 2 vCPU for all functions. Tests: the Instagram flow check (a video with
    timed words, three cues and a headline is rendered before the post, the mock
    fetches the captioned file, a frame at 2 s is darker where the caption and the
    headline boxes sit, the posted card says so; an edited line must be saved before
    the post; captions off and no headline copies the picture; a failed render fails
    the post and the original can be posted instead; the cron queues, renders and
    posts a post whose page is gone), the captions check (words, cues and the headline
    stored; an old approved video retimed and headlined by the sweep), and
    `scripts/dev/render-sql-check.sh` (4 rolled-back checks). Prototype that led
    here: `proto/burn.py` in the session scratchpad and the sample clips in
    ~/Downloads/atl-captions-sample/.
- **Team pages and what the channel has led to (2026-11-12, Travis's request; PR #8).**
  Migration `20261112120000_team_pages_impact.sql`.
  - **A team's page, assignedtolabor.org/<slug>.** `areas.slug` (3 to 40 lowercase
    letters, digits and hyphens, unique; existing teams got their name: english,
    philippines, slovak, taiwan, french, spanish, swahili), `areas.referral_form_url`
    and `referral_form_title`, set by an admin under Teams and leads on /admin
    (`updateArea`: the address is tidied and refused when the site uses the word
    itself, `RESERVED` in `src/lib/team-page.ts`; the pasted link, a forms.gle short
    link included, is followed, and a Google Form is stored in its long form with the
    form's own title; a link that does not open, or a Google Form that is not public,
    is refused). The route is `src/app/[team]/page.tsx`, a dynamic segment at the
    root (Next gives the app's own routes precedence; anything that is not an active
    team with a form is a 404). A Google Form is shown IN the page (`TeamForm.tsx`: a
    thin bar with the channel's Instagram handle and "Form not showing? Open it
    here", then a frame as tall as the screen that scrolls inside itself, so each
    page of the form starts at its top; checked at phone size: Google sends no
    frame-blocking header and the form's pages work inside the frame). Any other
    kind of link is forwarded to (307). The page is titled as the form, without the
    site's name, and is `noindex`. The form stays Gathering Israel's: what a visitor
    types goes to their sheet as before and never to us. Travis's question, whether
    housing the forms on our URL "would mess anything up": no.
  - **Opens.** The page reports one open per visit (`POST /api/team-page/open`: same
    origin only, a sessionStorage latch, link previews and crawlers left out by user
    agent; the forwarding kind counts on the server). `team_page_days` (team, UTC
    day, opens) is bumped by `bump_team_page(aid)`, executable by the service role
    only. No visitor data is kept. It counts visits, NOT forms sent: a page cannot
    see a submit inside a frame (the frame reloads on every page of the form and on
    the branch to "Disqualified", so counting loads would be a guess).
  - **Figures and stories.** `team_impact_reports` (team, `as_of` day, `requests` =
    people who filled in the form, `referrals` = sent on to the missionaries,
    `baptisms`; each optional; running totals; one row per team per day, the newest
    shown and the one before it giving "+N since ..."; `source` is 'manual' today)
    and `team_stories` (title, body, optional date). RLS: the team's members, leads
    and admins read (`is_team_member`), its leads and admins write
    (`can_manage_area`). On the dashboard each team card opens with "What the channel
    has led to" (`src/app/my/TeamImpact.tsx`, `src/lib/impact.ts`): up to three
    figures with their growth, the as-of day, the form page's address with its opens
    in 30 days, the stories (two shown, the rest behind "Show all"), and for leads
    and admins "Update the figures", "Add a story", Edit, and Delete (which asks
    first). Actions `saveImpact`, `saveStory`, `deleteStory` in `src/app/my/actions.ts`
    go through the session, so RLS decides. A member with nothing to see gets no
    box. Admins reach every team's figures and stories from the channel overview
    ("Results and stories" on its row). The
    upload reminder email (`goal_reminder`) gains one sentence per team the person
    is on that has figures ("Through the Philippines channel so far, 14 people asked
    to meet the missionaries, ..."). The story form says to use a first name only
    and share only what the person is glad to have shared. The privacy page covers
    the form pages and the figures.
  - **Why typed in, and the sync that is NOT built.** The figures live with Gathering
    Israel (see the 2026-11-12 bullet under "Where we paused" for what their forms
    are). Three ways to automate, to be chosen with them: (a) they share each form's
    response sheet, read-only, with a Google service account of ours (project
    assigned-to-labor-508202) and a cron counts the rows and reads a status column if
    they keep one: nothing for them to install, and the history comes with it; (b) a
    small Apps Script on each sheet posts the totals to an endpoint of ours when a
    form comes in: no personal data leaves them at all; (c) the form itself moves
    into our page (the 16 questions as our own form in each language, answers passed
    on to their sheet or CRM): exact counts at the source, but it makes us a holder
    of people's names, phone numbers, addresses and religious interest (EU visitors
    of the Slovak channel included) and their texting-consent wording must be kept,
    so only if they want it. Whichever is chosen writes `team_impact_reports` rows
    under its own `source`, and the dashboard does not change. Baptisms and stories
    need their records, or a person, either way. Not built either: an email to the
    team when a story is added (members have only agreed to goal reminders).
  - **Tests:** `scripts/dev/impact-sql-check.sh` (28 rolled-back rule checks: the
    address format and uniqueness, who reads and writes figures and stories, the
    counter closed to everyone but the server) and `node scripts/dev/team-page-check.mjs
    http://localhost:3001 [dir]` (50 browser checks on a local build, header has the
    commands: the admin sets the address and the form's short link, bad addresses and
    links are refused, the public page shows the form in a frame that fills a phone
    screen, opens are counted once per visit and not for previews, a non-Google link
    is forwarded, the lead enters and corrects figures and a story, a member reads
    but cannot change them, an outsider sees nothing; the admins' overview with a
    channel's site counts, then stored Instagram numbers, then stale ones, its
    results corrected from the row, cards on a phone, and no overview for a member;
    it shows the English team's real form in a throwaway team's page and never
    submits it; its test videos are marked as already notified so no sweep emails
    anyone).
- **Travis's December list (2026-12-09; PR #10, migration
  `20261209150000_december_requests.sql`).** Eight requests and one brainstorm, each
  small, decided and built in one day at Landon's "deal with it all".
  - **The release.** Travis: "a waiver question when someone creates a first
    video/creates an account that gives us the right to use their words, likeness, and
    image in a post." It is a third "before you start" screen in the upload flow
    (`src/lib/release.ts`: the title, four points, the sentence ticked, and
    `RELEASE_VERSION`, a date): permission to use the video including words, voice,
    image and likeness on the team's accounts, to edit it for that, no payment, they
    keep ownership, and they can ask for a post to be taken down from My videos. A real
    tick, asked ONCE per person: `profiles.release_version` (an anonymous session has a
    profile too, so the same browser is not asked twice), and every upload carries
    `videos.release_version` with `release_accepted_at` stamped by the database, never
    the browser. Changing `RELEASE_VERSION` asks everyone again. The same words are on
    /terms. The review page says "Release agreed <date>", or for older videos "Sent
    before the release was asked". Not asked at account creation: an account that never
    uploads has nothing to release, and the first upload asks. **The wording is
    Claude's draft; nobody with legal training has read it,** it names no legal entity
    (there is none we know of), and it says nothing about age on purpose (see minors).
  - **Collaborate with the uploader's own account.** Travis's wording on the language
    step: "Would you like us to collaborate with your personal account when we post
    this?", then the handle (`cleanInstagramHandle`: an @, capitals or a profile link
    are tidied; anything else is refused in place). `videos.uploader_instagram`, and
    `profiles.instagram_handle` so the next upload starts ticked (also editable under
    About you). On the review page the Collaborators box starts with the uploader, then
    the team's usual (`suggestedCollaborators` in `instagram.ts`, three at most), and
    says who that account is; the lead can still change it. The "posted" email tells
    the uploader to accept the invite in the Instagram app. A mistyped handle makes
    Instagram refuse the post with its reason and the existing "clear the collaborators
    box" hint.
  - **Remove my video.** A link on each row of My videos. Not yet posted: withdrawn on
    the spot ("Withdraw this video", asks first): the row becomes not selected with
    "Withdrawn by the uploader.", the files are deleted at once, no email goes out, and
    a lead cannot move it back. Posted: "Ask to have it taken down", because **the
    Instagram API deletes media only for Facebook Login apps, not Instagram Login ones
    like ours** (Meta's reference, read 2026-12-09), so only a person in the Instagram
    app can: the request (`videos.removal_requested_at`, `removal_reason`) raises a red
    banner on /review, a badge in the Posted list (those sort first), a card on the
    video with how to delete a Reel, and one email to the team's leads (admins when it
    has none; `removal_request`). The lead deletes it in Instagram and taps "I deleted
    it from Instagram" (`markRemoved`: `removed_at`, `removed_by`); the uploader is
    emailed (`removal_done`). A post someone wants down cannot be moved back to Ready
    to post. `request_video_removal(vid, reason)` is the security-definer function
    behind it (the uploader's own video only; not while a post is in flight).
  - **Dashboard and My videos are separate tabs.** `/my` is the dashboard, `/my/videos`
    the list (with the removal links and the "is this yours?" claim card); the dashboard
    keeps one line linking to it. An anonymous upload session has only My videos (`/my`
    sends it on). On a phone the tabs scroll sideways and the name gives way to the mark.
    This reverses Travis's 2026-10-30 "leave the tabs as they are".
  - **The team board.** Under each team's numbers on the dashboard
    (`src/app/my/TeamBoard.tsx`, table `team_posts`): short messages everyone on the
    team reads and anyone on it can write. A lead types @ and picks a person (only
    people who have given a name are offered, so no email address ever lands on the
    board); that person gets one email (`board_mention`, sent at once from the action,
    at most one per person per team per hour, none if they unticked "Email me when my
    team lead mentions me" under About you, `profiles.mention_emails`). Leads pin and
    remove any message; an author removes their own. The author's name and whether
    they lead, and who is mentioned, are stamped by a trigger (`stamp_team_post`):
    teammates cannot read each other's profiles, only a lead's post mentions anyone,
    and only people on the team. Twelve posts an hour per person. Not built: replies as
    threads, an @everyone, a "new since your last visit" mark, live updates.
  - **The AI lead, as a trial that only recommends.** Travis: "worth experimenting with
    an AI channel lead. A bot that vets videos and hits send." Built: the vetting,
    shown to people; not the sending. `src/lib/ai-review.ts`, cron `/api/cron/ai-review`
    every 3 minutes, two videos a run: one Claude call (Opus 5.5 by default,
    `REVIEW_MODEL` overrides; effort high; the answer constrained to a JSON schema; the
    server-side refusal fallback on) with the transcript, the facts we hold, the
    device's picture check and ONE frame (the stored thumbnail), against nine written
    criteria (`REVIEW_CRITERIA`: the message, the teachings, respect, other people's
    privacy, no promotion, the speaker being an adult, the language, the picture, the
    recording). It answers post / person / no with a one-sentence reason, up to four
    things to look at, and a mark per criterion (`videos.ai_review`). A "post" that
    lists a concern is held for a person; a request Claude declines is too. The review
    page shows the card ("A recommendation only: you decide", and that it has not
    watched the video), the To review list a badge, and /admin how often it agrees with
    the leads, since it also reads the videos they have already decided (120 days back;
    never told the decision; a video its uploader withdrew is left out). An unscoped
    run waits 15 minutes after an upload (a test's videos are in the live database for
    a few minutes). `AI_REVIEW_DISABLED=1` stops it. About 3 cents a video. **Why it
    does not post:** it sees one frame and reads a transcript, so it cannot vouch for
    the picture or the tone; it cannot tell a minor (Travis raised minors in the same
    message); the criteria are Claude's draft, not Travis's; and a wrong post cannot be
    undone from here (see Remove my video). The path to sending: a few weeks of its
    answers next to the leads', the number to watch being videos a lead turned down
    that it would have posted; Travis's edits to the criteria; more frames (ffmpeg is
    already in the publish function); the minors gate; then a per-team switch for
    admins with a daily cap, posts only on "post", and an email to the leads for each.
    **Proven against the real API 2026-12-09** (a local server, `?only=` four real
    waiting videos, 22 s for the four): two English videos "post" with a faithful
    one-line reason, a Mandarin one "post", and a Spanish one "person" because "in the
    frame the speaker appears young, possibly under 18", which is the very case Travis
    is worried about. **Tuned the same night:** production's first runs then held three
    more videos for ending with "give us a follow" (which is the script builder's own
    invitation), one for a young-looking adult and one for a length we did not have,
    so those three criteria were reworded, `REVIEW_CRITERIA_VERSION` became 2026-12-10
    and the eight recommendations made under the first wording were cleared to be made
    again. That is how to change the criteria: edit `REVIEW_CRITERIA`, change the
    version, and null `ai_review`, `ai_review_state` and `ai_reviewed_at` on the rows
    made under the old one.
  - **Channel figures from a shared sheet.** Gathering Israel answered through Travis:
    they will share totals per channel, the responses and what became of each person
    live in Google Sheets, they would share with another address, and they will write
    the baptism stories. What was built reads a sheet of TOTALS, not their response
    sheets, so no name or phone number ever reaches us: one row per channel (the team's
    name, language, page address or Instagram handle) with asked / sent on / baptized,
    kept by them (typed, or formulas over their own sheets), shared as "Anyone with the
    link: Viewer". Google serves such a sheet as CSV with no credential
    (`…/export?format=csv&gid=`), so there is no service account and no key. An admin
    pastes the link on /admin ("Results from a shared sheet": the card shows each row
    and the team it matched, and refuses a link it cannot read with what to change);
    `/api/cron/impact` reads it every six hours into `team_impact_reports` with source
    'sheet' (an empty cell keeps the last known figure; an unchanged sheet only moves
    the report's day, so "+N since" keeps comparing with the last real change). Figures
    that come from the sheet are not typed over on the dashboard; stories still are
    (Gathering Israel sends them, a lead or an admin pastes them). The link lives in
    `site_settings` (admins only) under `impact_sheet`. If they would rather share the
    response sheets themselves, that needs a Google service account (an identity to
    create, with Landon's yes) and a look at their columns; nothing of that is built.
    A fill-in template for them was made 2026-12-10 at Landon's request (an .xlsx to
    upload and "Save as Google Sheets"; not kept in the repo, it went to Landon's
    Downloads as "Assigned To Labor - channel totals (template).xlsx"): a Totals tab
    with the four headings the reader looks for, the five channels that have a form
    and five spare rows, numbers left empty on purpose (an example with numbers would
    reach the dashboards), a legend in column F, which the reader ignores, and a "How
    to use" tab (what each column means, a made-up example, sharing by link, optional
    IMPORTRANGE formulas as text, the names the Channel column understands). A
    filled-in copy, exported as Google would, went through the real reader in a dry
    run: six channels matched, "1,128" read as 1128, empty cells left alone.
  - **Minors: scoped here; BUILT 2026-12-18 with three changes of Travis's** (nobody
    under 13 at all, a birth date instead of an age bracket, the parent's email
    collected after the upload; see "Travis's answers of 2026-12-18"). The scope as it
    stood on 12-09: the design Travis and Landon landed on: the form asks
    age and a parent's email, the parent signs a short release from an email link, the
    video waits until it is signed, and under 13 only if the parent uploads it. What it
    takes. Form: an age step (18 or older / 13 to 17 / under 13; a bracket, not a
    birthday); 13 to 17 adds the parent's name and email (not the uploader's own) and
    says the video waits; under 13 stops with "ask a parent to send it from their own
    phone", and an adult's release gains "a child of mine appears in this video and I
    agree for them"; no collaborator question for a minor. Parent: an email with a
    link to a page needing no account where they watch the video, read the release,
    type their name and sign, or decline (which withdraws it); a reminder after three
    days, withdrawn after fourteen; the name typed, the time and the release version
    are the record. Review: a "waiting for a parent" state that the leads' list keeps
    apart, the approve and post buttons off until signed with the same lock in the
    actions, in `startPublish` and in a database check; the parent's name and date on
    the page; "this looks like a minor" for a lead (or the AI lead) to move an "adult"
    upload into that state. About the size of the team lead application (which is the
    same shape: a form, an emailed link, a page that acts on it). What it cannot do: a
    teenager can tap "18 or older" or give a second address of their own, short of
    checking identity. To decide with a lawyer: the release's wording, and whether a
    typed name is enough where the channels are (the EU's age of consent for data is
    16 in Slovakia). /terms has said since September that a parent must agree for
    anyone under 18; nothing has ever asked.
  - **Fonts for the headline and captions:** yes, easy (`buildAss` in `render.ts`, one
    style each; a font is a file in `assets/fonts` with its licence). Travis chose on
    2026-12-18 and it is built (see "Travis's answers of 2026-12-18"); a per-team look
    is still a small addition.
- **Travis's answers of 2026-12-18 (PRs #11, #12 and #13).** He answered the open questions of
  12-09 and added a sketch of the dashboard, a page whose look to follow, invite links
  and the fonts. Three pieces of work ran side by side (the main session and two
  background copies of it, each in a git worktree) and were merged the same day.
  - **The dashboard after his sketch** (a photo of a notebook page; "unless they are a
    team lead, this is all they should see"): the streak card on the left, the team
    card on the right, the bulletin board across the page below (one column on a
    phone). Nothing else for a member: the goal card, "About you", and the link cards
    to My videos and Teams are gone from the page (a line of three small links at the
    foot remains, and name, phone, Instagram handle and the mention-email switch live
    at `/my/profile`, "Your details"). Leads still get every member's goal and last
    upload under the three cards, and admins the channel table. Someone on several
    teams gets the first team beside the streak and the others below, each with its
    board. "What the channel has led to" stays inside the team card when a team has
    figures or stories (his November request; none has any yet). The team board is
    called the **bulletin board** everywhere now, the mention email included.
  - **The streak** (`uploadStreak` in `src/lib/goals.ts`, `src/app/my/StreakCard.tsx`;
    his sketch: "6 WEEK STREAK! Current goal: 1x/wk, Change goal"): how many weeks in a
    row (months, for the two monthly goals) the person met their goal. Counted in whole
    calendar periods, Monday to Sunday or the calendar month, NOT on the rolling clock
    the reminder emails use: the one member who had kept a weekly goal for seven weeks
    had gaps of six to eight days between videos, which a strict seven-day clock would
    have called broken. The period under way never breaks a streak (there is still
    time), so the count is the unbroken run of met periods up to the last full one,
    plus the current one once met. Every video sent counts, whatever became of it. The
    card says what keeps it going ("A video by Sunday makes it 8 (3 days left)") and
    when the reminder email comes. It is counted in the viewer's own calendar: the
    server renders it in UTC and the browser recounts after loading, which only shows
    for a video sent within hours of a Sunday or a month's end. The reminder emails,
    the lead's Overdue / Due soon pills and `goal_reminded_for` are unchanged (rolling
    clock), so a person can be "overdue" on the lead's list while their week is not
    over; that mismatch is accepted. Gamification was "out" of the MVP in September;
    this is the first piece of it Travis asked back in.
  - **The look** follows theholyrebellion.org/assignedtolabor, his landing page for
    this site ("have claude … follow the design of this page"): cream paper `#f3ead8`,
    near-black ink `#1c1a17`, cards `#fffaf0` with a `#e2d6bd` line, sky-blue pill
    buttons `#2f9fd8` with dark text (white fails contrast on it), a darker blue
    `#1f6f9e` wherever blue is text or a border, gold eyebrows, Archivo (900 for h1,
    800 for h2 and h3) over Inter, both through `next/font`. It was applied to the
    tokens in `src/app/globals.css`, so EVERY page changed, not only the dashboard: a
    cream-and-blue dashboard between navy pages would have looked like two sites, and
    people now arrive from his page. Two golds: `gold` is a fill and a tint,
    `gold-ink` (`#80611b`) is gold as text on cream; `text-gold` belongs on dark
    surfaces only. `card-dark` (cream on ink) is the streak card and the reference
    page's dark bands. The recorder's dark shell is the same ink. Emails, the social
    preview image and the browser's theme colour follow. The headings rule is
    unlayered CSS on purpose (a page's own `font-bold` would otherwise thin them); a
    heading used as a small label carries the `label` class and keeps the text face.
    The wheat-sheaf logo is unchanged.
  - **Invite links** ("a sharable link that had someone create an account and it would
    automatically assign them to the correct team", for leads "and maybe … any
    ordinary contributor"). One link per team, `assignedtolabor.org/join/<code>`, shown
    with Copy (and Share on a phone) at the foot of the team card to EVERYONE on the
    team; a lead or an admin can reset it, which ends the old link. Whoever opens it
    and signs in with a real account is on the team at once: no request, no approval
    (`join_team_by_code`; an anonymous upload session signs in first; a plain join
    request that was waiting is answered by it, one that also asked to lead stays for
    an admin). The code lives in `team_invites`, NOT on `areas`, because every visitor
    can read `areas`; RLS on, no policies; `team_invite_code(aid)` hands it to people
    on the team, the join page looks it up with the service role. Opening the link
    changes nothing by itself. Signed out, the page shows the team and the sign-in
    form; a note on the device (`localStorage`) makes the return from Google join
    without another tap. **The email path needed more:** the link in Supabase's
    sign-in email lands on `/my`, not on the page that asked for it, and often in
    another browser (a mail app's own), which is why the lead application sends its
    own email. So the invite page notes the typed address before the link goes out
    (`rememberJoin` -> `team_join_intents`, server only, used for two hours), and `/my`
    sends that person on to the invite page ONCE, where they tap Join. **The note
    joins nobody** (changed the evening it shipped): until then the forwarded person
    was joined without a tap, and since anyone holding a link can type any address on
    its page, a link holder could put someone else on the team the next time that
    person opened their dashboard (their next upload then defaulted to that team, and
    a lead of it could read their profile). Now only two things join a person: signing
    in from the invite page in the same browser (the device's own note), or the
    button. A used note (`used_at`) forwards nobody again and the same address cannot
    be noted for that team again for a day, so a script cannot keep bouncing someone
    off their dashboard; a prefetch of `/my` does not use the forward up; and resetting
    a team's link forgets the unused notes made under the old one (before, someone
    about to be removed could note their own address and be sent on to the NEW link).
    `takePendingJoin` lives in `src/lib/join-intents.ts` and must never move into a
    "use server" file: it takes a user id and an address as given. Someone already
    signed in gets one button, and is asked their name if we have none. Because nobody
    approves these people: the team's leads (admins when it has none) get an email
    naming who joined (`team_joined` in the notify sweep, at most one per lead per 30
    minutes; `area_members.via_invite`, `lead_notified_at`), and a lead can take a
    member off the team from the members list ("Remove from the team", which asks
    first; RLS already allowed it, only the button was missing; the question now says
    the link still works for them unless it is reset). Not built: a link per
    person (who invited whom), a QR of the link for events, an expiry. Migrations
    `20261218110000_team_invites.sql`, `20261218113000_join_intents.sql` and
    `20261218200000_join_intent_once.sql`. **Known, small, left alone** (from the
    evening's independent read): someone who leaves and rejoins makes each lead's
    "joined" email go out again (at most one per lead per 30 minutes); when one lead's
    email fails and a co-lead's succeeds, the failed one is not retried; a script
    holding a live code can fill a team's 500 notes and stop the email path forwarding
    for two hours; a lead calling the action directly can remove a co-lead's MEMBER row
    (they stay a lead); and, older than this work, the policy `area_members_leads_write`
    is `for all`, so a lead who knew a person's user id could add them to the team
    through the API and then read their profile.
  - **Parental consent for minors: BUILT** (PR #12; Travis's go on the 12-09 scope with
    three changes: nobody under 13 at all, "even with a parent uploading"; a birth date
    at every upload; and after a 13 to 17 year old uploads, a message that collects the
    parent's email "and walks them through talking with their parent so it gets signed
    faster". His words on the limits: a teen can still lie or give their own address,
    "but this makes clear what is and isn't allowed and covers us").
    - **Upload flow** (`src/lib/age.ts`, `UploadFlow.tsx`): a neutral "When were you
      born?" screen (month, day, year; nothing on it names an age) before the release.
      An ACCOUNT is asked once and its date stands (a typo is an admin's to fix in
      `uploader_ages`; a 17-year-old becomes an adult by the calendar); an ANONYMOUS
      session is asked at every upload (phones get passed around), and the date is
      declared to the database just before the file goes up. The date is never in the
      localStorage draft. **Under 13:** a kind stop screen, held on the device for 24
      hours and on the session for 24 hours, and the database refuses the insert; no
      birth date is kept. (A visitor with no session yet is held by the device latch
      only; clearing the browser gets past it.) **13 to 17:** one screen saying a
      parent has to agree, the release in a minor's wording (asked with EVERY video,
      never remembered on the profile, so they get the adult wording once at 18), no
      "collaborate with my personal account" question; then record and send as usual.
    - **The parent step** (`src/components/ParentAsk.tsx`): on the thank-you screen and
      on the video's row in My videos until a parent answers: the parent's name and
      email (the uploader's own address is refused), then how to ask: the words to
      say, a "Text them" link with those words, a copy button, that the email comes
      from Assigned To Labor and may be in spam, that it takes a minute. Limits,
      because this mails an address a stranger typed: 3 sends per video 60 s apart, 6
      per uploader a day, 30 an hour site-wide; the only text of theirs in the email
      is the child's first name. Parent emails share Resend's 100-a-day free tier.
    - **The parent** gets our own email at once (kind `parent_request`, logged with a
      masked address) with a link to `/parent/<token>`: no account; who sent the video
      and for which channel, the video (`/api/parent/[token]/playback-url` signs it
      with the service role once the token checks out), the parent release, a typed
      full name and a tick, or "I don't agree". The token is an HMAC of a stored nonce
      with the service-role key and only its hash is stored, so the one reminder (after
      3 days) carries the same link and a copy of the database opens none; if that key
      is ever rotated, open links die and the next send issues a new one. **Signed:**
      name, time, release version, IP and user agent are the record (the page says
      so); the video joins the review queue (the leads' new-video email counts it only
      now). **No:** the video is withdrawn like an uploader's own withdrawal, its files
      deleted at once, the parent's address wiped. **No answer** 14 days after the
      first email, or 14 days with no parent address given: the same, by the notify
      sweep (`src/lib/parent-consent-sweep.ts`). A parent can take a yes back from the
      same link: before the post it withdraws the video, after it it becomes a takedown
      request to the leads, like the uploader's own. The uploader is emailed on signed,
      declined, expired and lead-held (`parent_signed` and friends, confirmed addresses
      only).
    - **Review side:** waiting videos sit in their own group under the To review list
      and are not in its count; their page shows the state and has no Approve, no
      one-tap post, no "I posted it myself". The lock is in four places: the page, the
      server actions, `startPublish`, and the trigger `videos_minor_lock`
      (`guard_minor_video`), which refuses approved or posted status or any
      `publish_state` on a minor's unsigned video FOR EVERY CALLER, the service role
      and the crons included. The same trigger pins the consent columns for anyone
      with a user id (they change only inside the `consent_*` functions, which set
      `app.consent`) and keeps a waiting minor's video from the transcription and AI
      services by marking `caption_state = 'skipped'` with the reason "Waiting for a
      parent's permission.", lifted the moment a parent signs. **A lead's door:** "This
      person looks under 18" on a pending video from someone who gave an adult birth
      date holds it for a parent and emails the uploader to add a parent's address
      from My videos; "They are an adult" undoes it (`consent_flag`, `consent_unflag`;
      a declared minor cannot be un-flagged by a lead).
    - **Data** (migrations `20261218100000_parent_consent.sql`,
      `20261218100200_consent_holds_processing.sql`, `20261218100500_require_age.sql`):
      a birth date is never on a row a browser can read. `uploader_ages` (what a
      person declared; `blocked_until` for under 13) and `video_consents` (per video:
      the birth date declared at that upload, which is the "covers us" record, and for
      a minor the parent's details, token, sends and decision) have RLS on, no
      policies, and grants revoked from anon and authenticated. The video row carries
      `minor`, `age_declared_at` (a time, not the date), `parent_consent` (needed,
      sent, signed, declined, expired), `parent_asked_at`, `parent_signed_name`,
      `parent_signed_at`, `parent_notified_state`. Functions: `declare_birth_date`,
      `my_age_status` (any session); `consent_prepare`, `consent_mark_sent`,
      `consent_sign`, `consent_decline`, `consent_expire` (service role only);
      `consent_flag`, `consent_unflag` (leads and admins). `guard_video_insert` is
      security definer now (it reads the caller's declaration) and, since the third
      migration (applied AFTER the deploy, 2026-12-18), refuses a browser upload with
      no declared birth date, or an anonymous session's declaration older than six
      hours ("Reload this page and start again").
    - **Wording** (`src/lib/release.ts`, `/terms`, `/privacy`, dated 2026-12-18):
      `RELEASE_VERSION` is 2026-12-18, so everyone is asked once more;
      `RELEASE_FIRST_ASKED` (2026-12-09) keeps the review page's "sent before the
      release was asked" line true. The adult release gained a fifth point (everyone
      who appears is 13 or older; if anyone is under 18 the uploader is their parent
      or guardian and agrees for them). The parent release is new, and readable
      without a link at `/parent/release` (for the lawyer; also `/terms#release` and
      `/terms#parent-release`). Both name the party as "Assigned To Labor (a project
      of The Holy Rebellion, a 501(c)(3) nonprofit based in Pleasant Grove, Utah)",
      which is what Travis's own page says (EIN 41-2672221 there); Claude put it in,
      nobody with legal training has read either release yet, and Travis's lawyer
      friend is to read both this week.
    - **The AI lead** skips a video waiting for a parent, is told when a minor's
      parent has signed or that the uploader gave an adult birth date, and its age
      criterion is the new rule (nobody under 13 in the video; a speaker of 13 to 17
      only with a signed parent release; an adult-declared upload whose speaker looks
      under 18 goes to a person). `REVIEW_CRITERIA_VERSION` 2026-12-18; the advice on
      the 23 still-pending videos was cleared after the deploy to be made again, the
      decided ones left as they were.
    - **Tests:** `scripts/dev/consent-sql-check.sh` (92 rolled-back rule checks with
      the requirement in place) and `node scripts/dev/consent-check.mjs
      http://localhost:3003 [dir]` (94 browser checks: an adult, under 13 and the stop
      that stays, 13 to 17 through the parent's email to the parent's page, agree, no,
      a yes taken back, the review lock, My videos, the limits, the reminder and the
      withdrawal, a lead's hold, and an ANONYMOUS session's uploads, stood in for by a
      throwaway account flagged anonymous in the database, as the lead check does;
      emails really go, only to Resend's test inbox; `/api/cron/notify?only=<ids>`
      runs just the consent part for those videos). The scripts that drive the upload
      flow share `scripts/dev/lib/upload-start.mjs`; four of them had been broken
      since the release screen of 12-09 and work again. NOT exercised: an anonymous
      upload through the real captcha (the screens before it were looked at on
      production: the date step, the stop for a 10-year-old and its hold after a
      reload, the minor's path up to the release), and nobody has read a parent email
      in a mail client.
    - **Known and accepted:** the dashboard's "waiting for review" counts include a
      video waiting for a parent; `team_overview` and the channel table were left
      alone.
    - **Tightened the same evening** (migration `20261218210000_consent_tighten.sql`;
      an independent read found no way to approve, queue or post a minor's unsigned
      video and no way for a browser to read a birth date, a parent's address or a
      link's key, and these):
      (1) **The email limits could be beaten by asking in parallel:** they were counted
      from what had been sent, written down after the mail service accepted, so a
      hundred requests at once each saw nought. `consent_prepare` now takes one lock for
      the whole site, counts what is sent AND what is on its way, applies the six a day
      and thirty an hour itself (codes `day_limit`, `busy`) and reserves its send
      (`video_consents.asking_at`, dead after two minutes); `consent_mark_sent` turns
      the reservation into a send and `consent_release` gives it back when the mail
      service refuses, so a failure costs none of the three.
      (2) **Two side doors to the transcription service:** "Prepare the captions" and
      `POST /api/videos/[id]/render` reached `retimeVideo` without looking at consent
      (the page hides both for a waiting video, so it took a lead calling them
      directly or a page left open). `retimeVideo` and `renderVideo` now refuse a
      minor's unsigned video themselves, and the AI lead's look back over decided
      videos leaves one out.
      (3) **A parent's no kept the picture:** the files went, but the still frame in
      the row (`videos.thumbnail`) and anything transcribed stayed, and the frame went
      on showing in the leads' Not selected list. `consent_withdraw_video` clears them.
      (4) **"This person looks under 18" was refused** on a video that came back to
      review with a failed post's bookkeeping on it; `consent_flag` clears it, and says
      so when a post is in flight.
      (5) A render that finishes after its video was withdrawn deletes its own output
      instead of storing a copy nothing would ever remove.
      **Known and NOT fixed:** the database works a person's age out on the UTC day
      and the phone on its own, so on the exact day of a 13th or 18th birthday the two
      can disagree for some hours (Manila before 8 in the morning: a new 13-year-old is
      stopped for a day, a new 18-year-old's video is held for a parent; a US evening
      before the birthday errs the other way). The fix is the phone sending its own
      date, accepted within a day of the server's; three functions change. And an
      account whose age is on file but whose session ends between opening the page and
      "Send it in" uploads the file as a new anonymous session and is then refused
      (rare; before 12-18 that upload went in as a stranded anonymous one).
  - **The headline in two fonts, and the caption font: BUILT** (PR #13). Travis sent a
    picture ("IF YOU'RE FUNNY LIKE" small over "TOM HOLLAND" large): "The headline uses
    two distinct fonts: Gotham Bold for the top line, paired with Bodoni Poster
    Compressed for the main title … For captions, let's use the Gotham Bold font", and
    if the AI could not write headlines that suit two fonts, "just go with the Gotham
    Bold title line".
    - **Both named fonts are paid ones**, and a desktop licence does not cover drawing
      them into video on a server. What ships is the closest open-licensed pair (SIL
      OFL, files and licences in `assets/fonts`): **Montserrat Bold** for the top line
      and the captions, **Bodoni Moda Black** at its natural width for the title (the
      nearest of nine tried through the real pipeline; his sample is about as wide as
      it is unsqueezed). Inter Bold is gone. Both cover Slovak, Spanish, French, Tagalog
      and Swahili; Chinese, Japanese and Korean still use Noto Sans TC Bold. The files
      came out of the `@expo-google-fonts` npm packages (`npm pack`, no dependency
      added). With licences for the real fonts it is a swap of two files, then `node
      scripts/dev/font-metrics.mjs`.
    - **The headline as data:** `videos.headline` and `ai_headline` hold "top
      line\nmain title". ONE line is a title on its own, drawn in the bold sans: that
      is his fallback and what every headline stored before is. Limits: top line 32
      characters, title 24, a lone title 60. Claude's draft answers `headline_top` and
      `headline_main`; on 12 real transcripts they read well in English, French,
      Spanish and Tagalog, so the two-part headline is the default. The review page's
      Headline box is two boxes with "Use the suggestion". The caption sweep's new
      "restyled" branch asks once more for pending and approved videos captioned
      before `HEADLINE_STYLE_SINCE` (2026-12-18T07:00Z) and leaves a headline a lead
      wrote or cleared alone. The answer parser takes the last readable JSON object
      (the real API once sent the object, a remark, and the object again).
    - **The look** (`src/lib/headline.ts`, shared by the render and the preview, with
      glyph widths in the generated `src/lib/font-metrics.ts`; the ASS builder moved to
      `src/lib/caption-ass.ts`): on a 1080 x 1920 frame the capitals start at 15% of
      the height as before, the text is at most 880 px wide and the block at most
      16.5% of the frame tall (real samples ran 7% to 14%). Top line white, em 40 to
      54 px, sized to the title's width. Title cream `#F4EEDF`, one line up to em 176,
      two lines at em 124 or less only when one line would fall under em 100 (about 13
      characters). No box: a tight dark edge plus a wide faint cloud, legible on a
      white wall and under a ceiling light. Shown for the whole clip
      (`HEADLINE_SECONDS` null; set it to show the title for the first seconds only).
      Captions keep their half-black box and place; Montserrat Bold at ASS size 86
      (libass sizes by line box, so that is an em of 55 px against Inter's 59.5) wraps
      a stored cue to a third line 2.6% of the time, against 2.4% before.
      `RENDER_VERSION` 5: files rendered with the old look render again at their next
      post. The preview on the review page loads the same font files in the browser.
    - **The render that ran out of time** (931196bf, English, Rebekah's 110 s clip,
      "ffmpeg took longer than 12 minutes" on 12-09): an HEVC file written by an
      editing app (Lavf57), 1080x1920 at 30 fps, 146 MB. The fonts work first took it
      for a slow encode and added an encode plan (below); a render on production with
      the fastest plan then FAILED THE SAME WAY, so it was not the encode. **The
      cause: the file's picture and sound are not woven together** (the sound of any
      moment lies megabytes from its picture, further apart the longer the clip runs),
      and ffmpeg was reading the source over its signed link, so every switch between
      the two was a new request. Measured: 12 s of it took 196 s to read through the
      link; the whole file downloads in 3.5 s and then reads in a blink. **Fix: the
      render fetches the source ONCE into /tmp and ffmpeg reads the copy**
      (`fetchToFile`, `LOCAL_COPY_MAX_BYTES` 350 MB in `render.ts`; a larger file, or
      a failed download, is still read through the link; `render_meta.source.fetchMs`
      says which). This reverses the 2026-11-01 choice to read over the link "so
      nothing is downloaded first". The encode plan stays as a net under clips that
      really are too much work (`renderPlan` in `render-state.ts`, sized on November's
      slowest render: as before for short clips, then a 30 fps cap, then x264
      ultrafast, then ultrafast at 720 wide; a video whose render failed before gets
      the last step; `RENDER_SPEED` scales it for a function with more processor).
      `RENDER_MAX_SECONDS` is 3 minutes now, down from 12, which no render could have
      met: a longer video posts without drawn captions (one is waiting, a 369 s
      Spanish video). Also fixed: the render key depended on the field order of a
      cue, which the database returns reordered, so a file rendered from freshly
      timed words looked stale and the post waited for a second render. `render_meta`
      records the source's fps and codec and the plan chosen.
      **PROVEN on production 2026-12-18 15:51 UTC:** `POST /api/videos/931196bf…/render`
      with the cron secret rendered that clip in 140 s in all (10.6 s to fetch the
      146 MB, the rest to probe, measure and encode; the last plan, 720x1280, 61 MB),
      where it had twice run past 700 s. A frame pulled back from the file shows the
      two-font headline and the Montserrat captions, so the fonts are in Vercel's
      bundle. Its post is still marked failed and nothing was posted: the rendered
      file is stored and current, so the English lead's "Try again" posts it without
      rendering again.
    - **Samples** on eight real clips, not posted: `~/Downloads/atl-headline-sample/`
      (frames, ten-second excerpts, the nine title fonts on his own words, a README).
      Landon's page of the day's screenshots and four of those frames (private to him
      until he shares it): https://claude.ai/artifact/SvNoUoXd3nJtkvEq1zDctz
    - **Tests:** `node scripts/dev/headline-check.mjs` (59: the layout rules, pixels
      drawn by ffmpeg measured against the layout, the stored form of Claude's answer,
      the encode plan); the Instagram flow check is 103 and the captions check 83; the
      captions mock takes `stt=empty&keep=1` (the flow check then spends no ElevenLabs
      time) and `claude=oneline|oldshape`. NOT seen yet: the look on a real post on a
      phone.
    - **Known:** a full-width caption line can reach under where the like buttons are
      estimated to sit (the same geometry as before); Turbopack warns that `spawn` in
      `render.ts` traces the whole project into the function (as before).
  - **The AI lead's criteria: approved.** Travis: "I looked it over and the parameters
    it's instructed on look good to me. Will be good to get a bit more traffic flowing
    through there to refine the AI reviewer." It still only recommends; the question
    of it ever posting stays where it was (after weeks of its answers next to the
    leads').
  - **Forms inside the team pages: Travis's go** ("sounds good to me … Go for it").
    Nothing to build: the five pages have been live since 11-12. What remains is by
    people: the link in each Instagram bio is changed to assignedtolabor.org/<team> by
    whoever runs the account, and Gathering Israel has not been heard on it (they run
    the forms; asked in the WhatsApp chat on 12-09/10).
  - **A legal entity exists.** His page calls the project one "of The Holy Rebellion —
    a 501(c)(3) nonprofit based in Pleasant Grove, Utah (EIN 41-2672221)". That is the
    entity Meta's Business Verification would need (open question 3), should Facebook
    posting or more than 50 Instagram testers ever be wanted.
- **One-tap posting, researched 2026-10-03** (primary sources read that day by a
  research agent; notes in the session scratchpad are not kept, so the facts are here):
  - Instagram, with "Instagram API with Instagram Login" (permissions
    `instagram_business_basic`, `instagram_business_content_publish`; no Facebook Page
    needed): **no App Review is needed for accounts we own or manage** ("Standard
    Access"). Each team's Instagram account must be professional (Business or
    Creator) and public, is invited once as an Instagram Tester on our Meta app and
    accepts inside Instagram; up to 50 testers, 500 with a verified business. Accounts
    without a role would need Advanced Access: App Review plus Business Verification.
    This overturns the 2026-09-04 assumption below that review "takes weeks" for us.
    VERIFIED 2026-10-13: a Reel published by the unpublished (Development mode) app to
    a tester account is publicly visible (signed-out headless Chrome).
  - Flow: `POST /{ig-id}/media` (`media_type=REELS`, `video_url`, `caption`), poll the
    container until `FINISHED`, `POST /{ig-id}/media_publish`. `video_url` only has to
    be reachable when Meta fetches it, so a signed Storage URL of a few hours should
    do (inference). Tokens last 60 days and refresh. 100 posts per account per day.
  - Reel requirements: MP4/MOV with the moov atom at the front and no edit lists,
    H.264 or HEVC, 23 to 60 fps, at most 1920 px wide, 25 Mbps, AAC up to 48 kHz at
    128 kbps, 3 s to 15 min, 300 MB. Our files do not reliably meet that: single-clip
    recordings are fragmented MP4, audio is 192 kbps, some Androids record 8 to 10 fps,
    and long iPhone clips can pass 300 MB. 2026-10-13: a recorder-made fragmented
    MP4 (192 kbps audio, 202x358) was accepted and published as-is, so no normalise
    step is built; if a file is ever refused the review page shows Instagram's reason
    and the manual flow, and a worker (DigitalOcean) can be added then.
  - Checked again 2026-11-01 (Travis's asks; Meta's reference and Help Center): the
    container takes `caption` (2200 characters, 30 hashtags, 20 @mentions; a dropped
    caption is reported as `config_issue: CAPTION_NOT_ATTACHED` at publish),
    `collaborators` (Reels, feed images, carousels; up to 3 usernames; invitee accepts
    in the app), `cover_url` or `thumb_offset` (the cover frame), `share_to_feed`,
    `audio_name` (original audio only, once), `location_id`, `user_tags` (images and
    stories only), `alt_text` (images only). Nothing for closed captions, subtitles,
    text, stickers or a title: those go into the file. Instagram's auto-captions are a
    viewer-side setting ("Always/Never show closed captions") plus a per-reel toggle
    in the app; whether API-published Reels get them is not documented. The docs
    contradict themselves on the daily limit (100 or 50 API posts per 24 h; the
    `content_publishing_limit` edge reports the real quota); 400 containers a day;
    containers expire after 24 h.
  - Facebook: a separate call (`/{page-id}/video_reels`, `pages_manage_posts`); Reels
    are 3 to 90 s; posts from a Development-mode app are visible only to people with a
    role on the app, and going Live needs Business Verification (legal-entity
    documents). So Facebook waits on whether the organisation can be verified.
  - TikTok: not available for this. Direct Post needs an audit, unaudited apps post
    private-only, and TikTok's guidelines name "a utility tool to help upload contents
    to the account(s) you or your team manages" as not acceptable. TikTok stays manual.
  - YouTube: uploads from an unaudited API project stay private until a compliance audit.
  - Interim, no approvals needed: on iPhones a page can hand the video to the share
    sheet (`navigator.share({ files })`, files only, from a tap, file already in
    memory) and the lead picks Instagram; Instagram ignores prefilled captions, so
    copy the caption to the clipboard at the same tap. Android Chrome refuses shares
    over 50 MB, so there it stays download-then-post.
  - AI captions need speech-to-text (Claude does not transcribe audio) plus a Claude
    call; quality for Swahili and Tagalog transcription is the open risk.

## Open questions (Landon is asking Travis)

1. ANSWERED 2026-11-12: every team has an Instagram account on file (Spanish
   @hasta.reconocerle, Swahili @yesu.ndiye.njia, French @ensemble_en_christ_ were the
   last). Leads for the teams without one (Travis, 2026-09-17: the leads will apply
   through the Teams page; admins approve them as leads). Philippines' lead is Brady Gordon per Travis (2026-09-17), who is getting an
   account; the seeded lead `holyrebellionph@gmail.com` ("Christian") is still a lead.
2. Team lead application (asked 2026-10-03): should it replace the two lighter routes
   to lead (the tick on a join request, "Start a team")? Does "audience or location"
   ever define a separate team within a language (Spanish / Mexico and Spanish /
   Spain), which language routing cannot tell apart today? Should people who finish
   part 1 but not the video get a reminder email?
3. One-tap posting (asked 2026-10-03). ANSWERED: the Meta developer app is Landon's,
   created from his personal Facebook account. (2026-12-18: there is an entity, The Holy
   Rebellion, a 501(c)(3) in Pleasant Grove, Utah, EIN 41-2672221 per Travis's page; nobody
   has tried Meta's verification with it.) STILL OPEN: is there a legal entity that
   can pass Meta's Business Verification (Facebook needs it; Instagram for our own
   accounts may not, see "Where we paused"); is every team's Instagram a public
   professional account, and what are the handles (only Philippines has one on file);
   the review criteria Travis wants shown to leads. ANSWERED 2026-10-15: captions
   should be AI-drafted (Travis: yes, and an AI video description too); built the
   same day, see "AI-suggested captions" under Decisions.

4. Referrals and outcomes (asked 2026-11-12). ANSWERED 2026-12-09 through Travis:
   Gathering Israel will share totals per channel, the data lives in Google Sheets,
   they write the baptism stories, and Landon is in the WhatsApp chat with them. STILL
   OPEN: the sheet of totals itself (asked of them 2026-12-09), and whether the forms
   may show inside assignedtolabor.org/<team> and the bios point there.
5. The AI lead (asked 2026-12-09). ANSWERED 2026-12-18: the criteria "look good to
   me". STILL OPEN: after a few weeks of its answers beside the leads', whether and for
   which teams it may post.
6. Minors. ANSWERED and built 2026-12-18 (nobody under 13; 13 to 17 with a parent's
   signed release; a birth date at every upload). STILL OPEN: the lawyer's read of both
   releases, and the two October videos of children (see "Where we paused"). As asked
   on 2026-12-09: his go on the parental-consent design as scoped; who
   reads the wording of the two releases; whether a lawyer or the Church's own youth
   guidelines change anything; what to do about videos of minors already posted, if
   there are any (only the leads would know).
7. Captions. ANSWERED 2026-12-18: Gotham Bold over Bodoni Poster Compressed for the
   headline, Gotham Bold for the captions; built with the closest open-licensed fonts.
   STILL OPEN: whether he wants to buy licences for the exact fonts; every channel
   shares the one look until someone asks otherwise.

## Codebase

Next.js 16 (App Router, Turbopack, React 19), TypeScript, Tailwind v4, supabase-js +
@supabase/ssr. Read `node_modules/next/dist/docs/` before using a Next API from memory:
middleware is `src/proxy.ts`, and `params`, `searchParams`, `cookies()` are async only.

```
supabase/migrations/        schema + RLS + storage bucket (apply with npm run db:push)
supabase/config.toml        Supabase CLI config (anonymous sign-ins on)
src/proxy.ts                session refresh + redirects for /my, /review, /admin
src/lib/supabase/           client.ts (browser), server.ts (cookies), admin.ts (service role)
src/lib/auth.ts             getViewer / requireUser / requireManager / requireAdmin
src/lib/types.ts            row types, areaLabel(), STATUS_LABEL
src/lib/script.ts           hooks, body templates, CTAs, consent copy
src/lib/upload-video.ts     browser -> signed upload URL -> videos row
src/lib/merge-clips.ts      ffmpeg.wasm clip concat (runtime copied to public/ffmpeg on postinstall)
src/lib/mp4-tracks.ts       reads a recorded MP4's frame times on the device: frozen-picture check, track order
src/lib/picture-watch.ts    while recording: do the one-second slices still carry picture?
src/lib/mp4-orientation.ts  reads an MP4's rotation matrix; restores it after a merge if lost
src/lib/video-thumb.ts      thumbnail for files picked with "Upload a video I already have"
src/lib/capture-meta.ts     CaptureMeta: what the recorder saw, uploaded with each recording
src/lib/lead.ts             team lead application: types, status labels, form validation
src/lib/local-draft.ts      small localStorage draft (the lead form); upload-draft.ts is the upload flow's
src/lib/use-initial-snapshot.ts  the draft as it was when the page loaded, hydration-safe (both flows)
src/lib/instagram.ts        Instagram API with Instagram Login (login, tokens, Reel container, publish, signed_request)
src/lib/instagram-publish.ts  one-tap publish state machine + connection storage (service role)
src/lib/instagram-notice.ts the ?instagram_connected / ?instagram_error notice after connecting
src/lib/captions.ts         AI-suggested captions: ElevenLabs transcript + Claude draft, the sweep (service role)
src/lib/goals.ts            upload goals: the four cadences, the countdown, when a reminder is due
src/lib/instagram-stats.ts  the team's Instagram numbers for the dashboard, cached in instagram_stats
src/lib/caption-cues.ts     timed words -> caption cues, the preview's cueAt, the lead's edits (pure, shared)
src/lib/render-state.ts     renderKey / renderCurrent / renderSkipReason: the publish flow's view of the render step
src/lib/render.ts           the render step: ffmpeg (ffmpeg-static) draws the ASS captions and headline, normalises loudness
src/lib/headline.ts         the two-part headline: its stored form, limits and layout (shared by the render and the preview)
src/lib/caption-ass.ts      the ASS file ffmpeg draws: caption and headline styles
src/lib/font-metrics.ts     glyph widths of the fonts below (generated by scripts/dev/font-metrics.mjs)
assets/fonts/               Montserrat Bold, Bodoni Moda Black and Noto Sans TC Bold (OFL), traced into the render functions
src/lib/team-page.ts        a team's page address (slug rules, reserved words) and its form link (resolve, embed or forward)
src/lib/impact.ts           what a channel has led to: the three figures, growth, the sentence for emails, loadImpact
src/lib/channel-overview.ts every channel at a glance for admins: members, followers, last post, posts in 7 and 30 days
src/lib/release.ts          the release asked before a first video (wording, RELEASE_VERSION) and cleanInstagramHandle
src/lib/claude.ts           the one Claude client (Anthropic SDK): captions and the AI lead call through it
src/lib/ai-review.ts        the AI lead: criteria, the recommendation call, its sweep, agreement with the leads
src/lib/impact-sheet.ts     channel figures from a shared sheet of totals (CSV by link), the sync
src/lib/join-intents.ts     invite links, the email path: which team a typed address was invited to (server only, never an action)
src/lib/age.ts              the birth date step: the three selects' date, the age band, the device's "under 13" latch
src/lib/parent-consent.ts   a parent's permission: the link's token, the emails to the parent, the sending limits
src/lib/parent-consent-sweep.ts  the notify sweep's part: the reminder, the withdrawal after 14 days, the word to the uploader
src/components/             Nav, VideoRecorder (multi-clip + teleprompter), VideoPlayer (signed URL),
                            InstagramConnections (connect/disconnect a team's account),
                            ChannelOverview (the admins' table of every channel),
                            AiLead (the AI lead's card, badge and the admins' readout)
src/app/                    / landing, /upload flow, /qr poster, /login, /auth/*, /my (the
                            dashboard: team numbers and board, upload goal, the lead's view),
                            /my/videos (my videos, with "remove my video"),
                            /my/profile (name, phone, Instagram handle, mention emails),
                            /join/[code] (a team's invite link),
                            /parent/[token] (a parent's page for a minor's video) and
                            /parent/release (the parent release, readable by anyone),
                            /api/parent/[token]/playback-url,
                            /my/teams (join/start a team), /lead (+/video: team lead
                            application), /review (+/[id], /requests), /admin,
                            /api/videos/[id]/{playback-url,publish-status,render},
                            /api/lead-applications/[id]/playback-url,
                            /api/instagram/{connect,callback,deauthorize,data-deletion},
                            /api/cron/{purge,notify,publish,captions,ai-review,impact},
                            /[team] (a team's form page, assignedtolabor.org/<slug>) and
                            /api/team-page/open (its open counter)
```

Commands: `npm run dev`, `npm run build`, `npm run lint`, `npm run typecheck`,
`npm run db:push` (after `npx supabase link --project-ref <ref>`), `npm run db:types`,
`node scripts/dev/e2e-live.mjs` (live RLS/flow test against the project in `.env.local`;
44 checks incl. teams, join-as-lead and the stranded-upload claim (it sets `auth.users.email_change`
with `psql` via `SUPABASE_DB_URL` from `.env.local`); creates and deletes throwaway
users and a Klingon test team, safe to re-run; needs captcha OFF in
Supabase for the run, and toggling it back on keeps the stored Turnstile secret). `scripts/dev/session-cookie.mjs`
mints a throwaway admin session cookie; note the Chrome automation permission layer
refuses to inject it, so browser tests of gated pages use Landon's real sign-in.
Tests that need NO captcha change (they never sign in anonymously or by password):
`scripts/dev/lead-sql-check.sh` (44 rule checks as throwaway users inside one
rolled-back transaction, by setting the JWT claims Postgres sees),
`scripts/dev/profiles-guard-check.sh` (8), `scripts/dev/dashboard-sql-check.sh`
(23, same harness), `scripts/dev/render-sql-check.sh` (4),
`scripts/dev/impact-sql-check.sh` (28), `scripts/dev/videos-guard-check.sh` (17: what
a browser session may write to `videos`), `scripts/dev/invite-sql-check.sh` (29: who gets a
team's invite code, joining with it, resetting it, the notes an invite page leaves), `node scripts/dev/streak-check.mjs` (12: the
streak rules on a real member's upload dates), `scripts/dev/december-sql-check.sh` (30: the
release stamp, "remove my video", the team board, the admin-only settings),
`node scripts/dev/team-page-check.mjs http://localhost:3001 [dir]` (50 browser checks
of team pages, channel results and the admins' channel overview),
`node scripts/dev/december-check.mjs http://localhost:3001 [dir]` (69 browser checks of
the release and collaborator question in the upload flow, the two tabs, "remove my
video" both ways, the team board and its mention emails, and the shared sheet, which
is a CSV server the script runs; build with `IMPACT_SHEET_TEST_HOST=127.0.0.1:3995`
and no Turnstile key; it uploads through the real flow as a signed-in member, which
needs no captcha),
`node scripts/dev/dashboard-check.mjs http://localhost:3001 [dir]` (51 browser checks of
the dashboard of 2026-12-18 and the invite links: the three cards and their places on a
wide screen and a phone, the streak with a goal changed, Your details, what leads and
admins see besides, the join page signed out, signed in, by email in another browser
(forwarded once, joined only by their own tap), an address someone else typed, already
on the team and with a dead link, the reset, "remove from the team", the email planned
for leads; it sends nothing and asks Instagram nothing),
`node scripts/dev/first-upload-check.mjs http://localhost:3003` (30 browser checks of
the first upload from a browser with NO session, an adult's and a 16-year-old's: the
page's own call to start an anonymous session is answered with the session of a
throwaway account flagged anonymous, nothing goes to the captcha-protected endpoint,
and everything after it is real) and
`node scripts/dev/lead-flow-check.mjs http://localhost:3001 fake-cam.y4m [dir]` (44
browser checks of the team lead application; build and start with
`NEXT_PUBLIC_TURNSTILE_SITE_KEY= NEXT_PUBLIC_SITE_URL=http://localhost:3001`; it counts
"Recent decisions" from what the live data already lists, since a real application was
declined on 2026-10-03). Their
trick for a signed-in browser is the one our emails use: `auth.admin.generateLink`
then `/auth/confirm?token_hash=…`, which is not captcha-protected. Use `localhost`,
not 127.0.0.1, for anything that follows a redirect from a route handler: `next start`
redirects to localhost and the sign-in cookie does not follow across hostnames.

### Data model and rules

- `profiles` mirrors `auth.users` (trigger). `role` is `member` or `admin`. Admin is
  granted automatically to emails in `admin_seed_emails`. Since 2026-10-30 the
  `guard_profile_update` trigger stops a signed-in person changing their own `role`,
  `email`, `is_anonymous` or `created_at` (the update policy covers every column, so
  until then any account could have promoted itself to admin with one REST update;
  found while adding dashboard columns, applied to production the same hour;
  `scripts/dev/profiles-guard-check.sh` runs 8 rolled-back checks). Admins and callers
  with no user id (service role, auth triggers) are not restricted. The same trigger
  keeps the upload goal's clock (`upload_goal`, `upload_goal_set_at`,
  `goal_reminded_for`, plus the optional `phone`; migration
  `20261030120000_dashboard_goals.sql`, which also adds `is_team_member(aid)`,
  `team_overview(aid)`, `team_goal_report(aid)` and the `instagram_stats` table). Managers are rows in
  `area_managers`; `manager_invites` holds emails that have not signed in yet and is
  applied by the same trigger on first sign-in or on anonymous-to-email upgrade.
- Teams (2026-09-17, Travis's request for the Saturday event): `area_members` (team
  membership, distinct from leads) and `team_applications` (`kind` join or start;
  `status` pending/approved/declined; start requests carry `team_name`, `language`,
  `region`, `instagram_handle`; one open request per person per target, enforced by
  partial unique indexes). Members apply from `/my/teams` (requires a real account;
  anonymous sessions are sent to sign in). Join requests are decided by the team's
  leads, start requests by admins, both on `/review/requests` (linked with a count
  from `/review` and `/admin`). Decisions go through the security-definer function
  `decide_team_application(app_id, approve, note)`, which checks who may decide and
  creates the membership, or the team plus its lead (+ member), in the same
  transaction; there is no update policy on the table. A join request can carry
  `wants_lead` ("I'd like to lead this team"); only an admin can approve a join
  request `as_lead` (4th argument), which also inserts `area_managers` with
  `notified_at` set so the approval email is the one that says "you are now a lead".
  Proposing a team whose language an active team already covers is refused by the
  server action (one team per language keeps language routing unambiguous); the
  applicant is told to ask to join it as a lead instead. Leads can read the profiles
  of applicants to and members of their teams (`profiles_select_for_leads`). Uploads:
  signed-in members (and leads) see their teams as tick-boxes on the language step
  (`myTeams` from `src/app/upload/page.tsx`); a ticked team sets `area_id` directly and
  prefills the language, otherwise routing is by language as before. The thank-you
  screen points at `/my/teams` (or sign-in). Emails (cron): `team_application` to the
  deciders (leads, admins as fallback; grouped per recipient per sweep) and
  `application_outcome` to the applicant; a newly created team's lead gets the
  approval email only (`area_managers.notified_at` is set by the function).
- Team lead applications (2026-10-03, Travis; migration
  `20261003120000_lead_applications.sql`). `lead_applications` is keyed by the EMAIL
  typed in part 1, because it exists before any account does: `email`, `full_name`,
  `phone`, `language`, `audience`, `why`; `started_by` (the session that filled part
  1), `user_id` (the account that proved the address, null until then); `status`
  started -> submitted -> approved | declined; the part-2 video's `video_path` and
  friends; decision and email bookkeeping. One open application per address (partial
  unique index on `lower(email)`). No insert/update policies: everything goes through
  security-definer functions.
  - `lead_start(...)`: callable by any session, anonymous included. A real account
    applies under its own address and may take over an unclaimed application waiting
    on it. A session without an account keeps one unclaimed draft and may correct it,
    address included. An address that already has an open application from someone
    else is left untouched and that application is returned, so the email goes to
    the address's owner and a stranger can neither read nor overwrite it.
  - `lead_claim()`: attaches the open application waiting on the caller's CONFIRMED
    address and returns it (else their latest decided one). `/lead`, `/lead/video`
    and `/my` call it, so it does not matter how the person signed in (the email
    link, Google, an account they already had). No stranded-application problem.
  - `lead_attach_video(path, ...)`: the path must be in the caller's own folder and
    exist in storage; sets `submitted`. One video; no replacing after sending.
  - `decide_lead_application(app_id, approve, note, target_area, new_team_name,
    new_team_language)`: admins only. Approving needs the video; it makes the
    applicant lead and member of `target_area`, or creates a team (refused when an
    active team already covers the language). Declining works at any open stage.
  - Flow. `/lead` (dark shell like `/upload`; `src/app/lead/LeadApply.tsx`): a visitor
    with no session gets an anonymous one in the browser (`signInAnonymously` with the
    Turnstile token), and THAT is the captcha check: the server action
    `startLeadApplication` requires a session, so reaching it means Supabase accepted
    a captcha. No Turnstile secret is needed on our server. The action saves through
    `lead_start`, then mints a sign-in link with the service role
    (`auth.admin.generateLink({ type: "magiclink" })`, which creates the user when the
    address is new and then reports `verification_type: "signup"`) and sends OUR OWN
    "part 2" email through Resend with the link
    `/auth/confirm?token_hash=…&type=<verification_type>&next=/lead/video`. The link
    is built on `NEXT_PUBLIC_SITE_URL`, never on request headers (a forged Host could
    otherwise aim a valid token at another site). Limits: 60 s between sends and 6 per
    application, 40 an hour site-wide. Someone signed in to a real account skips the
    email and goes straight to part 2.
  - `/lead/video` (`requireUser`; `LeadVideo.tsx`): the recorder with no script, or a
    picked file; upload with `uploadFile(..., "lead-")` to `{user_id}/lead-{ts}.ext`
    in the same private bucket, then `lead_attach_video`. The video never enters
    `videos` or the review queue. Answers can be changed (`/lead?edit=1`) until the
    video is sent.
  - Admins: `/review/requests` lists finished applications first (answers, contact
    links, the video through `/api/lead-applications/[id]/playback-url`, a team
    picker that preselects the team sharing the applicant's language, else "A new
    team…"), then unfinished ones and recent decisions. The Review and Admin pages
    count finished applications in their requests link.
  - Emails: "part 2" at once from the action (kind `lead_part2`); from the cron,
    `lead_application` to every admin when the video is in, and `lead_outcome` to the
    applicant (never to an address no account confirmed). The purge cron deletes
    application videos 30 days after the decision. Not built: a reminder for people
    who stop after part 1.
  - Proven on production 2026-10-03 by Landon, with Claude watching the database and
    Resend (`node scripts/dev/lead-watch.mjs`, read-only, one line per change): part 1
    through the real captcha (the leg no script may do), the "part 2" email delivered
    about 7 s after Save, the link confirming the address and attaching the
    application, a 5 s video recorded in Chrome on his Mac, a decline from the admin
    account, and the decision email delivered at the next sweep. Reloading the live
    form mid-way restored all six answers from the draft. NOT exercised live: the
    "application is waiting" email to admins, because he decided before the
    five-minute sweep; it has only been seen as a dry run. Claude itself does not
    submit through a captcha or create accounts on the live site, whatever permission
    is given; `lead-flow-check.mjs` stands in a throwaway account flagged
    `is_anonymous` in the database for that leg.
  - Form wording (Landon, same day): the two parts are spelled out above the fields,
    because the email hint mentioned "part 2" before anything had said what it was.
  - Do not deploy while someone is mid-form or on Team requests: server action ids
    change with each build, so a page opened before the deploy fails its next save
    until it is reloaded (the draft survives the reload).
- `areas` = name + language + optional `instagram_handle`. Since 2026-09-12 (Travis's
  feedback) uploaders do not pick a team: they say the language they will speak
  (`videos.language`). Since 2026-09-17 (tester Braydon: iOS drew the old free-text
  datalist as a dropdown that never opened; Landon: prefer a short list) the language
  step is a list of options: a member's own team(s) first ("My team · …", the default
  for members per Travis), then English, then the languages existing teams cover, then
  "Another language" with a text box. The starting pick follows the phone's language
  (`navigator.language` via `Intl.DisplayNames`; `fil`/`tl` = Tagalog): a covered
  language is preselected, an uncovered one prefills "Another language", else English.
  A team option sets `area_id` directly; a language routes to the single active area
  with that language (`areaForLanguage`), else null = admin queue, and reviewers
  assign the team on the review page.
- Draft kept on the device (2026-09-21, Travis: people "whose browser refreshed" lost
  their script). `src/lib/upload-draft.ts` saves the typed steps (step, hook, body,
  CTA, language, name) to localStorage on every change and drops them once the video is
  in or the person taps "Start fresh"; drafts older than a day are ignored (shared
  phones). A reload lands on the saved step, or on the language step if it happened
  while recording (clips are not kept: tens of MB each), with a "Picked up where you
  left off" note. The server renders the welcome screen; the draft that was there
  when the page loaded is read after hydration (`useInitialSnapshot`, built on
  `useSyncExternalStore` with a null server snapshot) and the flow is remounted with
  it as initial state, which avoids a hydration mismatch and setting state from an
  effect. The value is latched once per mount on purpose: the first version read
  the live draft on every render, so when a server action refreshed the page the
  just-saved draft flipped the key and remounted the form mid-flow (found
  2026-10-03 in the lead form; the upload flow had the same latent fault). On phones a "refresh" is mostly iOS reloading a tab after an
  app switch, or a pull at the top of the page on Android, so the upload page also
  sets `overscroll-behavior-y: contain` on `<html>` (class `no-pull-refresh`) while it
  is on screen. Check: `node scripts/dev/draft-check.mjs <base> fake-cam.y4m <out-dir>`.
- Script builder (hook / body / CTA) is optional at every level (the skip controls are
  outlined buttons under Next since 2026-09-18, not faint links): each step has
  "I'll improvise this part", the first step has "Skip the script, I know what I'll
  say" and the second "Skip the rest of the script", both jumping to the language
  step (Landon, 2026-09-15: many people don't need prompts). A skipped script stores
  `script = null`; the review page then shows "No script. The uploader improvised."
- `videos.status`: pending -> approved -> posted, or pending/approved -> rejected.
  Reviewers may reopen a rejected or approved one (`reopenVideo`, back to pending) and,
  since 2026-10-31, move a posted one back to approved while its file is still there
  (`unpostVideo`: clears the posted fields, `publish_state`, `publish_error` and
  `uploader_notified_status`; nothing on Instagram changes; the page says "Marked as
  posted by hand" when `post_media_id` is null). Marking posted by hand asks "Is it
  live on Instagram already?" first. `script` is `{hook, body, cta}` and doubles as
  the caption.
- Delete (2026-09-15, Landon): the review page has a "Delete this video" link with an
  inline confirm. `deleteVideo` in `src/app/review/actions.ts` deletes the row through
  the caller's session (RLS `videos_delete_manage`: area managers, admins, admins for
  unassigned videos) and only then removes the file with the service role. Uploaders
  cannot delete their own videos; nothing is emailed. `notifications.video_id` nulls out.
- Authorization lives in RLS (`is_admin()`, `can_manage_area()`), not in app code.
  Server actions in `src/app/review/actions.ts` and `src/app/admin/actions.ts` only shape
  the write. The `guard_video_update` trigger stops uploaders changing status.
- **A video row from a browser (2026-12-09, migration
  `20261209100000_guard_video_insert.sql`).** Until that day the insert policy checked
  `user_id = auth.uid()` and nothing else, and the update guard pinned a list of
  columns that had not kept up with the posting ones. So any session, an anonymous one
  included, could insert a row with `status = 'approved'` and `publish_state =
  'queued'` (or queue its own pending video), and the publish cron, which did not look
  at `status`, would have posted it to the team's Instagram unreviewed; `storage_path`
  and `render_path` could name someone else's file (and `playback-url?rendered=1`
  signs `render_path` with the service role). Now both triggers work from a list of
  what IS allowed: `guard_video_insert` keeps the descriptive columns (and
  `uploader_instagram`, `release_version`), sets every other column to its default,
  stamps the release time, and refuses a file outside the caller's folder;
  `guard_video_update` lets an uploader change `language`, `script`, `uploader_name`,
  `uploader_note`, `thumbnail`, `duration_seconds` and the team of their own pending
  video, nothing else. Reviewers and the server (no user id) are not restricted.
  `startPublish` also refuses a video that is not approved. **A new NOT NULL column on
  `videos` needs its default set in `guard_video_insert`, or browser uploads fail** (on
  purpose: a column added later starts closed to uploaders; `ai_review_attempts` was
  the first). Since 2026-12-18 the insert guard is security definer and also reads
  the caller's declared birth date: none on file (or, for an anonymous session, one
  older than six hours) and the upload is refused; under 13 is refused; 13 to 17 stamps
  the row as a minor's waiting for a parent and drops the uploader's Instagram handle
  (`minor` is the second such NOT NULL column). A third trigger, `videos_minor_lock`,
  runs after both guards for every caller (see parental consent under Decisions). Security-definer
  functions that change a video on an uploader's behalf (`claim_uploads`,
  `request_video_removal`) set `app.claiming` to pass the update guard.
- Recorder pipeline (learned the hard way on 2026-09-11 from Landon's iPhone test):
  - The bucket allow-list rejects content types with parameters. MediaRecorder reports
    e.g. `video/mp4;codecs=avc1,mp4a`, so `upload-video.ts` sends `baseMimeType()`.
  - `@ffmpeg/ffmpeg` always starts its worker as an ES module, which can only import the
    ESM core. `scripts/copy-ffmpeg.mjs` ships the ESM core + the library's ESM worker
    into `public/ffmpeg/`, loaded by plain same-origin URLs (no blob URLs).
  - `pickRecorderMimeType()` asks for H.264 + AAC first. Bare `video/mp4` on Chrome means
    VP9-in-MP4, which the stream-copy concat cannot stitch. `mergeClips()` falls back to
    a libx264/aac re-encode if the copy fails.
  - Rotation tags are TRUE (a 2026-09-11 "fix" that stripped them made video sideways
    and was reverted). Research (WebKit source, 2026-09-11): iOS never delivers portrait
    pixels; frames are sensor-oriented with a rotation tag that `<video>`, `drawImage`,
    `videoWidth/Height` and `getSettings()` all honor. Constraints are fitted in SENSOR
    coordinates, so asking for 1080x1920 selects the 4K mode and Trim-crops a sideways
    slice: a wide band with ~32% of the vertical view. Ask for `width 1920, height 1080`
    and the upright phone reports the full frame as 1080x1920. `MediaRecorder` on iOS
    writes the sensor buffer plus a rotation matrix (from the first frame only).
  - Recorder layout (2026-09-12, Travis: "congested"): inside the frame only the script
    (with a small Hide/Show chip top-right), a vertical zoom pill on the right edge, the
    timer bottom-left and the record button; the clip strip with delete buttons sits
    below the frame. The script box is capped at 52% of the frame and scrolls, with a
    "scroll for more" hint while there is more below (2026-09-21: a tester's long
    custom script ran off the frame and would not scroll; the box used to be
    pointer-events-none with no height limit); scripts over 240 characters get a
    slightly smaller font. The built-in hook + body + CTA fits without scrolling.
  - The recorder therefore draws each frame into a 9:16 canvas (`startCanvasCapture`
    in `VideoRecorder.tsx`, rVFC-driven; 8 Mbps asked of every device since 2026-09-21,
    5 for the event) and records that: portrait pixels, no
    rotation metadata, on every device. getUserMedia exposes the front camera's full
    wide field (reads as "0.5x" versus the Camera app), so phones and tablets start at
    1.5x; laptops and desktops start at 1x since 2026-09-18 (Landon on a MacBook: 1.5x
    was far too tight; `isHandheld()` = user agent, plus touch points for iPadOS). The
    user can pick 1x/1.5x/2x either way. Since 2026-09-17 the zoom is applied by the camera
    itself (`applyConstraints({zoom})`, which WebKit implements with
    `setVideoZoomFactor` and Android Chrome supports) whenever `getCapabilities().zoom`
    reports a plain factor range (`min <= 1`, `max >= level`; webcams reporting device
    units like 100..400 are ignored); otherwise the canvas crops and the preview is
    CSS-scaled to match. Handhelds ask the camera for 1920x1080 (sensor coordinates, so
    an upright phone gives 1080x1920); laptops and desktops ask for 3840x2160 and get
    their largest mode, because their frame is landscape and the 9:16 slice is only as
    tall as the frame: 608x1080 from a 1080p webcam (a MacBook's built-in camera), full
    1080x1920 from a 4K one. Everyone asked for 3840x2160 until 2026-09-17, when a tester's
    iPhone ran the 4K pipeline at ~15 fps. (Its 41 s clip also ended its picture at
    32.5 s; that was blamed on the load then and was almost certainly the iOS 26 writer
    bug below.)
  - **iOS 26 frozen picture (event of 2026-09-19, fixed 2026-09-20, proven on Landon's
    iPhone 2026-09-21).** Symptom: the file's picture stops 10 to 24 s in and the sound runs to
    the end; in the MP4 the last video sample is simply given a duration of a minute or
    more, so both tracks report the same length. It hit 11 of the 12 iPhones on iOS 26
    (Safari and Chrome; the twelfth clip was 17 s); the one iPhone on iOS 18 recorded
    147 s intact; no Android. Safari 26 freezes the OS token in its user agent at
    `18_6`/`18_7`, so read `Version/26.x`, not `iPhone OS`. Cause: we called
    `rec.start()` with no timeslice. WebKit then holds every encoded frame in memory and
    writes the whole recording in one burst at `stop()`; on iOS 26 the MP4 writer chokes
    on the burst and drops the rest of the picture while keeping the sound (WebKit bugs
    299164 and 320943; 315091 reproduces it with a plain camera, no canvas, still open).
    It was never the canvas, the camera, GC or load: the draw loop ran at 30/s with no
    stall in every case, which is why the 2026-09-17 watchdog saw nothing. The tester
    freeze of 2026-09-17 (video 32.5 s of 40.8 s) was almost certainly the same bug, not
    the 4K load it was blamed on. Fix: **`rec.start(SLICE_MS)` with 1 s slices, never
    `rec.start()`**; frames are then written every second through the working path.
    Safari sends empty slices in between (skipped). Three nets behind it, because the
    page cannot see the loss happen: (1) `src/lib/mp4-tracks.ts` `readPicture()` reads
    the finished clip's frame times on the device (moof/trun or stts, headers only, a few
    ms) and finds the longest time one frame is held; over 1.5 s the clip gets a red
    "froze" badge and the uploader is told to retake it or to record with the camera app
    and use "Upload a video I already have"; (2) the same check on the final file goes
    up as `capture_meta.picture` and the review page prints a red line when it is bad;
    (3) `src/lib/picture-watch.ts` watches the slice sizes while recording and ends a
    clip whose file grows by sound alone for 6 s (checked by
    `node scripts/dev/picture-watch-check.mjs`). Proof on a phone in hand (2026-09-21):
    `/upload?rec=unsliced` records the old way on purpose, in one piece, with a red
    "Test: old recorder, may freeze" chip in the frame. On an iOS 26 phone a clip of
    40 s or more should come back with the red "froze" badge (the old bug, and the
    safety net catching it), and the same clip on the normal link should not. Uploads
    from it carry `capture_meta.unsliced` and the review page and the audit label them
    as a test, so a freeze there is never read as the fix failing. If the unsliced clip
    does NOT freeze, that phone never had the bug and its clean recordings prove
    nothing. Never link to it. Result 2026-09-21, Landon's iPhone on iOS 26.6.1:
    unsliced froze 11 s in, and the clip got the red "froze" badge and the message, so
    the on-device file check is proven on a real iPhone too; sliced, 60 s and 20 s
    clips were clean. Keep the switch: it
    is how to find out whether a later iOS has fixed the bug. Audit stored files with
    `node scripts/dev/freeze-audit.mjs [since]` (ffprobe packet times, read-only) and
    local files with `node scripts/dev/mp4-tracks-check.mjs f.mp4`.
    `node scripts/dev/picture-backfill.mjs [--write] [--all] [since]` (2026-10-21) reads
    stored recordings with the recorder's own reader through HTTP range requests on a
    signed URL (box headers only, a few reads per file) and with `--write` stores the
    result as `capture_meta.picture` (with `audited` = the date) on recordings that
    never had the device check; `--all` re-reads checked ones for comparison, never
    overwriting. Run 2026-10-21: 16 unchecked, all from 2026-09-19, 8 frozen. The
    reader ignores a frame duration of 0xFFFFFFFF (unclosed frame) since that day.
  - Two pipelines (2026-09-20). `canvas` is the default everywhere and is what the
    field has proven. `camera` (opt-in: `/upload?rec=camera`) hands MediaRecorder the
    camera's own stream when the frame is already a 9:16 portrait and any zoom is the
    camera's; without camera zoom it records at 1x and hides the zoom pill. It skips
    drawImage and the canvas readback (through the canvas the event's iPhones wrote 21
    to 27 fps and three cheap Androids 8 to 10 fps). An iPhone file is then landscape
    pixels plus a -90 rotation matrix, like the Camera app's; the ffmpeg.wasm stream-copy
    merge keeps the matrix (tested with synthetic clips; `restoreMp4Orientation` repairs
    it if a build ever drops it). Tested only with Chrome's fake camera so far, never on
    a phone: that is why it is opt-in. `capture_meta.pipeline` says which one recorded.
  - Merge and track order (2026-09-20): Chrome writes a recording's tracks in whichever
    order their first data arrived, so clips from one session can be video+audio and
    audio+video. ffmpeg's concat pairs streams by position, and the mismatched clip was
    lost from the merged file while ffmpeg reported success (2 of 8 two-clip runs in
    desktop Chrome; nothing stored was affected, the only merged upload so far came
    from an iPhone). `mergeClips` now reads each clip's track order and rewrites the odd
    ones (stream copy) in the first clip's order before the concat.
  - Thumbnails (2026-09-20): they show what the file shows, the same 9:16 crop and the
    true image. The preview is a CSS mirror, the recording never was, and thumbnails
    used to copy the mirror, so posters in the review queue flipped when played. Files
    picked with "Upload a video I already have" get a thumbnail too
    (`src/lib/video-thumb.ts`: hidden muted element, played, first frame about 1 s in;
    "" when the browser cannot decode the file). On 2026-09-20 the 27 thumbnails stored
    before the fix were un-mirrored in the database (checked against the videos' first
    frames) and the 5 picked files without one got theirs from the stored file with
    ffmpeg. Flipping again would undo it: never re-run that.
  - Freeze defences (2026-09-17): the preview `<video>` has no `autoplay` attribute
    (iOS pauses autoplaying elements it decides are off screen, and WebKit bug 230922
    froze autoplaying MediaStream elements outright); `play()` is called by us and again
    on any `pause` event. The rVFC callback is re-armed before `drawImage` so a throw
    cannot break the chain. A 100 ms watchdog repaints the last frame when no new frame
    arrived for 250 ms, so the recorded video track can never end before the audio, and
    it logs the stall. Track `mute`/`unmute`/`ended` events are logged too.
  - Audio (2026-09-17, tester: "sounds worse than my phone's camera"): the mic is
    requested with `echoCancellation`, `noiseSuppression` and `autoGainControl` all
    false. On iOS the default (echo cancellation on) selects WebKit's voice-processing
    audio unit, i.e. phone-call audio; with it off WebKit uses a plain non-VPIO unit
    (confirmed in `CoreAudioCaptureSource.cpp`). Nothing plays back while recording, so
    there is no echo to cancel. `audioBitsPerSecond` is 192 kbps (iOS already gave
    ~186 kbps AAC mono; Chrome's default is lower).
    **Loudness, measured 2026-10-15** (Landon asked whether we touch the volume; a lead
    had found videos quiet): nothing in the pipeline changes the level, and the 09-17
    change above removed the only thing that did. `node scripts/dev/loudness-audit.mjs
    [since]` (read-only, ffmpeg EBU R128 on every stored file) over the 78 files since
    09-10: iPhone recordings (45) median -43.8 LUFS, range -59.5 to -19.8, peaks around
    -20 to -30 dBFS; Android (22) median -27.9; files from camera apps (11) median
    -23.6; speech on social video sits at -16 to -20. So iPhone browser recordings are
    15 to 25 dB quieter than the same people on Android or in their camera app: a mic
    gain problem, not a speaking problem. Cause, from the WebKit source
    (Source/WebCore/platform/mediastream/cocoa/CoreAudioCaptureUnit.cpp,
    `setupAudioUnit`: `m_shouldUseVPIO = enableEchoCancellation()`; `createAudioUnit`:
    VoiceProcessingIO when true, RemoteIO otherwise on iOS): the unit is chosen by echo
    cancellation alone, WebKit sets no gain-control property anywhere, so
    `autoGainControl` does nothing on iPhones by itself; with echo cancellation off
    the raw RemoteIO mic comes in low and nothing levels it. Options, none built yet:
    (a) gain in the recorder through Web Audio (GainNode plus a compressor as limiter,
    MediaStreamDestination feeding MediaRecorder; the 20 dB of headroom means no
    clipping), with a live level meter; (b) echo cancellation back on for iPhones
    (VPIO's AGC, loud again but the phone-call sound the tester disliked); (c) a
    server-side ffmpeg loudnorm pass, which also fixes stored and uploaded files but
    needs the worker we avoided. Instagram's own normalisation is claimed by third
    parties (about -14 LUFS) but undocumented, and cannot be expected to lift -44.
  - Diagnostics: every recording uploads `videos.capture_meta` (type `CaptureMeta` in
    `src/lib/capture-meta.ts`): device/browser from the UA, camera frame size, canvas
    size, codec, the data rate asked for (`askedBitrate`), achieved fps, zoom and whether the camera or the canvas did it, clip
    count, seconds of repeated frames, and timestamped events (frames stopped/resumed,
    preview paused, track muted). The review page prints it under the uploader line, so
    the next "it froze" report can be read there instead of pulling the file apart.
    The capture size is also logged to the console (`[recorder] camera WxH …`).
    Diagnose files with `node scripts/dev/mp4-orientation-check.mjs f.mp4`, by
    extracting frames with and without `-noautorotate`, and with
    `ffprobe -select_streams v:0 -show_entries frame=pts_time` (compare the last video
    pts with the last audio packet pts; a video track that ends early plays as a freeze).
  - Full-flow test with a fake camera (exercises the portrait crop, merge, and upload
    through the real UI): build, `npx next start -p 3001`, then
    `node scripts/dev/headless-upload-flow.mjs http://127.0.0.1:3001 fake-cam.y4m`
    where the y4m comes from `ffmpeg -f lavfi -i testsrc2=size=640x360:rate=30 -t 3
    -pix_fmt yuv420p fake-cam.y4m`. It uploads as `uploader_name = headless-flow`;
    delete that row, file, and anonymous user afterwards. Options: `--no-upload` stops
    at the review step (no captcha juggling), `--save out.mp4` writes the recorded file
    for ffprobe, `--clip-seconds 25` for long takes, `--query rec=camera` with a
    360x640 y4m for the camera pipeline. Run long tests under `caffeinate -dimsu`: the
    Mac slept mid-run once and the recording lost ten seconds. Clips from disk go
    through the real merger with `node scripts/dev/headless-merge-files.mjs
    http://127.0.0.1:3001/dev/merge a.mp4 b.mp4` (reports orientation before and after);
    the `/dev/merge` page also inspects one file (thumbnail plus frozen-picture check).
  - Self test: `ENABLE_DEV_PAGES=1 npx next build && ENABLE_DEV_PAGES=1 npx next start -p 3001`
    then `node scripts/dev/headless-merge-test.mjs http://127.0.0.1:3001/dev/merge`
    (records two synthetic clips in this Mac's Chrome via playwright-core, merges,
    uploads as `uploader_name = dev-merge-test`; delete those rows afterwards). The
    `/dev/merge` page 404s unless `ENABLE_DEV_PAGES=1`, which Vercel never sets. Do not
    run it against `next dev`: the HMR socket fails under the tool sandbox and reloads
    the page mid-test.
- Upload resilience (2026-09-18): `uploadVideo` tries up to three times, each with a
  fresh path and signed URL, aborts an attempt that makes no progress for 45 s, and
  retries only on network errors and 408/425/429/5xx; "too large" and other 4xx fail
  at once with a plain message. A lost response can orphan an object (accepted). The
  upload and the live camera hold a screen wake lock where the browser has one, and
  the progress line says to keep the page open.
- Files: private `videos` bucket at `{user_id}/{ts}.{ext}`, 500 MB cap. Playback is a
  1-hour signed URL from `/api/videos/[id]/playback-url` using the caller's session.
  `/api/cron/purge` (daily, `CRON_SECRET` bearer) deletes files 7 days after posted or
  rejected and sets `file_purged_at`.
- `src/proxy.ts` forwards a stray `/?code=` (Supabase site-URL fallback) to
  `/auth/callback` so sign-in still completes if the allow list ever misses.
- Email links use token hashes, not PKCE codes, so they work on any device (people
  upload from a phone and read mail on a laptop). `/auth/confirm?token_hash=&type=&next=`
  calls `verifyOtp`. A dead link is not a dead end (2026-10-03): the tokens work once
  and for a limited time, so on failure someone already signed in on the device just
  continues to `next`, and anyone else goes to `/login?next=…` with a plain message. The Supabase templates "Magic link or OTP" (type=magiclink),
  "Confirm sign up" (type=signup) and "Change email address" (type=email_change, the
  anonymous-to-account upgrade) were rewritten 2026-09-11 with Assigned To Labor
  wording and point at that route. Edited in the dashboard: subject input id
  `MAILER_SUBJECTS_*`, body via `window.monaco.editor.getModels()[0].setValue()`.
- Email sending: Supabase custom SMTP via Resend (host smtp.resend.com:465, user
  `resend`, password = the Resend API key, sender no-reply@assignedtolabor.org). Resend
  domain `assignedtolabor.org` (id bd5e0fee-ae29-42c7-8b93-f8bd6dcdbd56, us-east-1) with
  DKIM/SPF/MX/CNAME records at Namecheap. VERIFIED 2026-09-12 after ~14 hours of
  "pending" with provably correct DNS (Amazon-side delay; re-creating the domain issued
  the same DKIM key). A magic-link test was delivered. A parallel `.com` registration
  was deleted, unused.
- Anonymous upload: `signInAnonymously()` on submit; "Keep me posted" calls
  `updateUser({email})`, which turns the same user into a real account after they
  confirm. Anonymous sessions are redirected away from /review and /admin but may see /my.
- Stranded uploads (2026-09-17): two of two testers typed their email on the
  thank-you screen and then tapped "Sign in" instead of the confirmation link, which
  made a new, empty account while the video stayed with the anonymous user (whose
  `auth.users.email_change` still holds the typed address). `/my` now calls
  `claimable_uploads()` (security definer: videos of anonymous users whose pending
  email equals the caller's confirmed email, not yet declined) and shows "Is this
  yours?" with `claim_uploads()` / `decline_uploads()` (`videos.claimed_from`,
  `videos.claim_declined_at`). The claim runs with `app.claiming = on`, which
  `guard_video_update` honours. The confirmation-link path still works as before.
- Notifications (2026-09-11): `/api/cron/notify` runs every 5 minutes (Vercel cron,
  `CRON_SECRET` bearer) and sends through Resend via `src/lib/email.ts`:
  managers get one email per sweep listing new pending videos in their areas (admins
  when an area has no managers or the video has no area); uploaders with a confirmed
  email hear when a video is posted or not selected; people added as managers or
  invited by email are told. Bookkeeping columns: `videos.managers_notified_at`,
  `videos.uploader_notified_status`, `area_managers.notified_at`,
  `manager_invites.notified_at`; every send is logged in `notifications`. Items are
  marked only after Resend accepts the message, so failures retry next sweep.
  A recipient gets at most one `new_videos` digest per 30 minutes
  (`DIGEST_MIN_MINUTES`); a video whose recipients include a throttled one stays
  pending and rides the next digest. `?dry=1` returns the plan without sending. Test: `node scripts/dev/notify-dryrun.mjs`
  against a local `next start -p 3001`. PostgREST joins from `videos` to `profiles`
  must name the FK (`profiles!videos_user_id_fkey`): the table has three links to it.
  Email paragraphs are HTML: since 2026-10-03 everything a person typed (names, notes,
  team names) goes through `escapeHtml` in the cron and in the lead email; `Outgoing`
  takes an optional `footer`, used for mail to people who have no role (uploaders,
  people asking to join a team, lead applicants) instead of the default "because of
  your role" line.
- `guard_video_update` lets callers with no user id through (service role, migrations);
  it only constrains authenticated uploaders. Fixed 2026-09-11 after it blocked a
  migration and would have blocked the purge cron.
- Branding: the logo is a navy + gold wheat sheaf (Midjourney, 2026-09-11). Source in
  `public/brand/logo-full.png` (1146x1523 RGBA, transparent), web size in
  `public/brand/logo.png` (720 tall). Favicon `src/app/icon.png` and manifest icon
  `public/brand/icon-256.png` are the whole sheaf on a transparent square (Landon
  rejected a cropped-ear favicon 2026-09-11); `src/app/apple-icon.png` is the sheaf on
  the cream background.
  `src/components/Mark.tsx` renders the logo at a given height. Social preview is
  generated by `src/app/opengraph-image.tsx` (`twitter-image.tsx` re-exports it) and
  embeds the logo as a data URL. Palette follows the logo: navy `#002850` (accent),
  gold `#e09838` in the art, `#c98a2f` for gold text so it stays legible.
- Bot protection (2026-09-12): Cloudflare Turnstile widget "Assigned To Labor"
  (Landon's Cloudflare account, Managed mode, hostnames assignedtolabor.org, localhost,
  vercel.app). `src/components/Turnstile.tsx` renders the challenge on the upload
  review step and the magic-link form; the token goes to Supabase as `captchaToken`
  on `signInAnonymously` and `signInWithOtp`. Enforcement is Supabase's: Authentication
  -> Attack Protection -> Captcha -> Turnstile with the secret key (only Landon types
  it). ENFORCED since 2026-09-15: `node scripts/dev/captcha-check.mjs` shows both
  `signInAnonymously` and `signInWithOtp` rejected without a token ("captcha
  protection: request disallowed"), and a real upload through the live site with the
  widget succeeded the same day. Without `NEXT_PUBLIC_TURNSTILE_SITE_KEY` the widget is
  absent, so local builds and the headless tests run with
  `NEXT_PUBLIC_TURNSTILE_SITE_KEY= npx next build`. With enforcement on,
  `scripts/dev/e2e-live.mjs` and the headless flow cannot sign in anonymously against
  the live project; switch captcha off in Supabase for a test run and back on after.
- Env vars (names only): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
  `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET` (2026-10-13, the Instagram product's own
  id and secret, not the Meta app's; see "Meta app" under Account setup),
  `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SITE_URL`, `CRON_SECRET`, `RESEND_API_KEY`,
  `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `ELEVENLABS_API_KEY`, `ANTHROPIC_API_KEY` (2026-10-15,
  AI captions; optional `CAPTION_MODEL`; since 2026-12-09 the AI lead uses the same key,
  with optional `REVIEW_MODEL` and `AI_REVIEW_DISABLED=1`; tests only:
  `IMPACT_SHEET_TEST_HOST`), `RENDER_DISABLED` and `RENDER_TEST_HOOKS`
  (2026-11-01, optional; see "Captions drawn into the video"), `INSTAGRAM_INSIGHTS` (2026-10-30, optional,
  `1` asks for the insights permission at Connect; see Dashboard under Decisions).
  Template in `.env.example`.

## Working rules for Claude in this repo

- Update this file when any decision above is made, and keep the Status section dated.
- Do not put secrets in the repo; only env var names. Template goes in `.env.example`.
- Every schema change ships as a migration file in the repo, never a dashboard paste.
- Nothing deploys straight to production from a laptop; deploys come from `main`.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
