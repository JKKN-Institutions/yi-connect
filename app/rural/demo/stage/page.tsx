import { demoViewer } from "@/lib/rural/access";
import { StageView } from "../../_ui/StageView";

export default async function Page() {
  return <StageView v={await demoViewer()} />;
}
