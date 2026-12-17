"use server";
import { revalidatePath } from "next/cache";
import { allChapters, getRuralAccess } from "@/lib/rural/access";
import { riDb } from "@/lib/rural/db";
import { CHAPTER_ROLES, RURAL_APP } from "@/lib/rural/constants";

export type TeamState = { error?: string; ok?: string; values?: Record<string, string> } | undefined;

/** National RI team only. Every action re-checks; the page guard is not enough. */
async function national() {
  const a = await getRuralAccess();
  return a.ok && a.viewer.national && !a.viewer.demo ? a.viewer : null;
}

/** Give an existing Yi Connect person an RI role (writes yi_directory.role_assignments, the canonical source). */
export async function grantRole(_prev: TeamState, form: FormData): Promise<TeamState> {
  if (!(await national())) return { error: "Only the national RI team can add people." };
  const v = Object.fromEntries([...form.entries()].map(([k, x]) => [k, String(x).trim()]));
  const back = (error: string) => ({ error, values: v });
  const email = (v.email ?? "").toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return back("Enter the email they use to sign in to Yi Connect.");
  const national_ = v.role === "rural_admin";
  if (!national_ && !CHAPTER_ROLES.some((r) => r.key === v.role)) return back("Pick their RI role.");
  const chapter = national_ ? null : (await allChapters()).find((c) => c.id === v.chapter_id);
  if (!national_ && !chapter) return back("Pick their chapter.");
  const dir = riDb().schema("yi_directory");
  const { data: people } = await dir.from("people").select("id, full_name").ilike("email", email.replace(/[\\%_]/g, (c) => `\\${c}`)).limit(2);
  if (!people?.length) return back("No Yi Connect person has that email yet. They need a Yi Connect login first.");
  if (people.length > 1) return back("Two people share that email in Yi Connect. Ask the Yi Connect team to fix it first.");
  const p = people[0];
  let dupQ = dir.from("role_assignments").select("id").eq("person_id", p.id).eq("app", RURAL_APP).eq("role", v.role).eq("is_active", true);
  dupQ = chapter ? dupQ.eq("yi_chapter", chapter.name) : dupQ.is("yi_chapter", null);
  const { data: dup } = await dupQ.limit(1);
  if (dup?.length) return back(`${p.full_name} already has this role.`);
  const label = national_ ? "National RI team" : CHAPTER_ROLES.find((r) => r.key === v.role)!.label;
  const { error } = await dir.from("role_assignments").insert({
    person_id: p.id, app: RURAL_APP, role: v.role, yi_chapter: chapter?.name ?? null,
    title: label, is_active: true, is_primary: false,
  });
  if (error) return back("Could not save the role. Please try again.");
  revalidatePath("/rural/team");
  return { ok: `${p.full_name} is now ${label}${chapter ? ` for ${chapter.name}` : ""}. They see it next time they open /rural.` };
}

/** Switch an RI role off (kept for history, never deleted). */
export async function endRole(_prev: TeamState, form: FormData): Promise<TeamState> {
  if (!(await national())) return { error: "Only the national RI team can remove people." };
  const id = String(form.get("id") ?? "");
  const dir = riDb().schema("yi_directory");
  const { data: row } = await dir.from("role_assignments").select("id, app").eq("id", id).maybeSingle();
  if (!row || row.app !== RURAL_APP) return { error: "That RI role was not found." };
  const { error } = await dir.from("role_assignments").update({ is_active: false }).eq("id", id);
  if (error) return { error: "Could not remove the role. Please try again." };
  revalidatePath("/rural/team");
  return { ok: "Role removed." };
}
