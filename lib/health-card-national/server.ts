import "server-only";

import { cache } from "react";
import { createClient as createSb, type SupabaseClient } from "@supabase/supabase-js";
import { createClient as createSessionClient } from "@/lib/supabase/server";
import { getCurrentPersonRoles, withinValidityWindow } from "@/lib/yi/auth/yi-directory-roles";
import { buildChapterOptions, nationalLabelForYiName, type ChapterOption, type YiChapter } from "./chapters";
import { fromNationalAnswers, nationalQuestion } from "./smart-form";
import { description, normDescription, repeatHits, specificLinks, type RepeatHit } from "./checks";

type Db = SupabaseClient<any, any, any>;
let svc: Db | null = null;

/**
 * Service-key client for yi_connect.national_health_cards (RLS on, no policies).
 * Server only. Never use it before the caller has passed a gate in this file.
 */
export function hcDb(): Db {
  if (!svc) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error("Database is not configured");
    svc = createSb(url, key, { auth: { persistSession: false }, db: { schema: "yi_connect" } });
  }
  return svc;
}

export const HC_TABLE = "national_health_cards";

/** The signed-in person (any Supabase login), or null. */
export const getHcUser = cache(async () => {
  const sb = await createSessionClient();
  const { data } = await sb.auth.getUser();
  const u = data.user;
  if (!u || !u.email) return null;
  return { id: u.id, email: u.email.toLowerCase() };
});

/** National's chapter list (question 6), joined to yi.chapters for ids and regions. */
export const loadChapterOptions = cache(async (): Promise<ChapterOption[]> => {
  const { data } = await hcDb().schema("yi").from("chapters").select("id, name, region");
  return buildChapterOptions(nationalQuestion(6).choices, (data ?? []) as YiChapter[]);
});

export type HcProfile = { name: string; role: string; email: string; chapterLabel: string | null };

const ROLE_FROM_DIRECTORY: Record<string, string> = {
  chapter_chair: "Chapter Chair",
  chapter_co_chair: "Chapter Co Chair",
};

/**
 * What Yi Connect already knows about this person, for the details card:
 * yi_directory (the mother source), found by login first and then by email.
 * Missing pieces stay blank and the person picks them.
 */
export async function loadProfile(user: { id: string; email: string }): Promise<HcProfile> {
  const db = hcDb();
  const dir = db.schema("yi_directory");
  let { data: person } = await dir.from("people").select("id, full_name, is_active").eq("user_id", user.id).maybeSingle();
  if (!person) {
    const { data } = await dir.from("people").select("id, full_name, is_active").ilike("email", user.email.replace(/[%_\\]/g, "\\$&")).limit(1);
    person = data?.[0] ?? null;
  }
  const out: HcProfile = { name: "", role: "", email: user.email, chapterLabel: null };
  if (!person || person.is_active === false) return out;
  out.name = person.full_name ?? "";
  const { data: roles } = await dir
    .from("role_assignments")
    .select("app, role, yi_chapter, is_active, is_primary, valid_from, valid_until")
    .eq("person_id", person.id);
  const live = (roles ?? []).filter((r: any) => r.is_active && withinValidityWindow(r.valid_from, r.valid_until));
  const chair = live.find((r: any) => r.app === "yi" && ROLE_FROM_DIRECTORY[r.role] && r.yi_chapter);
  if (chair) out.role = ROLE_FROM_DIRECTORY[chair.role];
  const withChapter = chair ?? live.find((r: any) => r.is_primary && r.yi_chapter) ?? live.find((r: any) => r.yi_chapter);
  out.chapterLabel = nationalLabelForYiName(withChapter?.yi_chapter, nationalQuestion(6).choices);
  return out;
}

/**
 * National chapter labels this person may correct or remove cards for: an active
 * yi_directory role app='yi' chapter_chair / chapter_co_chair for that chapter.
 * Fails closed: no directory identity, no role, or an unknown chapter name = none.
 */
export const chairChapterLabels = cache(async (): Promise<string[]> => {
  const me = await getCurrentPersonRoles();
  if (!me) return [];
  const labels = new Set<string>();
  for (const a of me.assignments) {
    if (!a.is_active || a.app !== "yi" || !ROLE_FROM_DIRECTORY[a.role]) continue;
    const label = nationalLabelForYiName(a.yi_chapter, nationalQuestion(6).choices);
    if (label) labels.add(label);
  }
  return [...labels];
});

export type HcCardRow = {
  id: string;
  client_id: string;
  filer_name: string;
  filer_email: string;
  chapter_label: string;
  activity_date: string;
  vertical: string;
  answers: Record<string, string>;
  filed_at: string;
  corrected_at: string | null;
  correction_count: number;
  is_removed: boolean;
  removed_reason: string | null;
};

export const CARD_COLS =
  "id, client_id, filer_name, filer_email, chapter_label, activity_date, vertical, answers, filed_at, corrected_at, correction_count, is_removed, removed_reason";

/**
 * Earlier cards that look like this one (read-only). The matching itself is `repeatHits`
 * in checks.ts; this only fetches the chapter's cards worth comparing:
 * the same date, the same description on any date, and a reused post / photo link.
 * Cards are stored under National's field ids, so each is turned back into form answers first.
 */
export async function findRepeats(a: Record<string, string>, excludeId: string | null): Promise<RepeatHit[]> {
  const db = hcDb();
  const chapter = a["6"] ?? "";
  if (!chapter) return [];
  const date = /^\d{4}-\d{2}-\d{2}$/.test(a["5"] ?? "") ? a["5"] : "";
  const desc = normDescription(description(a));
  const links = specificLinks(a);
  const cols = "id, filer_name, activity_date, chapter_label, answers";
  const rows = new Map<string, { id: string; filer_name: string; activity_date: string; chapter_label: string; answers: Record<string, string> }>();
  const take = async (q: PromiseLike<{ data: unknown }>) => {
    try {
      const { data } = await q;
      for (const r of (data as Array<{ id: string; filer_name: string; activity_date: string; chapter_label: string; answers: Record<string, string> }> | null) ?? []) rows.set(r.id, r);
    } catch {
      /* a failed look-up means no warning, never a blocked card */
    }
  };
  const base = () => {
    const q = db.from(HC_TABLE).select(cols).eq("chapter_label", chapter).eq("is_removed", false);
    return excludeId ? q.neq("id", excludeId) : q;
  };
  if (date) await take(base().eq("activity_date", date).order("filed_at", { ascending: false }).limit(40));
  if (desc) await take(base().eq("description_norm", desc).order("activity_date", { ascending: false }).limit(5));
  if (links.length) {
    const any = db.from(HC_TABLE).select(cols).eq("is_removed", false);
    await take((excludeId ? any.neq("id", excludeId) : any).overlaps("post_links", links).neq("activity_date", a["5"] ?? "").order("activity_date", { ascending: false }).limit(5));
  }
  return repeatHits(a, [...rows.values()].map((r) => ({ answers: { ...fromNationalAnswers(r.answers ?? {}), 5: r.activity_date, 6: r.chapter_label }, name: r.filer_name, date: r.activity_date }))).slice(0, 3);
}
