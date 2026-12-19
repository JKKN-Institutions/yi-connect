/**
 * Shared body of the RI cron routes (app/rural/api/cron/*).
 *
 * Auth: same pattern as app/yi-future/api/cron/lock-teams: header X-Cron-Secret matching
 * CRON_SECRET, OR `Authorization: Bearer <CRON_SECRET>` (what Vercel Cron sends). Fails CLOSED
 * when CRON_SECRET is unset.
 *
 * Kill switch: does nothing at all unless RI_REMINDERS_ENABLED=true, so merging alone sends nothing.
 * Push keys: when NEXT_PUBLIC_VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY are missing it returns quietly
 * without reading anything. `?dry=1` works out the counts and text without sending.
 */
import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { pushConfigured, runQuietChaptersAlert, runRiReminder, type ReminderKind } from "./reminders";

export async function handleReminderCron(request: NextRequest, kind: ReminderKind | "quiet-chapters") {
  const cronSecret = process.env.CRON_SECRET;
  const incomingSecret = request.headers.get("x-cron-secret");
  const bearer = request.headers.get("authorization");
  const authorized = !!cronSecret && (incomingSecret === cronSecret || bearer === `Bearer ${cronSecret}`);
  const tag = `ri_reminder_cron_${kind}`;

  if (!authorized) {
    console.log(JSON.stringify({ tag, verdict: "deny", reason: cronSecret ? "bad_secret" : "secret_unset" }));
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (process.env.RI_REMINDERS_ENABLED !== "true") {
    return NextResponse.json({ skipped: "disabled" });
  }
  const dryRun = request.nextUrl.searchParams.get("dry") === "1";
  if (!dryRun && !pushConfigured()) {
    return NextResponse.json({ skipped: "push-not-configured" });
  }

  try {
    if (kind === "quiet-chapters") {
      const r = await runQuietChaptersAlert({ dryRun });
      const line = JSON.stringify({ tag, verdict: r.result.error ? "ran_with_errors" : "ran", dryRun, chapters: r.chapters.length, sent: r.result.sent, errors: r.result.error ? 1 : 0 });
      if (r.result.error) console.error(line); else console.log(line);
      return NextResponse.json({ kind, dryRun, ...r });
    }
    const chapters = await runRiReminder(kind, { dryRun });
    const sent = chapters.reduce((n, c) => n + (c.result?.sent ?? 0), 0);
    const errors = chapters.filter((c) => c.result?.error).length;
    const line = JSON.stringify({ tag, verdict: errors ? "ran_with_errors" : "ran", dryRun, chapters: chapters.length, sent, errors });
    if (errors) console.error(line); else console.log(line);
    return NextResponse.json({ kind, dryRun, chapters });
  } catch (e) {
    console.error(`[rural] ${kind} reminder failed`, e);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
