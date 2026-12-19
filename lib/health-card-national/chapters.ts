/**
 * National's chapter and region labels (questions 6 and 7 of the Health Card form)
 * joined to Yi Connect's chapter list (yi.chapters). Pure: used by the page, the API
 * and the tests.
 *
 * National's list spells some chapters differently from yi.chapters, and lists two
 * chapters (Howrah, Srinagar) that yi.chapters does not have. Those two still file:
 * the card keeps National's label and an empty chapter_id.
 */

/** National label (trimmed) -> yi.chapters name, where the two differ. */
export const NATIONAL_TO_YI_CHAPTER: Readonly<Record<string, string>> = {
  Aurangabad: "Chhatrapati Sambhaji Nagar",
  Gurugram: "Gurgaon",
  Kanyakumari: "Kanniyakumari",
  Kozikode: "Kozhikode",
  Puducherry: "Pondicherry",
  Tiruppur: "Tirupur",
  Vizag: "Visakhapatnam",
};

/** National chapters with no yi.chapters row today. */
export const NATIONAL_ONLY_CHAPTERS: readonly string[] = ["Howrah", "Srinagar"];

/** yi.chapters region code -> National's exact region label (question 7). */
export const REGION_CODE_TO_NATIONAL: Readonly<Record<string, string>> = {
  ER: "Eastern Region",
  NER: "North Eastern Region",
  NR: "Northern Region",
  SRTN: "Southern Region (Tamil Nadu )",
  SRTKKA: "Southern Region ( Telangana, Karnataka, Kerala, Andhra Pradesh )",
  WR: "Western Region",
};

/** Regions for the two National-only chapters (not in yi.chapters). */
const NATIONAL_ONLY_REGION: Readonly<Record<string, string>> = {
  Howrah: "ER",
  Srinagar: "NR",
};

export type YiChapter = { id: string; name: string; region: string | null };

/** One chapter choice as the form shows it. `label` is National's exact string. */
export type ChapterOption = {
  label: string;
  chapterId: string | null;
  /** National's exact region label, or null when we cannot tell. */
  region: string | null;
};

const norm = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim().toLowerCase();

export function yiNameFor(nationalLabel: string): string {
  const t = nationalLabel.trim();
  return NATIONAL_TO_YI_CHAPTER[t] ?? t;
}

/** Build the chapter choices from National's labels plus yi.chapters (for ids and regions). */
export function buildChapterOptions(nationalLabels: readonly string[], yi: readonly YiChapter[]): ChapterOption[] {
  const byName = new Map(yi.map((c) => [norm(c.name), c]));
  return nationalLabels.map((label) => {
    const hit = byName.get(norm(yiNameFor(label)));
    const code = hit?.region ?? NATIONAL_ONLY_REGION[label.trim()] ?? null;
    return { label, chapterId: hit?.id ?? null, region: code ? REGION_CODE_TO_NATIONAL[code] ?? null : null };
  });
}

/** Match a yi_directory chapter name (e.g. "Erode") to National's label. */
export function nationalLabelForYiName(yiName: string | null | undefined, nationalLabels: readonly string[]): string | null {
  if (!yiName) return null;
  const n = norm(yiName);
  for (const label of nationalLabels) {
    if (norm(label) === n || norm(yiNameFor(label)) === n) return label;
  }
  return null;
}
