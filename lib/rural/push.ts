/**
 * Push alerts for the RI tracker. SERVER ONLY, and never exported from a "use server" file
 * (see lib/yi-future/push.ts: an exported action would let anyone send alerts).
 * Callers decide who may trigger a send. Alert text shows on lock screens: counts only,
 * never a person's name or income.
 */
import "server-only";
import webpush from "web-push";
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

/** Login ids of the RI team for a chapter (chapter RI roles, Chapter Chair/Co-Chair) and/or the national RI team. */
export async function ruralTeamUserIds(opts: { chapterName?: string; national?: boolean }): Promise<string[]> {
  const dir = riDb().schema("yi_directory");
  const personIds = new Set<string>();
  if (opts.chapterName) {
    const { data } = await dir.from("role_assignments").select("person_id, app, role")
      .eq("yi_chapter", opts.chapterName).eq("is_active", true).in("app", [RURAL_APP, "yi"]);
    for (const r of data ?? []) {
      if ((r.app === RURAL_APP && CHAPTER_ROLES.some((c) => c.key === r.role)) || (r.app === "yi" && ["chapter_chair", "chapter_co_chair"].includes(r.role))) personIds.add(r.person_id);
    }
  }
  if (opts.national) {
    const { data } = await dir.from("role_assignments").select("person_id").eq("app", RURAL_APP).in("role", [...NATIONAL_ROLES]).eq("is_active", true);
    for (const r of data ?? []) personIds.add(r.person_id);
  }
  if (!personIds.size) return [];
  const { data: people } = await dir.from("people").select("user_id").in("id", [...personIds]).eq("is_active", true);
  return [...new Set((people ?? []).map((p) => p.user_id).filter(Boolean) as string[])];
}

/** Send one alert to every active device of these logins. Never throws; a failed device lookup comes back as `error`, never as a quiet "0 sent". */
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
