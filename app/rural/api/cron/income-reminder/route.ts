/**
 * GET /rural/api/cron/income-reminder: Vercel Cron (schedule in vercel.json).
 * Monthly: tells each chapter's RI team how many entrepreneurs have no income entry for last month.
 * Counts only. Off unless RI_REMINDERS_ENABLED=true. See lib/rural/reminder-cron.ts.
 */
import { type NextRequest } from "next/server";
import { handleReminderCron } from "@/lib/rural/reminder-cron";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: NextRequest) {
  return handleReminderCron(request, "income");
}
