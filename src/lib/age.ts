/**
 * Age at upload (2026-12-18, Travis): every upload asks a birth date. Nobody under 13
 * takes part; someone of 13 to 17 needs a parent's signed release before their video
 * can be approved or posted. The browser works the age out here to choose the next
 * screen; the database works it out again from the declared date and has the last word
 * (supabase/migrations/20261218100000_parent_consent.sql). Pure functions, plus the
 * device latch that keeps an under-13 answer from being changed on the same phone.
 */
export type AgeBand = "adult" | "minor" | "under13";
/** What the server knows about a visitor before they answer. */
export type AgeStatus = AgeBand | "unknown";

export const MIN_AGE = 13;
export const ADULT_AGE = 18;

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2009-03-07" for a real calendar date, else null. Months are 1 to 12. */
export function isoBirthDate(year: number, month: number, day: number): string | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Whole years between a birth date and today (the device's own calendar day). Null when the date is not one a living person has. */
export function ageFrom(year: number, month: number, day: number, today = new Date()): number | null {
  if (!isoBirthDate(year, month, day)) return null;
  const ty = today.getFullYear(), tm = today.getMonth() + 1, td = today.getDate();
  const age = ty - year - (tm < month || (tm === month && td < day) ? 1 : 0);
  return age < 0 || age > 120 ? null : age;
}

export function ageBand(age: number): AgeBand {
  return age < MIN_AGE ? "under13" : age < ADULT_AGE ? "minor" : "adult";
}

/** What a 13-to-17-year-old can text or say to their parent so our email is expected (the "Text them" link and the copy button). */
export function parentAskWords(teamName: string | null): string {
  return `Hi! I recorded a short video about my faith for ${teamName ? `the ${teamName} channel of ` : ""}Assigned To Labor. They need a parent's OK before they can share it, so they just emailed you from no-reply@assignedtolabor.org (check spam if you don't see it). Could you open it, watch my video and tap agree? It takes a minute. Thank you!`;
}

/* The device latch. After an under-13 answer this phone shows the stop screen for a day,
   so going back and picking another year does not work. (The server blocks the session
   too, when there is one.) Nothing about the person is stored: only until when. */
const HOLD_KEY = "atl-upload-hold";
const HOLD_MS = 24 * 60 * 60 * 1000;

/** True while the device is held. Safe to call from useSyncExternalStore (a boolean is stable). */
export function readAgeHold(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const until = Number(window.localStorage.getItem(HOLD_KEY) ?? 0);
    return Number.isFinite(until) && until > Date.now();
  } catch { return false; }
}

export function setAgeHold() {
  try { window.localStorage.setItem(HOLD_KEY, String(Date.now() + HOLD_MS)); } catch { /* private mode: the server's block still holds a session */ }
}
