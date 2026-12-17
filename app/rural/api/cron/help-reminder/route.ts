/**
 * GET /rural/api/cron/help-reminder: Vercel Cron (schedule in vercel.json).
 * Weekly: tells each chapter's RI team how many entrepreneurs had no help in 30 days.
 * Counts only. Off unless RI_REMINDERS_ENABLED=true. See lib/rural/reminder-cron.ts.
 */
import { type NextRequest } from "next/server";
import { handleReminderCron } from "@/lib/rural/reminder-cron";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: NextRequest) {
  return handleReminderCron(request, "help-gap");
}
