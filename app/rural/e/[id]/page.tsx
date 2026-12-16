import { getRuralAccess } from "@/lib/rural/access";
import { NoAccess } from "../../_ui/Shell";
import { EntrepreneurView } from "../../_ui/EntrepreneurView";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ new?: string; saved?: string }> }) {
  const a = await getRuralAccess();
  if (!a.ok) return <NoAccess title={a.signedIn ? undefined : "Sign in to continue"} reason={a.reason} signIn={!a.signedIn} />;
  const v = a.viewer;
  return <EntrepreneurView v={v} id={(await params).id} sp={await searchParams} />;
}
