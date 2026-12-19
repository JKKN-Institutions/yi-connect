import "server-only";

import { cache } from "react";
import { createClient as createSb, type SupabaseClient } from "@supabase/supabase-js";
import { createClient as createSessionClient } from "@/lib/supabase/server";
import { withinValidityWindow } from "@/lib/yi/auth/yi-directory-roles";
import { buildChapterOptions, nationalLabelForYiName, type ChapterOption, type YiChapter } from "./chapters";
import { CHAIR_ROLES, chairChapters, filerChapters, pickPersonByEmail, rolesFromYiConnect, type HcIdentity, type HcRole } from "./access";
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
 * Source b of "known" (access.ts): this login's Yi Connect membership and its chapter
 * roles (yi_connect.members + user_roles; members.id is the login's id). Read-only;
 * a failed read = no roles.
 */
async function yiConnectRoles(userId: string): Promise<{ name: string; roles: HcRole[] }> {
  try {
    const db = hcDb();
    const [{ data: member }, { data: ur }, { data: profile }] = await Promise.all([
      db.from("members").select("membership_status, chapter_id").eq("id", userId).maybeSingle(),
      db.from("user_roles").select("role:roles!inner(name)").eq("user_id", userId),
      db.from("profiles").select("full_name").eq("id", userId).maybeSingle(),
    ]);
    if (!member?.chapter_id) return { name: profile?.full_name ?? "", roles: [] };
    const { data: ch } = await db.schema("yi").from("chapters").select("name").eq("id", member.chapter_id).maybeSingle();
    const names = ((ur ?? []) as Array<{ role: { name: string } | Array<{ name: string }> | null }>).flatMap((r) => (Array.isArray(r.role) ? r.role : r.role ? [r.role] : []).map((x) => x.name));
    return { name: profile?.full_name ?? "", roles: rolesFromYiConnect({ membership_status: member.membership_status, chapterName: ch?.name ?? null }, names) };
  } catch {
    return { name: "", roles: [] };
  }
}

/** Source a of "known": the yi_directory person and roles (effective is_active), or null. */
async function directoryIdentity(userId: string, email: string): Promise<HcIdentity> {
  try {
    const dir = hcDb().schema("yi_directory");
    let { data: person } = await dir.from("people").select("id, full_name, is_active, user_id").eq("user_id", userId).maybeSingle();
    if (!person) {
      const { data } = await dir.from("people").select("id, full_name, is_active, user_id").ilike("email", email.replace(/[%_\\]/g, "\\$&")).limit(5);
      person = pickPersonByEmail((data ?? []) as Array<{ id: string; full_name: string | null; is_active: boolean | null; user_id: string | null }>, userId);
    }
    if (!person || person.is_active === false) return null;
    const { data: roles, error } = await dir
      .from("role_assignments")
      .select("app, role, yi_chapter, is_active, is_primary, valid_from, valid_until")
      .eq("person_id", person.id);
    if (error) return null;
    return {
      personId: person.id,
      name: person.full_name ?? "",
      roles: (roles ?? []).map((r: any) => ({
        app: r.app,
        role: r.role,
        yi_chapter: r.yi_chapter,
        is_active: !!r.is_active && withinValidityWindow(r.valid_from, r.valid_until),
        is_primary: !!r.is_primary,
      })),
    };
  } catch {
    return null;
  }
}

/**
 * Who this login is to Yi Connect: the yi_directory person (the mother source), found by
 * login first and then by the login's verified email (a role-holder whose row is not
 * linked to a login yet), plus the chapter roles Yi Connect's own records give this
 * login. Each role's is_active is EFFECTIVE (stored flag AND inside its date window).
 * Read-only. Fails closed: nothing found, an inactive person, an ambiguous email or a
 * failed read gives no roles.
 */
export const loadHcIdentity = cache(async (userId: string, email: string): Promise<HcIdentity> => {
  const [dirId, yc] = await Promise.all([directoryIdentity(userId, email), yiConnectRoles(userId)]);
  if (!dirId && yc.roles.length === 0) return null;
  return {
    personId: dirId?.personId ?? "",
    name: dirId?.name || yc.name,
    roles: [...(dirId?.roles ?? []), ...yc.roles],
  };
});

export type HcAccess = {
  user: { id: string; email: string };
  identity: HcIdentity;
  /** National chapter labels this person files for. Empty = not known to Yi Connect: may not file. */
  chapters: string[];
  /** National chapter labels this person chairs or co-chairs: may correct / remove there. */
  chairOf: string[];
};

/** The signed-in person and what they may do here, or null when signed out. */
export const getHcAccess = cache(async (): Promise<HcAccess | null> => {
  const user = await getHcUser();
  if (!user) return null;
  const identity = await loadHcIdentity(user.id, user.email);
  const labels = nationalQuestion(6).choices;
  return { user, identity, chapters: filerChapters(identity, labels), chairOf: chairChapters(identity, labels) };
});

/**
 * What Yi Connect already knows about this person, for the details card.
 * Missing pieces stay blank and the person picks them.
 */
export async function loadProfile(user: { id: string; email: string }): Promise<HcProfile> {
  const id = await loadHcIdentity(user.id, user.email);
  const out: HcProfile = { name: "", role: "", email: user.email, chapterLabel: null };
  if (!id) return out;
  out.name = id.name;
  const live = id.roles.filter((r) => r.is_active);
  const chair = live.find((r) => CHAIR_ROLES.includes(r.role) && r.yi_chapter);
  if (chair) out.role = ROLE_FROM_DIRECTORY[chair.role];
  const withChapter = chair ?? live.find((r) => r.is_primary && r.yi_chapter) ?? live.find((r) => r.yi_chapter);
  out.chapterLabel = nationalLabelForYiName(withChapter?.yi_chapter, nationalQuestion(6).choices);
  return out;
}

/**
 * National chapter labels this person may correct or remove cards for: an active, in-date
 * chapter_chair / chapter_co_chair role for that chapter (access.ts chairChapters).
 * Fails closed: no directory identity, no role, or an unknown chapter name = none.
 */
export const chairChapterLabels = cache(async (): Promise<string[]> => (await getHcAccess())?.chairOf ?? []);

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
