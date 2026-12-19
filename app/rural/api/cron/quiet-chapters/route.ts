/**
 * GET /rural/api/cron/quiet-chapters: Vercel Cron (schedule in vercel.json, 5th of the month 09:00 IST).
 * Monthly: tells the national RI team which chapters have added nothing for 30 days. Nothing is sent
 * when no chapter is quiet. Chapter names and a count only. Off unless RI_REMINDERS_ENABLED=true.
 * See lib/rural/reminder-cron.ts.
 */
import { type NextRequest } from "next/server";
import { handleReminderCron } from "@/lib/rural/reminder-cron";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: NextRequest) {
  return handleReminderCron(request, "quiet-chapters");
}
