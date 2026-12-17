import { redirect } from "next/navigation";
import { getRuralAccess } from "@/lib/rural/access";
import { NoAccess } from "./_ui/Shell";

export const dynamic = "force-dynamic";

export default async function RuralHome() {
  const a = await getRuralAccess();
  if (!a.ok) return <NoAccess title={a.signedIn ? undefined : "Sign in to continue"} reason={a.reason} signIn={!a.signedIn} />;
  const v = a.viewer;
  redirect(v.national ? "/rural/national" : "/rural/chapter");
}
