import { getRuralAccess } from "@/lib/rural/access";
import { NoAccess } from "../_ui/Shell";
import { ChapterView } from "../_ui/ChapterView";

export default async function Page({ searchParams }: { searchParams: Promise<{ c?: string; q?: string; due?: string }> }) {
  const a = await getRuralAccess();
  if (!a.ok) return <NoAccess title={a.signedIn ? undefined : "Sign in to continue"} reason={a.reason} signIn={!a.signedIn} />;
  const v = a.viewer;
  const { c, q, due } = await searchParams;
  return <ChapterView v={v} c={c} q={q} due={due === "1"} />;
}
