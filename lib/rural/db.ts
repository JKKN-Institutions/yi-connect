import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

type Db = SupabaseClient<any, any, any>;
let svc: Db | null = null;

/** Service-key client for the RI tables (yi_connect.ri_*). Server only; the pages decide who sees what. */
export function riDb(): Db {
  if (!svc) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error("Database is not configured");
    svc = createClient(url, key, { auth: { persistSession: false }, db: { schema: "yi_connect" } });
  }
  return svc;
}

/** Ten-digit Indian mobile, with +91 / 91 / 0 prefixes folded away. */
export function cleanPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let d = String(raw).replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

export const indiaToday = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
