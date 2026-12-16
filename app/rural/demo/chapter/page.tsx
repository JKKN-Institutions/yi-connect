import { demoViewer } from "@/lib/rural/access";
import { ChapterView } from "../../_ui/ChapterView";

export default async function Page({ searchParams }: { searchParams: Promise<{ c?: string; q?: string }> }) {
  const { c, q } = await searchParams;
  return <ChapterView v={await demoViewer()} c={c} q={q} />;
}
