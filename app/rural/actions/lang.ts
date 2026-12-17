"use server";
import { cookies } from "next/headers";
import { LANG_COOKIE } from "@/lib/rural/i18n";

export async function setRuralLang(lang: string) {
  (await cookies()).set(LANG_COOKIE, lang === "ta" ? "ta" : "en", { path: "/rural", sameSite: "lax", maxAge: 365 * 86400 });
}
