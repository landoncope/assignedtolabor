import type { SupabaseClient } from "@supabase/supabase-js";
import { IMPACT_COLS } from "./impact";
import type { ImpactReport } from "./types";

/**
 * Channel figures from a shared sheet (2026-12-09). Gathering Israel, who run the
 * referral forms and follow each one up, agreed to share totals per channel. So that no
 * names or phone numbers ever reach us, what is read is a sheet of TOTALS: one row per
 * channel with how many people asked to meet the missionaries, how many were sent on
 * and how many were baptized, kept by them (typed, or by formulas over their response
 * sheets) and shared as "anyone with the link can view". Google hands such a sheet out
 * as CSV without any credential, and a cron reads it a few times a day into
 * team_impact_reports (source 'sheet'), which is what the dashboard already shows.
 *
 * The link and what the last read found live in site_settings under KEY. A local test
 * build (IMPACT_SHEET_TEST_HOST set: a mock CSV server on this machine) uses its own key,
 * so a test can never overwrite the real link in the live database.
 */
const TEST_HOST = process.env.IMPACT_SHEET_TEST_HOST ?? "";
export const KEY = TEST_HOST ? "impact_sheet_test" : "impact_sheet";

export type SheetRow = { channel: string; requests: number | null; referrals: number | null; baptisms: number | null; areaId: string | null; team: string | null; wrote: "new" | "same" | "none" };
export type SheetSetting = { url: string; csv: string; checked_at: string | null; ok: boolean; message: string; rows: SheetRow[] };
type Team = { id: string; name: string; language: string; slug: string | null; instagram_handle: string | null };

/** The address Google serves the sheet's first (or the linked) tab from as CSV. */
export function csvAddress(raw: string): { csv: string } | { error: string } {
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`); } catch { return { error: "That doesn't look like a link." }; }
  if (TEST_HOST && u.host === TEST_HOST) return { csv: u.toString() };
  if (u.protocol !== "https:" || u.hostname !== "docs.google.com") return { error: "Paste the link to a Google Sheet (it starts with https://docs.google.com/spreadsheets/)." };
  const gid = /[#&?]gid=(\d+)/.exec(u.hash + u.search)?.[1];
  const published = /^\/spreadsheets\/d\/e\/([\w-]+)\//.exec(u.pathname);
  if (published) return { csv: `https://docs.google.com/spreadsheets/d/e/${published[1]}/pub?output=csv${gid ? `&gid=${gid}&single=true` : ""}` };
  const doc = /^\/spreadsheets\/d\/([\w-]+)/.exec(u.pathname);
  if (!doc) return { error: "Paste the link to a Google Sheet (it starts with https://docs.google.com/spreadsheets/)." };
  return { csv: `https://docs.google.com/spreadsheets/d/${doc[1]}/export?format=csv${gid ? `&gid=${gid}` : ""}` };
}

export async function fetchSheet(csv: string): Promise<{ text: string } | { error: string }> {
  let res: Response;
  try { res = await fetch(csv, { redirect: "follow", signal: AbortSignal.timeout(15_000), cache: "no-store" }); } catch { return { error: "The sheet did not answer. Check the link and try again." }; }
  const type = res.headers.get("content-type") ?? "";
  // A sheet that is not shared by link answers with Google's sign-in page (HTML), a wrong tab with a 400.
  if (!res.ok || !/text\/csv/i.test(type)) {
    return { error: res.status === 400 ? "Google could not find that tab of the sheet. Open the tab with the totals and copy the link again." : "Google would not hand the sheet over. In Google Sheets choose Share, then General access: Anyone with the link, Viewer." };
  }
  const text = await res.text();
  return text.length > 200_000 ? { error: "That sheet is far larger than a table of totals. Link the tab with one row per channel." } : { text };
}

/** A small CSV reader: quoted cells, doubled quotes, commas and line breaks inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      rows.push(row); row = [];
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((x) => x.trim())).filter((r) => r.some((x) => x !== ""));
}

const norm = (s: string) => s.toLowerCase().replace(/^@/, "").replace(/[^\p{L}\p{N}]+/gu, "");
/** Which of our figures a column heading means, most specific first ("Asked to meet the missionaries" is a request, not a referral). */
function columnFor(heading: string): "channel" | "requests" | "referrals" | "baptisms" | null {
  const h = heading.toLowerCase();
  if (/bapti/.test(h)) return "baptisms";
  if (/referr|sent\b|passed|handed|qualif|taught|teaching/.test(h)) return "referrals";
  if (/ask|request|form|respon|submi|sign.?up|interest|filled|lead/.test(h)) return "requests";
  if (/channel|team|account|page|language|instagram/.test(h)) return "channel";
  return null;
}
function figure(cell: string | undefined): number | null {
  const raw = (cell ?? "").replace(/[,\s]/g, "");
  return /^\d{1,8}$/.test(raw) ? Number(raw) : null;
}

/** The rows of totals, each matched to a team by its name, language, page address or Instagram handle. */
export function readTotals(table: string[][], teams: Team[]): { rows: Omit<SheetRow, "wrote">[] } | { error: string } {
  const at = table.slice(0, 6).findIndex((r) => { const kinds = r.map(columnFor); return kinds.includes("channel") && kinds.some((k) => k && k !== "channel"); });
  if (at < 0) return { error: "The sheet needs a heading row with a column for the channel and at least one of: asked to meet the missionaries, sent to the missionaries, baptized." };
  const col: Partial<Record<"channel" | "requests" | "referrals" | "baptisms", number>> = {};
  table[at].forEach((h, i) => { const k = columnFor(h); if (k && col[k] === undefined) col[k] = i; });
  const keys = new Map<string, Team>();
  for (const t of teams) for (const k of [t.name, t.language, t.slug ?? "", t.instagram_handle ?? ""]) if (k && !keys.has(norm(k))) keys.set(norm(k), t);
  const rows: Omit<SheetRow, "wrote">[] = [];
  for (const r of table.slice(at + 1, at + 201)) {
    const channel = r[col.channel!] ?? "";
    if (!channel || /^total/i.test(channel)) continue;
    const t = keys.get(norm(channel)) ?? null;
    rows.push({
      channel: channel.slice(0, 80), areaId: t?.id ?? null, team: t?.name ?? null,
      requests: col.requests === undefined ? null : figure(r[col.requests]),
      referrals: col.referrals === undefined ? null : figure(r[col.referrals]),
      baptisms: col.baptisms === undefined ? null : figure(r[col.baptisms]),
    });
  }
  return rows.length ? { rows } : { error: "The sheet has its headings but no rows under them yet." };
}

export async function loadSheetSetting(db: SupabaseClient): Promise<SheetSetting | null> {
  const { data } = await db.from("site_settings").select("value").eq("key", KEY).maybeSingle();
  return ((data as { value: SheetSetting } | null)?.value) ?? null;
}

/**
 * Read the sheet at `url` and, unless `dry`, write what it says: for each row that names
 * one of our teams and carries a figure, today's report (a figure the sheet leaves
 * empty keeps the team's last known value). When nothing changed since the last report
 * from the sheet, that report's day simply moves to today, so "+N since ..." keeps
 * comparing with the last real change. The outcome is stored with the link.
 */
export async function syncImpactSheet(db: SupabaseClient, opts: { url?: string; dry?: boolean; by?: string | null } = {}): Promise<SheetSetting | null> {
  const stored = await loadSheetSetting(db);
  const url = opts.url ?? stored?.url;
  if (!url) return null;
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const save = async (s: SheetSetting) => {
    if (!opts.dry) await db.from("site_settings").upsert({ key: KEY, value: s, updated_at: now.toISOString(), ...(opts.by ? { updated_by: opts.by } : {}) }, { onConflict: "key" });
    return s;
  };
  const failed = (csv: string, message: string) => save({ url, csv, checked_at: now.toISOString(), ok: false, message, rows: stored?.url === url ? stored.rows : [] });

  const address = csvAddress(url);
  if ("error" in address) return failed("", address.error);
  const got = await fetchSheet(address.csv);
  if ("error" in got) return failed(address.csv, got.error);
  const { data: teamRows } = await db.from("areas").select("id, name, language, slug, instagram_handle").eq("is_active", true);
  const read = readTotals(parseCsv(got.text), (teamRows ?? []) as Team[]);
  if ("error" in read) return failed(address.csv, read.error);

  const ids = read.rows.map((r) => r.areaId).filter((x): x is string => !!x);
  const { data: reportRows } = ids.length ? await db.from("team_impact_reports").select(IMPACT_COLS).in("area_id", ids).order("as_of", { ascending: false }).limit(1000) : { data: [] };
  const latest = new Map<string, ImpactReport>();
  for (const r of (reportRows ?? []) as ImpactReport[]) if (!latest.has(r.area_id)) latest.set(r.area_id, r);
  const rows: SheetRow[] = [];
  const seen = new Set<string>();
  for (const r of read.rows) {
    if (!r.areaId || seen.has(r.areaId) || (r.requests === null && r.referrals === null && r.baptisms === null)) { rows.push({ ...r, wrote: "none" }); continue; }
    seen.add(r.areaId);
    const last = latest.get(r.areaId) ?? null;
    const next = { requests: r.requests ?? last?.requests ?? null, referrals: r.referrals ?? last?.referrals ?? null, baptisms: r.baptisms ?? last?.baptisms ?? null };
    const same = !!last && last.requests === next.requests && last.referrals === next.referrals && last.baptisms === next.baptisms;
    if (!opts.dry) {
      if (same && last.source === "sheet") { if (last.as_of !== today) await db.from("team_impact_reports").update({ as_of: today }).eq("id", last.id); }
      else if (!same) await db.from("team_impact_reports").upsert({ area_id: r.areaId, as_of: today, ...next, source: "sheet", created_by: null }, { onConflict: "area_id,as_of" });
    }
    rows.push({ ...r, wrote: same ? "same" : "new" });
  }
  const matched = rows.filter((r) => r.areaId).length;
  const unmatched = rows.filter((r) => !r.areaId).map((r) => r.channel);
  const message = `${matched} ${matched === 1 ? "channel" : "channels"} read${unmatched.length ? `; no team is called ${unmatched.slice(0, 5).map((c) => `"${c}"`).join(", ")}` : ""}.`;
  return save({ url, csv: address.csv, checked_at: now.toISOString(), ok: matched > 0, message: matched ? message : `None of the sheet's rows names one of our teams. ${message}`, rows });
}
