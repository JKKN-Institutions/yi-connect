import { SmartForm } from "../smart-form";
import { loadChapterOptions } from "@/lib/health-card-national/server";
import { indiaToday, nationalQuestion } from "@/lib/health-card-national/smart-form";

export const dynamic = "force-dynamic";
export const metadata = { title: { absolute: "Yi Chapter Health Card · demo" } };

/**
 * Open demo: anyone with the link, made-up person, nothing saved or sent.
 * The form runs exactly as in real use, except that "file" stays on this phone.
 * One made-up card (Erode · Health · today) is "already filed" so the duplicate warning can be seen.
 */
export default async function HealthCardDemoPage() {
  const today = indiaToday();
  const chapters = await loadChapterOptions();
  const health = nationalQuestion(10).choices.find((c) => c.trim() === "Health")!;
  return (
    <SmartForm
      mode="demo"
      chapters={chapters}
      profile={{ name: "Demo Member", role: "Chapter Vertical Head", email: "demo.member@example.com", chapterLabel: "Erode" }}
      today={today}
      demoFiled={{ chapter: "Erode", date: today, vertical: health, name: "Priya (made-up)" }}
    />
  );
}
