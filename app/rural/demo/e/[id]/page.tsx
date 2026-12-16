import { demoViewer } from "@/lib/rural/access";
import { EntrepreneurView } from "../../../_ui/EntrepreneurView";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <EntrepreneurView v={await demoViewer()} id={(await params).id} sp={{}} />;
}
