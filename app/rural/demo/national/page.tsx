import { demoViewer } from "@/lib/rural/access";
import { NationalView } from "../../_ui/NationalView";

export default async function Page({ searchParams }: { searchParams: Promise<{ sort?: string }> }) {
  return <NationalView v={await demoViewer()} sort={(await searchParams).sort} />;
}
