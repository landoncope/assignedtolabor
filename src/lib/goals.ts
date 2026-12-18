/**
 * Upload goals (2026-10-30, Travis): how often a person means to send a video. The
 * dashboard shows a countdown to the next one, the notification sweep emails a
 * reminder shortly before it is due, and a team lead sees every member's goal.
 *
 * The clock runs from the person's last upload, or from the moment the goal was
 * chosen if that is later (an upload from before the goal does not count against it).
 * Pure functions, shared by the page, the cron and the emails.
 */
export type UploadGoal = "twice_weekly" | "weekly" | "twice_monthly" | "monthly";

export type GoalDef = {
  key: UploadGoal;
  /** The button and the lead's view: "Once a week". */
  label: string;
  /** The small print: "one every 7 days". */
  every: string;
  /** The period between videos. */
  hours: number;
  /** The reminder email goes out this long before the due date (and the dashboard turns amber). */
  remindHoursBefore: number;
};

export const GOALS: readonly GoalDef[] = [
  { key: "twice_weekly", label: "Twice a week", every: "one every 3 to 4 days", hours: 84, remindHoursBefore: 12 },
  { key: "weekly", label: "Once a week", every: "one every 7 days", hours: 168, remindHoursBefore: 24 },
  { key: "twice_monthly", label: "Twice a month", every: "one every 15 days", hours: 360, remindHoursBefore: 48 },
  { key: "monthly", label: "Once a month", every: "one every 30 days", hours: 720, remindHoursBefore: 72 },
];

export function goalDef(key: string | null | undefined): GoalDef | null {
  return GOALS.find((g) => g.key === key) ?? null;
}
export function isUploadGoal(v: unknown): v is UploadGoal {
  return typeof v === "string" && GOALS.some((g) => g.key === v);
}

export type GoalState = "ok" | "soon" | "overdue";
export type GoalStatus = {
  goal: GoalDef;
  /** When the clock started: the last upload, or the goal being chosen. */
  since: Date;
  sinceIsUpload: boolean;
  lastUploadAt: Date | null;
  dueAt: Date;
  /** Negative once overdue. */
  hoursLeft: number;
  state: GoalState;
  /** How much of the period has passed, 0 to 1. */
  fraction: number;
};

export function goalStatus(goal: string | null | undefined, setAt: string | Date | null | undefined, lastUploadAt: string | Date | null | undefined, now = new Date()): GoalStatus | null {
  const def = goalDef(goal);
  if (!def || !setAt) return null;
  const set = new Date(setAt);
  const last = lastUploadAt ? new Date(lastUploadAt) : null;
  const sinceIsUpload = !!last && last.getTime() > set.getTime();
  const since = sinceIsUpload ? last! : set;
  const period = def.hours * 3600_000;
  const dueAt = new Date(since.getTime() + period);
  const hoursLeft = (dueAt.getTime() - now.getTime()) / 3600_000;
  const state: GoalState = hoursLeft < 0 ? "overdue" : hoursLeft <= def.remindHoursBefore ? "soon" : "ok";
  const fraction = Math.min(1, Math.max(0, (now.getTime() - since.getTime()) / period));
  return { goal: def, since, sinceIsUpload, lastUploadAt: last, dueAt, hoursLeft, state, fraction };
}

/** A reminder is due when the due date is this close and no reminder went out for it yet. */
export function reminderDue(s: GoalStatus, remindedFor: string | Date | null | undefined): boolean {
  if (s.hoursLeft > s.goal.remindHoursBefore) return false;
  if (remindedFor && Math.abs(new Date(remindedFor).getTime() - s.dueAt.getTime()) < 1000) return false;
  return true;
}

/** "Due in 4 days", "Due tomorrow", "Due today", "3 days overdue". */
export function dueText(s: GoalStatus): string {
  const h = s.hoursLeft;
  if (h < -24) { const d = Math.floor(-h / 24); return `${d} day${d === 1 ? "" : "s"} overdue`; }
  if (h < 0) return "Due today, and overdue";
  if (h < 24) return "Due today";
  if (h < 48) return "Due tomorrow";
  return `Due in ${Math.round(h / 24)} days`;
}

/** "today", "yesterday", "12 days ago". */
export function daysAgo(date: Date, now = new Date()): string {
  const days = Math.floor((now.getTime() - date.getTime()) / 86400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return `${days} days ago`;
}

/** "Mon, Nov 3" (in UTC on the server; the site shows dates that way everywhere). */
export function formatDay(d: Date): string {
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

/**
 * The streak (2026-12-18, Travis's sketch: "6 WEEK STREAK! Current goal: 1x/wk"): how
 * many weeks (or months, for the two monthly goals) in a row the person has met their
 * goal. Counted in whole calendar periods, Monday to Sunday or the calendar month,
 * because that is how people keep "once a week": the one member who had kept a weekly
 * goal for seven weeks when this was written had gaps of six to eight days between
 * videos, which a strict seven-day clock would have called broken.
 *
 * The period under way never breaks a streak: until it ends there is still time. So the
 * count is the unbroken run of met periods ending with the last full one, plus the
 * current one once it is met. Every video sent counts, whatever became of it.
 *
 * `local` buckets by the viewer's own calendar (in the browser); the server uses UTC.
 */
export type StreakUnit = "week" | "month";
export type Streak = {
  count: number;
  unit: StreakUnit;
  /** Videos the goal asks for in one period (1 or 2). */
  need: number;
  /** Videos sent in the period under way. */
  have: number;
  metNow: boolean;
  /** Whole days left in the period under way, today included. */
  daysLeft: number;
  /** The last day of the period under way, e.g. "Sunday" or "Dec 31". */
  endLabel: string;
};

const DAY_MS = 86400_000;
/** Days since 1970-01-01 of the calendar date `d` falls on. */
function dayNumber(d: Date, local: boolean): number {
  return Math.floor((local ? Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) : Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())) / DAY_MS);
}
/** Weeks run Monday to Sunday (1970-01-05 was a Monday). */
function weekIndex(d: Date, local: boolean): number {
  return Math.floor((dayNumber(d, local) + 3) / 7);
}
function monthIndex(d: Date, local: boolean): number {
  return local ? d.getFullYear() * 12 + d.getMonth() : d.getUTCFullYear() * 12 + d.getUTCMonth();
}

export function streakUnit(goal: string | null | undefined): StreakUnit | null {
  const def = goalDef(goal);
  return def ? (def.key === "weekly" || def.key === "twice_weekly" ? "week" : "month") : null;
}

export function uploadStreak(goal: string | null | undefined, uploads: readonly (string | Date)[], now = new Date(), local = false): Streak | null {
  const def = goalDef(goal);
  const unit = streakUnit(goal);
  if (!def || !unit) return null;
  const need = def.key === "twice_weekly" || def.key === "twice_monthly" ? 2 : 1;
  const index = unit === "week" ? weekIndex : monthIndex;
  const sent = new Map<number, number>();
  for (const u of uploads) {
    const d = new Date(u);
    if (Number.isNaN(d.getTime()) || d.getTime() > now.getTime() + DAY_MS) continue;
    const k = index(d, local);
    sent.set(k, (sent.get(k) ?? 0) + 1);
  }
  const current = index(now, local);
  const have = sent.get(current) ?? 0;
  const metNow = have >= need;
  let count = metNow ? 1 : 0;
  for (let k = current - 1; (sent.get(k) ?? 0) >= need; k--) count++;

  let daysLeft: number;
  let endLabel: string;
  if (unit === "week") {
    // Monday = 0 ... Sunday = 6
    const weekday = (dayNumber(now, local) + 3) % 7;
    daysLeft = 7 - weekday;
    endLabel = "Sunday";
  } else {
    const y = local ? now.getFullYear() : now.getUTCFullYear();
    const m = local ? now.getMonth() : now.getUTCMonth();
    const last = new Date(Date.UTC(y, m + 1, 0));
    daysLeft = last.getUTCDate() - (local ? now.getDate() : now.getUTCDate()) + 1;
    endLabel = last.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  }
  return { count, unit, need, have, metNow, daysLeft, endLabel };
}

/** The line under the streak: what keeps it going, in the person's own terms. */
export function streakLine(s: Streak): string {
  const period = s.unit === "week" ? "week" : "month";
  const left = s.daysLeft <= 1 ? "today is the last day" : `${s.daysLeft} days left`;
  const short = s.need - s.have;
  const videos = short === 1 ? (s.have > 0 ? "One more video" : "A video") : `${short} videos`;
  if (s.metNow) return s.count > 1 ? `This ${period} is done. Next ${period} makes it ${s.count + 1}.` : `This ${period} is done: your streak has begun.`;
  if (s.count > 0) return `${videos} by ${s.endLabel} makes it ${s.count + 1} (${left}).`;
  return `${videos} by ${s.endLabel} starts your streak (${left}).`;
}
