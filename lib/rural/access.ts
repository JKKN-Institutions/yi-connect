import "server-only";
import { cache } from "react";
import { getCurrentPersonRoles } from "@/lib/yi/auth/yi-directory-roles";
import { riDb } from "./db";
import { CHAPTER_ROLES, NATIONAL_ROLES, RURAL_APP, roleLabel } from "./constants";

export type Chapter = { id: string; name: string; city: string | null; state: string | null; region: string | null };

/** Who is looking, and what they may see. Built from yi_directory (the canonical source). */
export type RuralViewer = {
  demo: boolean;
  userId: string | null;
  name: string;
  title: string;
  national: boolean;
  chapters: Chapter[]; // chapters this viewer may open (all of them for national)
  base: string; // "/rural" or "/rural/demo"
};

const PLATFORM_SUPER = ["platform_super_admin", "super_admin"];
const CHAIR_ROLES = ["chapter_chair", "chapter_co_chair"];

export const allChapters = cache(async (): Promise<Chapter[]> => {
  const { data } = await riDb().schema("yi").from("chapters").select("id, name, city, state, region").order("state").order("name");
  return (data ?? []) as Chapter[];
});

export type RuralAccess =
  | { ok: true; viewer: RuralViewer }
  | { ok: false; signedIn: boolean; reason: string };

/** Signed-in Yi Connect user with an RI role, a chapter chair role, or platform admin. Fails closed. */
export const getRuralAccess = cache(async (): Promise<RuralAccess> => {
  const me = await getCurrentPersonRoles();
  if (!me) return { ok: false, signedIn: false, reason: "Please sign in with your Yi Connect login." };
  const live = me.assignments.filter((a) => a.is_active);
  const platform = live.find((a) => PLATFORM_SUPER.includes(a.role));
  const nat = live.find((a) => a.app === RURAL_APP && NATIONAL_ROLES.includes(a.role));
  const chapterKeys = CHAPTER_ROLES.map((r) => r.key) as string[];
  const scoped = live.filter(
    (a) => a.yi_chapter && ((a.app === RURAL_APP && chapterKeys.includes(a.role)) || (a.app === "yi" && CHAIR_ROLES.includes(a.role)))
  );
  if (!platform && !nat && scoped.length === 0) {
    return { ok: false, signedIn: true, reason: "Your Yi Connect login has no Rural Initiatives role yet. Ask the national RI team to add you." };
  }
  const { data: person } = await riDb().schema("yi_directory").from("people").select("full_name").eq("id", me.person_id).maybeSingle();
  const chapters = await allChapters();
  const national = !!(platform || nat);
  const names = new Set(scoped.map((a) => a.yi_chapter!.toLowerCase()));
  const mine = national ? chapters : chapters.filter((c) => names.has(c.name.toLowerCase()));
  if (!national && mine.length === 0) {
    return { ok: false, signedIn: true, reason: "Your RI role names a chapter we could not find. Ask the national RI team to check it." };
  }
  const top = nat ?? platform ?? scoped.find((a) => a.app === RURAL_APP) ?? scoped[0];
  return {
    ok: true,
    viewer: {
      demo: false, userId: me.user_id, name: person?.full_name ?? me.email ?? "Yi member",
      title: roleLabel(top.role) + (national || !top.yi_chapter ? "" : ` · ${top.yi_chapter}`),
      national, chapters: mine, base: "/rural",
    },
  };
});

/** The open demo: anyone with the link, made-up people only, read only. */
export async function demoViewer(): Promise<RuralViewer> {
  return { demo: true, userId: null, name: "Demo visitor", title: "Read-only demo", national: true, chapters: await allChapters(), base: "/rural/demo" };
}

export const canSeeChapter = (v: RuralViewer, chapterId: string) => v.national || v.chapters.some((c) => c.id === chapterId);
