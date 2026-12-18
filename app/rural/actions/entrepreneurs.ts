"use server";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { ruralTeamUserIds, sendRuralAlert } from "@/lib/rural/push";
import { allChapters, canSeeChapter, getRuralAccess } from "@/lib/rural/access";
import { getEntrepreneur } from "@/lib/rural/data";
import { cleanPhone, indiaToday, riDb } from "@/lib/rural/db";
import { savePhoto } from "@/lib/rural/media";
import { BUSINESS_TYPES, HELP_KINDS, STAGES } from "@/lib/rural/constants";
import type { FormState, NewState } from "@/lib/rural/form-state";

export async function createEntrepreneur(_prev: NewState, form: FormData): Promise<NewState> {
  const a = await getRuralAccess();
  if (!a.ok) return { error: a.reason };
  const user = a.viewer;
  const v = Object.fromEntries([...form.entries()].filter(([, x]) => typeof x === "string")) as Record<string, string>;
  const back = (error: string) => ({ error, values: v });

  const chapterId = user.national || user.chapters.length > 1 ? v.chapter_id : user.chapters[0]?.id;
  if (!chapterId || !canSeeChapter(user, chapterId)) return back("Pick the chapter this entrepreneur belongs to.");
  const name = (v.full_name ?? "").trim();
  if (name.length < 2) return back("Enter the entrepreneur's full name.");
  const phone = cleanPhone(v.phone);
  if (!phone) return back("Enter a valid 10-digit mobile number.");
  const whatsapp = v.same_whatsapp === "on" ? phone : v.whatsapp ? cleanPhone(v.whatsapp) : null;
  if (v.same_whatsapp !== "on" && v.whatsapp && !whatsapp) return back("The WhatsApp number does not look right.");
  if (!BUSINESS_TYPES.includes(v.business_type)) return back("Pick the type of business.");
  const email = (v.email ?? "").trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return back("The email address does not look right.");
  const income = v.start_monthly_income ? Number(v.start_monthly_income.replace(/[,₹\s]/g, "")) : null;
  if (income != null && (!Number.isFinite(income) || income < 0 || income > 10_000_000)) return back("Starting monthly income should be a number in rupees.");
  if (v.consent !== "on") return back("Please read the consent line to the entrepreneur and tick it before saving.");

  // One entrepreneur per phone, across India. Say which chapter has them (never the other chapter's details).
  const { data: dup } = await riDb().from("ri_entrepreneurs").select("ri_code, chapter_id").eq("phone", phone).eq("is_demo", false).maybeSingle();
  if (dup) {
    const ch = (await allChapters()).find((c) => c.id === dup.chapter_id)?.name ?? "another";
    return back(`This mobile number is already signed up as ${dup.ri_code} by the ${ch} chapter. If this is a mistake, contact the national RI team.`);
  }

  let photo: string | null = null, logo: string | null = null;
  try {
    photo = await savePhoto(form.get("photo"), `entrepreneurs/${chapterId}`);
    logo = await savePhoto(form.get("logo"), `logos/${chapterId}`);
  } catch (e) {
    return back((e as Error).message);
  }

  const chap = (await allChapters()).find((c) => c.id === chapterId);
  const { data, error } = await riDb().from("ri_entrepreneurs").insert({
    chapter_id: chapterId, full_name: name, phone, whatsapp, email: email || null,
    business_name: (v.business_name ?? "").trim() || null, business_type: v.business_type,
    village: (v.village ?? "").trim() || null, district: (v.district ?? "").trim() || null, state: chap?.state ?? null,
    photo_path: photo, logo_path: logo, start_monthly_income: income, consent_at: new Date().toISOString(), created_by: user.userId,
  }).select("id").single();
  if (error) {
    if (error.code === "23505") return back("This mobile number was just signed up by someone else. Search for it before trying again.");
    return back("Could not save. Please try again.");
  }
  const chName = chap?.name ?? "A";
  const actor = user.userId;
  after(async () => {
    // Counts only: the alert shows on lock screens.
    const { count } = await riDb().from("ri_entrepreneurs").select("id", { count: "exact", head: true }).eq("chapter_id", chapterId).eq("is_demo", false);
    const to = (await ruralTeamUserIds({ chapterName: chap?.name, national: true })).filter((id) => id !== actor);
    await sendRuralAlert(to, { title: "Yi RI: new sign-up", body: `${chName} chapter signed up an entrepreneur. ${count ?? "?"} signed up in ${chName} so far.`, url: `/rural/chapter?c=${chapterId}`, tag: `ri-signup-${chapterId}` });
  });
  redirect(`/rural/e/${data.id}?new=1`);
}

export async function logHelp(id: string, _prev: FormState, form: FormData): Promise<FormState> {
  const a = await getRuralAccess();
  if (!a.ok) return { error: a.reason };
  const user = a.viewer;
  const e = await getEntrepreneur(false, id);
  if (!e || !canSeeChapter(user, e.chapter_id)) return { error: "You can only update entrepreneurs in your own chapter." };
  const kind = String(form.get("kind") ?? "");
  if (!HELP_KINDS.some((k) => k.key === kind)) return { error: "Pick what kind of help it was." };
  const title = String(form.get("title") ?? "").trim();
  if (title.length < 3) return { error: "Write one line on what was done." };
  const on = String(form.get("happened_on") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(on) || on > indiaToday()) return { error: "Pick the date it happened (not in the future)." };
  const pc = String(form.get("people_count") ?? "").trim();
  const people = pc ? Number(pc) : null;
  if (people != null && (!Number.isInteger(people) || people < 0 || people > 100000)) return { error: "Number of people should be a whole number." };
  const stage = String(form.get("stage_after") ?? "");
  if (stage && !STAGES.some((s) => s.key === stage)) return { error: "Pick a valid stage." };
  let photo: string | null = null;
  try { photo = await savePhoto(form.get("photo"), `help/${e.chapter_id}`); } catch (err) { return { error: (err as Error).message }; }

  const { error } = await riDb().from("ri_help_logs").insert({
    entrepreneur_id: e.id, kind, title, note: String(form.get("note") ?? "").trim() || null,
    happened_on: on, people_count: people, photo_path: photo, stage_after: stage || null, logged_by: user.userId, logged_by_name: `${user.name} (${user.title})`,
  });
  if (error) return { error: "Could not save. Please try again." };
  if (stage && stage !== e.stage) await riDb().from("ri_entrepreneurs").update({ stage }).eq("id", e.id);
  else if (e.stage === "onboarded") await riDb().from("ri_entrepreneurs").update({ stage: "learning" }).eq("id", e.id);
  redirect(`/rural/e/${e.id}?saved=1`);
}

export async function addIncome(id: string, _prev: FormState, form: FormData): Promise<FormState> {
  const a = await getRuralAccess();
  if (!a.ok) return { error: a.reason };
  const user = a.viewer;
  const e = await getEntrepreneur(false, id);
  if (!e || !canSeeChapter(user, e.chapter_id)) return { error: "You can only update entrepreneurs in your own chapter." };
  const m = String(form.get("month") ?? "");
  if (!/^\d{4}-\d{2}$/.test(m) || m > indiaToday().slice(0, 7)) return { error: "Pick the month (not a future month)." };
  const amount = Number(String(form.get("amount") ?? "").replace(/[,₹\s]/g, ""));
  if (!Number.isFinite(amount) || amount < 0 || amount > 10_000_000) return { error: "Enter the income for that month in rupees." };
  const { error } = await riDb().from("ri_income_entries").upsert({
    entrepreneur_id: e.id, month: `${m}-01`, amount: Math.round(amount),
    note: String(form.get("note") ?? "").trim() || null, logged_by: user.userId,
  }, { onConflict: "entrepreneur_id,month" });
  if (error) return { error: "Could not save. Please try again." };
  redirect(`/rural/e/${e.id}?saved=1`);
}
