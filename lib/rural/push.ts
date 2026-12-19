/**
 * Push alerts for the RI tracker. SERVER ONLY, and never exported from a "use server" file
 * (see lib/yi-future/push.ts: an exported action would let anyone send alerts).
 * Callers decide who may trigger a send. Alert text shows on lock screens: counts only,
 * never a person's name or income.
 */
import "server-only";
import webpush from "web-push";
import { withinValidityWindow } from "@/lib/yi/auth/yi-directory-roles";
import { riDb } from "./db";
import { RURAL_APP, NATIONAL_ROLES, CHAPTER_ROLES } from "./constants";

let ready: boolean | null = null;
function configured(): boolean {
  if (ready !== null) return ready;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY;
  ready = Boolean(pub && priv);
  if (ready) webpush.setVapidDetails(process.env.VAPID_EMAIL || process.env.VAPID_SUBJECT || "mailto:admin@yiconnect.com", pub!, priv!);
  return ready;
}

export type RuralAlert = { title: string; body: string; url: string; tag: string };

const PAGE = 1000; // PostgREST returns at most this many rows per request: read in pages.

/** Every row of a query, in pages. Throws when a read fails, so a failure never looks like "nothing there". */
export async function readAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw new Error("Could not read RI data for alerts", { cause: error });
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) return out;
  }
}

type TeamRole = { person_id: string; app: string; role: string; yi_chapter: string | null; valid_from: string | null; valid_until: string | null };
const CHAIR_ROLES = ["chapter_chair", "chapter_co_chair"];
const isNational = (r: TeamRole) => r.app === RURAL_APP && NATIONAL_ROLES.includes(r.role);
const isChapterTeam = (r: TeamRole) =>
  (r.app === RURAL_APP && CHAPTER_ROLES.some((c) => c.key === r.role)) || (r.app === "yi" && CHAIR_ROLES.includes(r.role));

/** All RI team and Chapter Chair / Co-Chair roles in force now: active and inside their dates, as page access checks. */
async function currentTeamRoles(): Promise<TeamRole[]> {
  const dir = riDb().schema("yi_directory");
  const rows = await readAll<TeamRole>((a, b) =>
    dir.from("role_assignments").select("person_id, app, role, yi_chapter, valid_from, valid_until")
      .in("app", [RURAL_APP, "yi"]).in("role", [...CHAPTER_ROLES.map((r) => r.key), ...NATIONAL_ROLES, ...CHAIR_ROLES])
      .eq("is_active", true).order("id").range(a, b));
  return rows.filter((r) => withinValidityWindow(r.valid_from, r.valid_until));
}

/** person id -> login id, for active people who have a login. */
async function loginsOf(personIds: string[]): Promise<Map<string, string>> {
  const dir = riDb().schema("yi_directory");
  const ids = [...new Set(personIds)];
  const out = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 100) { // ids travel in the web address: keep each request short
    const rows = await readAll<{ id: string; user_id: string | null }>((a, b) =>
      dir.from("people").select("id, user_id").in("id", ids.slice(i, i + 100)).eq("is_active", true).order("id").range(a, b));
    for (const p of rows) if (p.user_id) out.set(p.id, p.user_id);
  }
  return out;
}

/** Login ids of each chapter's RI team plus its Chapter Chair and Co-Chair (Director box 17 Dec 10:2x), keyed by the
 *  chapter names passed in. Capitals are ignored, as page access does. Throws when roles or people cannot be read. */
export async function chapterTeamUserIds(chapterNames: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (!chapterNames.length) return out;
  const wanted = new Set(chapterNames.map((n) => n.toLowerCase()));
  const roles = (await currentTeamRoles()).filter((r) => isChapterTeam(r) && r.yi_chapter && wanted.has(r.yi_chapter.toLowerCase()));
  const login = await loginsOf(roles.map((r) => r.person_id));
  for (const name of chapterNames) {
    const ids = roles.filter((r) => r.yi_chapter!.toLowerCase() === name.toLowerCase()).map((r) => login.get(r.person_id));
    out.set(name, [...new Set(ids.filter((u): u is string => Boolean(u)))]);
  }
  return out;
}

/** Login ids of the RI team for a chapter (chapter RI roles, Chapter Chair/Co-Chair) and/or the national RI team. */
export async function ruralTeamUserIds(opts: { chapterName?: string; national?: boolean }): Promise<string[]> {
  const ids = opts.chapterName ? (await chapterTeamUserIds([opts.chapterName])).get(opts.chapterName) ?? [] : [];
  if (opts.national) {
    const roles = (await currentTeamRoles()).filter(isNational);
    ids.push(...(await loginsOf(roles.map((r) => r.person_id))).values());
  }
  return [...new Set(ids)];
}

/** Send one alert to every active device of these logins. Never throws. */
// A failed device lookup comes back as `error`, never as a quiet "0 sent".
export async function sendRuralAlert(userIds: string[], alert: RuralAlert): Promise<{ sent: number; failed: number; skipped?: "not-configured" | "no-one"; error?: "device-list-unreadable" }> {
  if (!userIds.length) return { sent: 0, failed: 0, skipped: "no-one" };
  if (!configured()) return { sent: 0, failed: 0, skipped: "not-configured" };
  const db = riDb();
  const { data: subs, error } = await db.from("push_subscriptions").select("id, endpoint, p256dh, auth").in("user_id", userIds).eq("is_active", true);
  if (error) {
    console.error(JSON.stringify({ tag: "ri_push", verdict: "device_list_unreadable", alert: alert.tag, message: error.message }));
    return { sent: 0, failed: 0, error: "device-list-unreadable" };
  }
  const payload = JSON.stringify({ ...alert, icon: "/icons/icon-192x192.png" });
  let sent = 0, failed = 0;
  await Promise.all((subs ?? []).map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 24 * 3600 });
      sent++;
      await db.from("push_subscriptions").update({ last_used: new Date().toISOString() }).eq("id", s.id);
    } catch (e) {
      failed++;
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await db.from("push_subscriptions").update({ is_active: false }).eq("id", s.id);
    }
  }));
  return { sent, failed };
}
