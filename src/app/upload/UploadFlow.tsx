"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import ParentAsk from "@/components/ParentAsk";
import Turnstile, { TURNSTILE_SITE_KEY } from "@/components/Turnstile";
import VideoRecorder, { type Capture } from "@/components/VideoRecorder";
import { ageBand, ageFrom, isoBirthDate, MONTHS, readAgeHold, setAgeHold, type AgeBand, type AgeStatus } from "@/lib/age";
import { areaForLanguage, normalizeLanguage } from "@/lib/languages";
import { cleanInstagramHandle, RELEASE_AGREE, RELEASE_AGREE_MINOR, RELEASE_POINTS, RELEASE_POINTS_MINOR, RELEASE_TITLE, RELEASE_VERSION } from "@/lib/release";
import { CONSENT, CTAS, HOOKS, TEMPLATES, fillTemplate } from "@/lib/script";
import { createClient } from "@/lib/supabase/client";
import { areaLabel, type Area, type AreaSummary, type Script } from "@/lib/types";
import { uploadVideo } from "@/lib/upload-video";
import { clearDraft, draftHasContent, readDraft, saveDraft, type Draft } from "@/lib/upload-draft";
import { useInitialSnapshot } from "@/lib/use-initial-snapshot";
import { thumbnailFromFile } from "@/lib/video-thumb";

/** "tooyoung" is the stop for someone under 13; it is not a step on the way anywhere. */
type Step = "welcome" | "consent" | "hook" | "body" | "cta" | "language" | "record" | "review" | "done" | "tooyoung";
const ORDER: Step[] = ["welcome", "consent", "hook", "body", "cta", "language", "record", "review", "done"];

/**
 * `released`: this person (or this browser's anonymous session) already agreed to the current release.
 * `myInstagram`: the handle they gave before. `age`: what the server knows of their age: "unknown"
 * means the flow asks (always, for an anonymous session: a phone gets passed around).
 */
type Props = { areas: Area[]; myTeams: AreaSummary[]; signedIn: boolean; released: boolean; myInstagram: string | null; age: AgeStatus };

/**
 * The guided quick-upload flow: consent (two things to understand, the birth date, then
 * the release: src/lib/release.ts, once per adult), a three-step script builder (hook, body,
 * call to action), language (and, for members, their team; and whether to invite their
 * own Instagram account as a collaborator on the post), record or choose a file,
 * upload. Anonymous: a Supabase anonymous session is created on submit; the uploader
 * can attach an email afterward to keep the video in an account.
 *
 * Age (2026-12-18, Travis; src/lib/age.ts): every upload asks a birth date. Under 13 the
 * flow stops, and the phone shows that stop for a day. From 13 to 17 the person records
 * and sends as usual, and the thank-you screen then asks for a parent's email: the video
 * waits until the parent agrees. The date is declared to the database just before the
 * file goes up (an anonymous visitor has no session until then); the database works the
 * age out itself and stamps the video. The date is never kept in the draft.
 *
 * A draft of the typed steps is kept on the device (src/lib/upload-draft.ts). The
 * server renders the welcome screen; the draft that was there when the page loaded is
 * read on the client after hydration (useInitialSnapshot) and the flow is then
 * remounted (the key) with it as its initial state. That avoids both a hydration
 * mismatch and setting state from an effect, and the flow never remounts again when
 * the draft changes underneath it.
 */
export default function UploadFlow(props: Props) {
  const stored = useInitialSnapshot(readDraft);
  // The device latch after an under-13 answer, read like the draft: after hydration, once.
  const held = useInitialSnapshot(readAgeHold) === true;
  const [fresh, setFresh] = useState(false);
  const draft = fresh || held ? null : stored;
  return <Flow key={held ? "held" : fresh ? "fresh" : draft ? "draft" : "new"} {...props} held={held} draft={draft} onStartFresh={() => { clearDraft(); setFresh(true); }} />;
}

/**
 * Where a restored draft lands. A recording cannot be restored, so those steps go back to
 * the language step; and a draft goes back to the "before you start" screens when
 * something they ask is not on the device: the birth date (never kept), or a release
 * that was not agreed yet.
 */
function stepFromDraft(d: Draft | null, mustAnswer: boolean): Step {
  if (!d) return "welcome";
  const s = d.step as Step;
  if (mustAnswer && s !== "welcome") return "consent";
  if (s === "record" || s === "review") return "language";
  return ORDER.includes(s) && s !== "done" ? s : "welcome";
}

type Screen = { kind: "text"; text: string } | { kind: "age" } | { kind: "minor" } | { kind: "release" };

function Flow({ areas, myTeams, signedIn, released, myInstagram, age, held, draft, onStartFresh }: Props & { held: boolean; draft: Draft | null; onStartFresh: () => void }) {
  const supabase = useMemo(() => createClient(), []);
  const fileRef = useRef<HTMLInputElement>(null);

  // Age: asked unless the server already knows it. `band` is the answer (the device's sum; the database does its own).
  const askAge = age === "unknown";
  const [born, setBorn] = useState({ y: "", m: "", d: "" });
  const [band, setBand] = useState<AgeBand | null>(askAge ? null : (age as AgeBand));
  const minor = band === "minor";
  // The "before you start" screens: the two things to understand, the birth date, a word
  // for someone under 18, and the release (once per adult; with every video for a minor,
  // whose own agreement a parent's must join).
  const releaseFor = (b: AgeBand | null) => !released || b === "minor";
  const needsRelease = releaseFor(band);
  const screens: Screen[] = [
    ...CONSENT.map((text): Screen => ({ kind: "text", text })),
    ...(askAge ? [{ kind: "age" } as Screen] : []),
    ...(minor ? [{ kind: "minor" } as Screen] : []),
    ...(needsRelease ? [{ kind: "release" } as Screen] : []),
  ];
  const consentScreens = screens.length;
  const [agreed, setAgreed] = useState(!!draft?.releaseAgreed);
  const mustAnswer = askAge || minor || (!released && !draft?.releaseAgreed);
  const [step, setStep] = useState<Step>(() => (held || age === "under13" ? "tooyoung" : stepFromDraft(draft, mustAnswer)));
  // Where a restored draft was, when it had to come back here first (a reload loses the birth
  // date, which is never kept): once these screens are answered again the flow returns there.
  const [resume, setResume] = useState<Step | null>(() => { const s = mustAnswer ? stepFromDraft(draft, false) : "welcome"; return s === "welcome" || s === "consent" ? null : s; });
  // A draft from further on comes back to the first screen that needs an answer; one saved on these screens never lands past it.
  const [consentIdx, setConsentIdx] = useState(() => (!draft || draft.step === "welcome" ? 0 : draft.step === "consent" ? Math.min(draft.consentIdx ?? 0, CONSENT.length) : CONSENT.length));
  // The screen on show. The list can get shorter under a saved index (an answer changed), so it is clamped.
  const idx = Math.min(consentIdx, screens.length - 1);
  const screen = screens[idx];
  const [videoId, setVideoId] = useState<string | null>(null);
  const [hook, setHook] = useState<string | null>(draft?.hook ?? null);
  const [hookCustom, setHookCustom] = useState(draft?.hookCustom ?? "");
  const [tplKey, setTplKey] = useState<string | null>(draft?.tplKey ?? null);
  const [blanks, setBlanks] = useState<string[]>(draft?.blanks ?? ["", ""]);
  const [bodyCustom, setBodyCustom] = useState(draft?.bodyCustom ?? "");
  const [cta, setCta] = useState<string | null>(draft?.cta ?? null);
  const [ctaCustom, setCtaCustom] = useState(draft?.ctaCustom ?? "");
  // "Picked up where you left off" shows on the restored step until the person moves on.
  const [restoredNote, setRestoredNote] = useState(!!draft && stepFromDraft(draft, needsRelease) !== "welcome");
  // Where the video goes: "team:<id>" (a member's own team, the default for members,
  // per Travis 2026-09-17), "lang:<Language>" (English, or a language some team
  // covers), or "other" with a typed language. Free text was a datalist until
  // 2026-09-17; iOS Safari drew it as a dropdown that never opened (tester report).
  // Starting point: a member's own team; otherwise the phone's language (Landon,
  // 2026-09-17): a phone set to Tagalog preselects Tagalog, one set to Spanish with no
  // Spanish team preselects "Another language" with Spanish typed in; else English.
  // Read once, lazily: the language step is not in the server-rendered HTML, so the
  // client-only guess cannot cause a hydration mismatch.
  const [start] = useState(() => startingDestination(myTeams, areas));
  // A drafted destination is kept only if it is still on offer (teams can change, and signing in changes the list).
  const [dest, setDest] = useState<string>(() => (draft && isOffered(draft.dest, myTeams, areas) ? draft.dest : start.dest));
  const [otherLanguage, setOtherLanguage] = useState(draft?.otherLanguage ?? start.other);
  const selectedTeam = dest.startsWith("team:") ? myTeams.find((t) => t.id === dest.slice(5)) ?? null : null;
  const language = selectedTeam ? selectedTeam.language : dest.startsWith("lang:") ? dest.slice(5) : normalizeLanguage(otherLanguage);
  const teamLanguages = [...new Set(areas.map((a) => a.language.trim()))]
    .filter((l) => l.toLowerCase() !== "english" && !myTeams.some((t) => t.language.trim().toLowerCase() === l.toLowerCase()));
  // Order: a member's own team(s), then English (most recordings), then the languages
  // existing teams cover, then free text.
  const destinations = [
    ...myTeams.map((t) => ({ value: `team:${t.id}`, label: `My team · ${areaLabel(t)}` })),
    ...(myTeams.some((t) => t.language.trim().toLowerCase() === "english") ? [] : [{ value: "lang:English", label: "English" }]),
    ...teamLanguages.map((l) => ({ value: `lang:${l}`, label: l })),
    { value: "other", label: "Another language" },
  ];
  const languageReady = language.length >= 2;
  const [name, setName] = useState(draft?.name ?? "");
  // "Collaborate with my personal account" (2026-12-09, Travis): Instagram invites that
  // account when the Reel is posted. Ticked from the start for someone who said yes before.
  const [collab, setCollab] = useState(draft?.collab ?? !!myInstagram);
  const [instagram, setInstagram] = useState(draft?.instagram ?? (myInstagram ? `@${myInstagram}` : ""));
  // Not for someone under 18: a minor's own account is not tagged on a public post.
  const handle = collab && !minor ? cleanInstagramHandle(instagram) : null;
  const collabReady = minor || !collab || !!handle;
  const [capture, setCapture] = useState<Capture | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [email, setEmail] = useState("");
  const [emailState, setEmailState] = useState<"idle" | "busy" | "sent" | "error">("idle");
  const [emailError, setEmailError] = useState("");
  const [dims, setDims] = useState<{ w: number; h: number; d: number } | null>(null);
  const [captcha, setCaptcha] = useState<string | null>(null);

  const tpl = TEMPLATES.find((t) => t.key === tplKey) ?? null;
  const script: Script = {
    hook: hook === "custom" ? hookCustom.trim() || null : hook,
    body: tplKey === "custom" ? bodyCustom.trim() || null : tpl ? fillTemplate(tpl, blanks) : null,
    cta: cta === "custom" ? ctaCustom.trim() || null : cta,
  };
  const teleprompter = [script.hook, script.body, script.cta].filter(Boolean).join(" ");

  function go(next: Step) { setError(""); setRestoredNote(false); setStep(next); }

  // Keep the typed steps on the device; drop them once the video is in. Reads and
  // writes happen only on the client, after hydration (this is an effect).
  useEffect(() => {
    if (step === "done" || step === "tooyoung") { clearDraft(); return; }
    // While a restored draft is back on the first screens, it keeps the place it will return to.
    const d = { step: step === "consent" && resume ? resume : step, consentIdx, hook, hookCustom, tplKey, blanks, bodyCustom, cta, ctaCustom, dest, otherLanguage, name, releaseAgreed: agreed, collab, instagram };
    if (draftHasContent(d)) saveDraft(d);
  }, [step, resume, consentIdx, hook, hookCustom, tplKey, blanks, bodyCustom, cta, ctaCustom, dest, otherLanguage, name, agreed, collab, instagram]);
  // No pull-to-refresh on this page (Android Chrome, iOS 16+): a pull at the top of a
  // form reloaded the page for some people at the 2026-09-19 event.
  useEffect(() => {
    document.documentElement.classList.add("no-pull-refresh");
    return () => document.documentElement.classList.remove("no-pull-refresh");
  }, []);
  /** Skip the remaining script prompts: the uploader knows what they will say. */
  function skipScript() {
    setHook(null); setTplKey(null); setCta(null);
    go("language");
  }
  function back() { const i = ORDER.indexOf(step); if (i > 0) go(ORDER[i - 1]); }
  /** On from one "before you start" screen to the next, or to the script. `b`: the age just answered. */
  function advance(b: AgeBand | null = band) {
    const count = CONSENT.length + (askAge ? 1 : 0) + (b === "minor" ? 1 : 0) + (releaseFor(b) ? 1 : 0);
    setError("");
    if (idx + 1 < count) { setConsentIdx(idx + 1); return; }
    go(resume ?? "hook");
    // Back where a restored draft was: the note (and its "Start fresh") shows there, as it would have without the detour.
    if (resume) { setRestoredNote(true); setResume(null); }
  }
  /** The stop for someone under 13: this phone shows it for a day, and nothing they typed is kept. */
  function stopTooYoung() {
    setAgeHold();
    clearDraft();
    setCapturePreview(null);
    go("tooyoung");
  }
  function answerAge() {
    const y = Number(born.y), m = Number(born.m), d = Number(born.d);
    const years = ageFrom(y, m, d);
    const iso = isoBirthDate(y, m, d);
    if (years === null || !iso) { setError("That date does not look right."); return; }
    const b = ageBand(years);
    setBand(b);
    if (b === "under13") {
      // With a session already (signed in, or this browser sent a video before) the server blocks it too.
      void supabase.auth.getSession().then(({ data }) => { if (data.session) void supabase.rpc("declare_birth_date", { born: iso }).then(() => {}, () => {}); });
      stopTooYoung();
      return;
    }
    advance(b);
  }

  function setCapturePreview(c: Capture | null) {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setDims(null);
    setCapture(c);
    setPreviewUrl(c ? URL.createObjectURL(c.file) : null);
  }
  function onPickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (!f.type.startsWith("video/")) { setError("Please choose a video file."); return; }
    setCapturePreview({ file: f, thumbnail: "", durationSeconds: 0 });
    go("review");
    // Picked files get a thumbnail too, made in the background; the review queue showed blank tiles without one.
    void thumbnailFromFile(f).then((t) => { if (t) setCapture((c) => (c && c.file === f && !c.thumbnail ? { ...c, thumbnail: t } : c)); });
  }

  async function submit() {
    if (!capture || uploading) return;
    setUploading(true); setError(""); setProgress(0);
    let lock: WakeLockSentinel | null = null;
    try { lock = (await navigator.wakeLock?.request("screen")) ?? null; } catch { /* unsupported or refused */ }
    try {
      let { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        const { data, error: anonErr } = await supabase.auth.signInAnonymously({ options: { captchaToken: captcha ?? undefined } });
        if (anonErr) { window.turnstile?.reset(); setCaptcha(null); throw new Error(anonErr.message); }
        session = data.session;
      }
      if (!session) throw new Error("Could not start a session. Please try again.");
      // The birth date goes to the database now, just before the file: it works the age out
      // itself and stamps the video (a minor's waits for a parent). Its answer is the one that counts.
      let sure: AgeBand | null = band;
      if (askAge) {
        const iso = isoBirthDate(Number(born.y), Number(born.m), Number(born.d));
        if (!iso) { setUploading(false); setConsentIdx(CONSENT.length); go("consent"); setError("Please tell us your date of birth first."); return; }
        const { data: said, error: ageErr } = await supabase.rpc("declare_birth_date", { born: iso });
        if (ageErr) throw new Error(ageErr.message);
        sure = said as AgeBand;
        if (sure === "under13") { setUploading(false); stopTooYoung(); return; }
        setBand(sure);
      }
      const lang = normalizeLanguage(language);
      const id = await uploadVideo(supabase, session.user.id, capture.file, {
        areaId: selectedTeam?.id ?? areaForLanguage(areas, lang)?.id ?? null,
        language: lang || null,
        script: teleprompter ? script : null,
        uploaderName: name.trim() || null,
        thumbnail: capture.thumbnail || null,
        durationSeconds: capture.durationSeconds || null,
        captureMeta: capture.meta ?? null,
        uploaderInstagram: sure === "minor" ? null : handle,
        releaseVersion: released || agreed ? RELEASE_VERSION : null,
      }, setProgress);
      setVideoId(id);
      // Remember the release and the handle on the person's own profile, so the next upload
      // does not ask again. A courtesy: the video already carries both. Not for someone under
      // 18: they are asked with every video, and the adult wording when they are grown.
      const remember = sure === "minor" ? {} : { ...(!released && agreed ? { release_version: RELEASE_VERSION } : {}), ...(handle && handle !== myInstagram ? { instagram_handle: handle } : {}) };
      if (Object.keys(remember).length) await supabase.from("profiles").update(remember).eq("id", session.user.id).then(() => {}, () => {});
      setUploading(false);
      go("done");
    } catch (e) {
      setUploading(false);
      setError(e instanceof Error ? e.message : "Upload failed. Please try again.");
    } finally {
      lock?.release().catch(() => {});
    }
  }

  async function attachEmail(e: React.FormEvent) {
    e.preventDefault();
    setEmailState("busy"); setEmailError("");
    const { error } = await supabase.auth.updateUser({ email }, { emailRedirectTo: `${window.location.origin}/auth/callback?next=/my` });
    if (error) { setEmailState("error"); setEmailError(error.message); return; }
    setEmailState("sent");
  }

  const stepIdx = ORDER.indexOf(step);
  const showProgress = stepIdx >= 1 && stepIdx <= 6;

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 pb-6 pt-4" style={{ paddingTop: "max(1rem, env(safe-area-inset-top))" }}>
      <input ref={fileRef} type="file" accept="video/*" onChange={onPickFile} className="hidden" />

      {showProgress && (
        <div className="mb-5 flex items-center gap-3">
          <button onClick={step === "consent" && idx > 0 ? () => { setError(""); setConsentIdx(idx - 1); } : back} aria-label="Back" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-xl">‹</button>
          <div className="flex flex-1 gap-1.5">
            {ORDER.slice(1, 7).map((s, i) => <span key={s} className={`h-1 flex-1 rounded-full ${i <= stepIdx - 1 ? "bg-amber-400" : "bg-white/15"}`} />)}
          </div>
        </div>
      )}
      {restoredNote && (
        <p className="-mt-2 mb-4 flex items-center justify-between gap-3 rounded-lg bg-white/5 px-3 py-2 text-xs text-neutral-300">
          <span>Picked up where you left off.</span>
          <button onClick={onStartFresh} className="shrink-0 font-semibold text-amber-400">Start fresh</button>
        </p>
      )}

      {step === "welcome" && (
        <div className="flex flex-1 flex-col items-center justify-center text-center">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-400">Assigned To Labor</p>
          <h1 className="mt-2 text-3xl font-bold">Share your witness</h1>
          <p className="mt-2 max-w-xs text-neutral-400">Record a short video and send it in. We&apos;ll walk you through it.</p>
          <button onClick={() => { setConsentIdx(0); go("consent"); }} className="btn-primary mt-9 px-7 py-3.5 text-base">Get started</button>
          <Link href="/" className="mt-6 text-xs text-neutral-500">Back to home</Link>
        </div>
      )}

      {step === "consent" && screen.kind === "text" && (
        <div className="flex flex-1 flex-col">
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-400">Before you start · {idx + 1} of {consentScreens}</p>
            <p className="mt-5 text-2xl font-semibold leading-snug">{screen.text}</p>
          </div>
          <button onClick={() => advance()} className="btn-primary py-3.5 text-base">I understand</button>
        </div>
      )}

      {/* The birth date (2026-12-18): asked of everyone, in the same words, with nothing on the screen about what the answer changes. */}
      {step === "consent" && screen.kind === "age" && (
        <div className="flex flex-1 flex-col" data-age>
          <div className="flex flex-1 flex-col justify-center">
            <p className="text-center text-xs font-bold uppercase tracking-[0.2em] text-amber-400">Before you start · {idx + 1} of {consentScreens}</p>
            <h2 className="mt-5 text-center text-2xl font-bold">When were you born?</h2>
            <p className="mt-1 text-center text-sm text-neutral-400">We ask everyone who sends a video.</p>
            <div className="mt-6 grid grid-cols-[1.4fr_0.8fr_1fr] gap-2">
              <label className="block">
                <span className="mb-1 block text-xs text-neutral-400">Month</span>
                <select aria-label="Month" className="input border-white/15 bg-white/5 text-white" style={{ colorScheme: "dark" }} value={born.m} onChange={(e) => { setError(""); setBorn((b) => ({ ...b, m: e.target.value })); }}>
                  <option value="">Month</option>
                  {MONTHS.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs text-neutral-400">Day</span>
                <select aria-label="Day" className="input border-white/15 bg-white/5 text-white" style={{ colorScheme: "dark" }} value={born.d} onChange={(e) => { setError(""); setBorn((b) => ({ ...b, d: e.target.value })); }}>
                  <option value="">Day</option>
                  {Array.from({ length: 31 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs text-neutral-400">Year</span>
                <select aria-label="Year" className="input border-white/15 bg-white/5 text-white" style={{ colorScheme: "dark" }} value={born.y} onChange={(e) => { setError(""); setBorn((b) => ({ ...b, y: e.target.value })); }}>
                  <option value="">Year</option>
                  {Array.from({ length: 101 }, (_, i) => { const y = new Date().getFullYear() - i; return <option key={y} value={y}>{y}</option>; })}
                </select>
              </label>
            </div>
            {error && <p className="mt-3 text-center text-sm text-red-400">{error}</p>}
          </div>
          <button onClick={answerAge} disabled={!born.y || !born.m || !born.d} className="btn-primary py-3.5 text-base">Continue</button>
        </div>
      )}

      {/* Someone of 13 to 17: what to expect, before they record. */}
      {step === "consent" && screen.kind === "minor" && (
        <div className="flex flex-1 flex-col" data-minor-note>
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-400">Before you start · {idx + 1} of {consentScreens}</p>
            <h2 className="mt-5 text-2xl font-bold">You&rsquo;ll need a parent&rsquo;s OK</h2>
            <p className="mt-3 max-w-xs text-neutral-300">Because you are under 18, a parent or guardian has to say yes before your video can be shared.</p>
            <p className="mt-3 max-w-xs text-neutral-400">Record and send it as usual. Right after, we ask for their email and help you ask them. Nothing is shared until they agree.</p>
          </div>
          <button onClick={() => advance()} className="btn-primary py-3.5 text-base">Got it</button>
        </div>
      )}

      {/* The release (2026-12-09): a real tick, the wording in src/lib/release.ts and on /terms. Asked once per adult; someone under 18 is asked with every video, in their own wording. */}
      {step === "consent" && screen.kind === "release" && (
        <div className="flex flex-1 flex-col" data-release>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-400">Before you start · {idx + 1} of {consentScreens}</p>
          <h2 className="mt-3 text-2xl font-bold">{RELEASE_TITLE}</h2>
          {!minor && <p className="mt-1 text-sm text-neutral-400">We ask this once.</p>}
          <ul className="mt-4 flex list-disc flex-col gap-2 pl-5 text-[15px] leading-snug text-neutral-200">
            {(minor ? RELEASE_POINTS_MINOR : RELEASE_POINTS).map((p) => <li key={p}>{p}</li>)}
          </ul>
          <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-xl border border-white/20 p-3">
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-amber-400" />
            <span className="text-sm font-semibold">{minor ? RELEASE_AGREE_MINOR : RELEASE_AGREE}</span>
          </label>
          <p className="mt-3 text-xs text-neutral-500">The same words are in our <Link href="/terms" target="_blank" className="underline">terms</Link>.</p>
          <div className="mt-auto pt-6">
            <button onClick={() => advance()} disabled={!agreed} className="btn-primary w-full py-3.5 text-base">Continue</button>
          </div>
        </div>
      )}

      {/* Under 13 (2026-12-18): nobody under 13 takes part. A kind stop, with no way on. */}
      {step === "tooyoung" && (
        <div className="flex flex-1 flex-col items-center justify-center text-center" data-too-young>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-400">Assigned To Labor</p>
          <h1 className="mt-2 text-2xl font-bold">Thank you for wanting to share</h1>
          <p className="mt-3 max-w-xs text-neutral-300">You need to be 13 or older to send a video here.</p>
          <p className="mt-2 max-w-xs text-neutral-400">We would love to hear from you when you are.</p>
          <Link href="/" className="mt-9 text-sm text-neutral-500">Back to home</Link>
        </div>
      )}

      {step === "hook" && (
        <StepShell title="Start with a hook" sub="The first line that makes someone keep watching.">
          <Choices options={HOOKS} value={hook} onChange={setHook} customValue={hookCustom} onCustom={setHookCustom} customLabel="Write my own" />
          <NextRow onSkip={() => { setHook(null); go("body"); }} onNext={() => go("body")} disabled={hook === "custom" && !hookCustom.trim()} onSkipAll={skipScript} skipAllLabel="Skip the script, I know what I'll say" />
        </StepShell>
      )}

      {step === "body" && (
        <StepShell title="What do you want to share?" sub="Pick a starting point and fill in the blanks.">
          <div className="flex flex-col gap-2">
            {TEMPLATES.map((t) => (
              <button key={t.key} onClick={() => { setTplKey(t.key); setBlanks(["", ""]); }} className={`rounded-xl border px-4 py-3 text-left ${tplKey === t.key ? "border-amber-400 bg-amber-400/10" : "border-white/15"}`}>
                <div className="text-sm font-bold">{t.label}</div>
                <div className="mt-0.5 text-sm text-neutral-400">{fillTemplate(t, [])}</div>
              </button>
            ))}
            <button onClick={() => setTplKey("custom")} className={`rounded-xl border px-4 py-3 text-left text-sm font-bold ${tplKey === "custom" ? "border-amber-400 bg-amber-400/10" : "border-white/15"}`}>Write my own</button>
          </div>
          {tpl && (
            <div className="mt-4 flex flex-col gap-3">
              {tpl.parts.filter((p) => "blank" in p).map((p) => "blank" in p && (
                <label key={p.blank} className="block">
                  <span className="mb-1 block text-xs text-neutral-400">{p.placeholder}</span>
                  <input className="input border-white/15 bg-white/5 text-white" value={blanks[p.blank]} onChange={(e) => setBlanks((b) => { const n = [...b]; n[p.blank] = e.target.value; return n; })} />
                </label>
              ))}
              <p className="rounded-lg bg-white/5 p-3 text-sm leading-relaxed">{fillTemplate(tpl, blanks)}</p>
            </div>
          )}
          {tplKey === "custom" && <textarea className="input mt-4 min-h-28 border-white/15 bg-white/5 text-white" placeholder="A few sentences in your own words" value={bodyCustom} onChange={(e) => setBodyCustom(e.target.value)} />}
          <NextRow onSkip={() => { setTplKey(null); go("cta"); }} onNext={() => go("cta")} disabled={!tplKey || (tplKey === "custom" && !bodyCustom.trim())} onSkipAll={() => { setTplKey(null); setCta(null); go("language"); }} skipAllLabel="Skip the rest of the script" />
        </StepShell>
      )}

      {step === "cta" && (
        <StepShell title="End with an invitation" sub="What should someone do after watching?">
          <Choices options={CTAS} value={cta} onChange={setCta} customValue={ctaCustom} onCustom={setCtaCustom} customLabel="Write my own" />
          <NextRow onSkip={() => { setCta(null); go("language"); }} onNext={() => go("language")} disabled={cta === "custom" && !ctaCustom.trim()} />
        </StepShell>
      )}

      {step === "language" && (
        <StepShell title="What language will you speak?" sub={myTeams.length ? "Your team is the default. Pick a language instead to send it to that language's team." : "Your video goes to the team that shares videos in that language."}>
          <div className="flex flex-col gap-2" role="radiogroup" aria-label="Language">
            {destinations.map((d) => (
              <button
                key={d.value}
                role="radio"
                aria-checked={dest === d.value}
                onClick={() => setDest(d.value)}
                className={`rounded-xl border px-4 py-3 text-left text-sm font-semibold ${dest === d.value ? "border-amber-400 bg-amber-400/10" : "border-white/15"}`}
              >
                {d.label}
              </button>
            ))}
            {dest === "other" && (
              <input
                className="input border-white/15 bg-white/5 text-white"
                value={otherLanguage}
                onChange={(e) => setOtherLanguage(e.target.value)}
                placeholder="Type the language"
                autoComplete="off"
                autoCapitalize="words"
                autoFocus
              />
            )}
          </div>
          <label className="mt-5 block">
            <span className="mb-1 block text-xs text-neutral-400">Your first name (optional)</span>
            <input className="input border-white/15 bg-white/5 text-white" value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" />
          </label>
          {!minor && (
            <label className="mt-5 flex cursor-pointer items-start gap-3" data-collab>
              <input type="checkbox" checked={collab} onChange={(e) => setCollab(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-amber-400" />
              <span className="text-sm">
                Would you like us to collaborate with your personal account when we post this?
                <span className="mt-0.5 block text-xs text-neutral-400">Instagram sends your account an invite when the video is posted. Accept it and the Reel shows on your profile too.</span>
              </span>
            </label>
          )}
          {collab && !minor && (
            <label className="mt-3 block">
              <span className="mb-1 block text-xs text-neutral-400">Your Instagram handle</span>
              <input className="input border-white/15 bg-white/5 text-white" value={instagram} onChange={(e) => setInstagram(e.target.value)} placeholder="@yourname" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
              {instagram.trim() && !handle && <span className="mt-1 block text-xs text-red-400">That doesn&apos;t look like an Instagram username: letters, numbers, periods and underscores.</span>}
            </label>
          )}
          <div className="mt-6 flex flex-col gap-2">
            <button onClick={() => go("record")} disabled={!languageReady || !collabReady} className="btn-primary py-3.5 text-base">Record now</button>
            <button onClick={() => fileRef.current?.click()} disabled={!languageReady || !collabReady} className="btn border border-white/20 py-3 text-white">Upload a video I already have</button>
            {collab && !minor && !handle && !instagram.trim() && <p className="text-center text-xs text-neutral-400">Add your Instagram handle, or untick the box.</p>}
          </div>
          {error && <p className="mt-3 text-center text-sm text-red-400">{error}</p>}
        </StepShell>
      )}

      {step === "record" && (
        <div className="flex flex-1 flex-col">
          <VideoRecorder teleprompter={teleprompter || null} onCapture={(c) => { setCapturePreview(c); go("review"); }} onCancel={() => go("language")} />
        </div>
      )}

      {step === "review" && capture && (
        <div className="flex flex-1 flex-col">
          <h2 className="text-2xl font-bold">Looks good?</h2>
          <p className="mt-1 text-sm text-neutral-400">Watch it back, then send it in.</p>
          {previewUrl && (
            <video
              src={previewUrl}
              controls
              playsInline
              className="mx-auto mt-4 max-h-[52vh] w-full rounded-2xl bg-black"
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                const d = Number.isFinite(v.duration) ? v.duration : 0;
                setDims({ w: v.videoWidth, h: v.videoHeight, d });
                if (d) setCapture((c) => (c && !c.durationSeconds ? { ...c, durationSeconds: Math.round(d) } : c));
              }}
            />
          )}
          {dims && (
            <p className="mt-2 text-center text-xs text-neutral-500">
              {dims.w}×{dims.h}{dims.d ? ` · ${Math.round(dims.d)}s` : ""} · {(capture.file.size / 1048576).toFixed(1)} MB · {capture.file.type || "unknown type"}
            </p>
          )}
          {uploading && (
            <div className="mt-4">
              <div className="h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-amber-400 transition-all" style={{ width: `${progress}%` }} /></div>
              <p className="mt-1 text-center text-xs text-neutral-400">Uploading… {progress}%. Keep this page open until it finishes.</p>
            </div>
          )}
          {error && <p className="mt-3 text-center text-sm text-red-400">{error}</p>}
          <div className="mt-auto flex flex-col gap-2 pt-4">
            <Turnstile theme="dark" onToken={setCaptcha} className="flex justify-center" />
            <button onClick={submit} disabled={uploading || (!!TURNSTILE_SITE_KEY && !captcha)} className="btn-primary py-3.5 text-base">{uploading ? "Sending…" : "Send it in"}</button>
            <button onClick={() => { setCapturePreview(null); go("language"); }} disabled={uploading} className="btn border border-white/20 py-3 text-white">Re-record</button>
          </div>
        </div>
      )}

      {/* Someone of 13 to 17 (2026-12-18): the video is in, and waits for a parent. The next thing is to ask them. */}
      {step === "done" && minor && (
        <div className="flex flex-1 flex-col" data-done-minor>
          <div className="text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-amber-400/15 text-2xl">✓</div>
            <h2 className="mt-4 text-2xl font-bold">Thank you</h2>
            <p className="mx-auto mt-2 max-w-xs text-neutral-400">Your video is saved. It stays private until a parent or guardian says yes.</p>
          </div>
          <div className="mt-6">
            {videoId && <ParentAsk videoId={videoId} teamName={selectedTeam?.name ?? areaForLanguage(areas, normalizeLanguage(language))?.name ?? null} tone="dark" sentTo={null} sendsLeft={3} />}
          </div>
          <p className="mt-5 text-center text-sm text-neutral-400">
            You can also do this later, on this phone, from{" "}
            <Link href="/my/videos" className="text-amber-400 underline underline-offset-2">My videos</Link>.
          </p>
          {!signedIn && (emailState === "sent" ? (
            <p className="mt-6 rounded-xl bg-white/5 p-4 text-sm">Check your email for a link that attaches this video to your account.</p>
          ) : (
            <form onSubmit={attachEmail} className="mt-6 w-full">
              <p className="mb-2 text-sm text-neutral-300">Want us to tell you when they answer? Add <b>your own</b> email.</p>
              <input className="input border-white/15 bg-white/5 text-white" type="email" required placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
              <button className="btn mt-2 w-full border border-white/20 py-3 text-white" disabled={emailState === "busy" || !email}>Keep me posted</button>
              {emailError && <p className="mt-2 text-sm text-red-400">{emailError}</p>}
            </form>
          ))}
          <Link href="/" className="mt-6 text-center text-sm text-neutral-500">Done</Link>
        </div>
      )}

      {step === "done" && !minor && (
        <div className="flex flex-1 flex-col items-center justify-center text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-amber-400/15 text-3xl">✓</div>
          <h2 className="mt-5 text-2xl font-bold">Thank you</h2>
          <p className="mt-2 max-w-xs text-neutral-400">Your video is with the review team. If they share it, it will go out on the team&apos;s social accounts{handle ? <>, and Instagram will invite <b className="text-neutral-200">@{handle}</b> to show it too</> : ""}.</p>
          {emailState === "sent" ? (
            <p className="mt-8 rounded-xl bg-white/5 p-4 text-sm">Check your email for a link that attaches this video to your account. If you sign in another way instead, My videos will ask whether this video is yours.</p>
          ) : (
            <form onSubmit={attachEmail} className="mt-8 w-full">
              <p className="mb-2 text-sm text-neutral-300">Want to follow what happens to it? Add your email.</p>
              <input className="input border-white/15 bg-white/5 text-white" type="email" required placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
              <button className="btn-primary mt-2 w-full py-3" disabled={emailState === "busy" || !email}>Keep me posted</button>
              {emailError && <p className="mt-2 text-sm text-red-400">{emailError}</p>}
            </form>
          )}
          <p className="mt-6 text-sm text-neutral-400">
            Want to help a team share videos?{" "}
            <Link href={signedIn ? "/my/teams" : "/login?next=%2Fmy%2Fteams"} className="text-amber-400 underline underline-offset-2">{signedIn ? "Join a team" : "Sign in and join a team"}</Link>
            . Want to lead one?{" "}
            <Link href="/lead" className="text-amber-400 underline underline-offset-2">Apply to lead a team</Link>.
          </p>
          <Link href="/" className="mt-6 text-sm text-neutral-500">Done</Link>
        </div>
      )}
    </main>
  );
}

function StepShell({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <h2 className="text-2xl font-bold">{title}</h2>
      <p className="mt-1 mb-5 text-sm text-neutral-400">{sub}</p>
      {children}
    </div>
  );
}

function Choices({ options, value, onChange, customValue, onCustom, customLabel }: {
  options: string[]; value: string | null; onChange: (v: string) => void;
  customValue: string; onCustom: (v: string) => void; customLabel: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      {options.map((o) => (
        <button key={o} onClick={() => onChange(o)} className={`rounded-xl border px-4 py-3 text-left text-sm font-semibold leading-snug ${value === o ? "border-amber-400 bg-amber-400/10" : "border-white/15"}`}>{o}</button>
      ))}
      <button onClick={() => onChange("custom")} className={`rounded-xl border px-4 py-3 text-left text-sm font-semibold ${value === "custom" ? "border-amber-400 bg-amber-400/10" : "border-white/15"}`}>{customLabel}</button>
      {value === "custom" && <textarea className="input min-h-20 border-white/15 bg-white/5 text-white" value={customValue} onChange={(e) => onCustom(e.target.value)} placeholder="Type it here" />}
    </div>
  );
}

function NextRow({ onSkip, onNext, disabled, onSkipAll, skipAllLabel }: { onSkip: () => void; onNext: () => void; disabled?: boolean; onSkipAll?: () => void; skipAllLabel?: string }) {
  return (
    <div className="mt-auto flex flex-col gap-2 pt-6">
      <button onClick={onNext} disabled={disabled} className="btn-primary py-3.5 text-base">Next</button>
      {/* Outlined buttons, not faint links (Landon, 2026-09-18): many people skip the prompts, so skipping should be easy to see. */}
      <button onClick={onSkip} className="btn border border-white/30 py-3 text-white">I&apos;ll improvise this part</button>
      {onSkipAll && <button onClick={onSkipAll} className="btn border border-white/20 py-3 text-neutral-200">{skipAllLabel ?? "Skip the script"}</button>}
    </div>
  );
}

function isOffered(dest: string, myTeams: AreaSummary[], areas: Area[]): boolean {
  if (dest === "other") return true;
  if (dest.startsWith("team:")) return myTeams.some((t) => t.id === dest.slice(5));
  if (dest.startsWith("lang:")) { const l = dest.slice(5).toLowerCase(); return l === "english" || areas.some((a) => a.language.trim().toLowerCase() === l); }
  return false;
}

function startingDestination(myTeams: AreaSummary[], areas: Area[]): { dest: string; other: string } {
  if (myTeams[0]) return { dest: `team:${myTeams[0].id}`, other: "" };
  const guess = phoneLanguage();
  if (!guess || guess.toLowerCase() === "english") return { dest: "lang:English", other: "" };
  const covered = areas.find((a) => a.language.trim().toLowerCase() === guess.toLowerCase());
  return covered ? { dest: `lang:${covered.language.trim()}`, other: "" } : { dest: "other", other: guess };
}

/** The phone's language as an English name ("Tagalog", "Spanish"), or null. */
function phoneLanguage(): string | null {
  if (typeof navigator === "undefined" || !navigator.language) return null;
  const tag = navigator.language.split("-")[0].toLowerCase();
  if (tag === "fil" || tag === "tl") return "Tagalog";
  try {
    const name = new Intl.DisplayNames(["en"], { type: "language" }).of(tag);
    return name && name.toLowerCase() !== tag ? name : null;
  } catch { return null; }
}
