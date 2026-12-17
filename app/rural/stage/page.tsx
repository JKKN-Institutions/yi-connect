import { getRuralAccess } from "@/lib/rural/access";
import { NoAccess } from "../_ui/Shell";
import { StageView } from "../_ui/StageView";

export default async function Page() {
  const a = await getRuralAccess();
  if (!a.ok) return <NoAccess title={a.signedIn ? undefined : "Sign in to continue"} reason={a.reason} signIn={!a.signedIn} />;
  const v = a.viewer;
  return <StageView v={v} />;
}
