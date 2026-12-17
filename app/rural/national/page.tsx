import { getRuralAccess } from "@/lib/rural/access";
import { NoAccess } from "../_ui/Shell";
import { NationalView } from "../_ui/NationalView";

export default async function Page({ searchParams }: { searchParams: Promise<{ sort?: string }> }) {
  const a = await getRuralAccess();
  if (!a.ok) return <NoAccess title={a.signedIn ? undefined : "Sign in to continue"} reason={a.reason} signIn={!a.signedIn} />;
  const v = a.viewer;
  return <NationalView v={v} sort={(await searchParams).sort} />;
}
