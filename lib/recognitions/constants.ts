/**
 * Yi Recognitions — fixed vocabulary from the spec.
 *
 * Sources:
 *   mail 1 (process flow)            verticals, categories, word limits
 *   Latest_Evaluation_Matrix doc     Layer 2 / Layer 3 parameters, weights
 *
 * Mail 1 lists "Health" twice in the apply matrix; it is one vertical here.
 * recognitions_04 (Director, 2026-10-15): 14 recognitions, any slug allowed.
 */

/**
 * The kinds of recognition (recognition_awards.kind, recognitions_04). They
 * group the chapter's list and pick a ribbon for a recognition the app does
 * not know by name.
 */
export const KINDS = ["project", "initiative", "stakeholder", "sports", "branding"] as const;
export type AwardKind = (typeof KINDS)[number];

/** Group headings on the chapter's list (plural). */
export const KIND_LABEL: Record<AwardKind, string> = {
  project: "Projects",
  initiative: "Initiatives",
  stakeholder: "Stakeholders",
  sports: "Sports",
  branding: "BCDE",
};

/** One recognition's kind (singular), for the control room. */
export const KIND_SINGULAR: Record<AwardKind, string> = {
  project: "Project",
  initiative: "Initiative",
  stakeholder: "Stakeholder",
  sports: "Sports",
  branding: "BCDE",
};

export function isKind(v: unknown): v is AwardKind {
  return typeof v === "string" && (KINDS as readonly string[]).includes(v);
}

/**
 * Recognitions grouped by kind, in KINDS order, keeping each group's own
 * order. Any without a kind (rows from before recognitions_04) come last
 * under "Other recognitions". Empty groups are left out.
 */
export function groupByKind<T extends { kind: AwardKind | null }>(
  items: T[]
): Array<{ kind: AwardKind | null; label: string; items: T[] }> {
  const groups: Array<{ kind: AwardKind | null; label: string; items: T[] }> = KINDS.map((k) => ({
    kind: k,
    label: KIND_LABEL[k],
    items: items.filter((i) => i.kind === k),
  }));
  groups.push({ kind: null, label: "Other recognitions", items: items.filter((i) => !isKind(i.kind)) });
  return groups.filter((g) => g.items.length > 0);
}

/**
 * A recognition's key (recognition_awards.vertical). Any short slug: the
 * super admin may add recognitions the app has never heard of
 * (recognitions_04), so this is a string, not a fixed union.
 */
export type Vertical = string;

/** Same rule as the database CHECK in recognitions_04. */
export const SLUG_RE = /^[a-z][a-z0-9_]{1,39}$/;

/**
 * The recognitions the app knows by name. The 14 of 2026 (Director,
 * 2026-10-15) in their default order, then the two retired keys so older
 * cycles still read well. Titles are defaults only: the real title is the
 * row's, and the super admin renames it in the control room.
 */
export const KNOWN_RECOGNITIONS: Array<{ slug: string; kind: AwardKind; title: string; current: boolean }> = [
  { slug: "masoom", kind: "project", title: "Masoom", current: true },
  { slug: "road_safety", kind: "project", title: "Road Safety", current: true },
  { slug: "climate", kind: "project", title: "Climate Change", current: true },
  { slug: "health", kind: "project", title: "Health", current: true },
  { slug: "accessibility", kind: "project", title: "Accessibility", current: true },
  { slug: "entrepreneurship", kind: "initiative", title: "Entrepreneurship", current: true },
  { slug: "innovation", kind: "initiative", title: "Innovation", current: true },
  { slug: "learning", kind: "initiative", title: "Learning", current: true },
  { slug: "membership", kind: "stakeholder", title: "Membership", current: true },
  { slug: "yuva", kind: "stakeholder", title: "Yuva", current: true },
  { slug: "thalir", kind: "stakeholder", title: "Thalir", current: true },
  { slug: "rural", kind: "stakeholder", title: "Rural Initiatives", current: true },
  { slug: "sports", kind: "sports", title: "Sports", current: true },
  { slug: "branding", kind: "branding", title: "BCDE", current: true },
  { slug: "impact", kind: "initiative", title: "Impact", current: false },
  { slug: "future", kind: "initiative", title: "Future", current: false },
];

/** The current set of recognition keys, in default order. */
export const VERTICALS: readonly string[] = KNOWN_RECOGNITIONS.filter((r) => r.current).map((r) => r.slug);

/** Default names of the known keys. For any recognition use verticalLabel(), which falls back on the title. */
export const VERTICAL_LABEL: Record<string, string> = Object.fromEntries(
  KNOWN_RECOGNITIONS.map((r) => [r.slug, r.title])
);

/** The default kind of a known key, or null for one the app doesn't know. */
export function knownKind(slug: string): AwardKind | null {
  return KNOWN_RECOGNITIONS.find((r) => r.slug === slug)?.kind ?? null;
}

/** A recognition's short name: the known default, else its own title, else its key. */
export function verticalLabel(a: { vertical: string; title?: string | null }): string {
  return VERTICAL_LABEL[a.vertical] ?? (a.title?.trim() || a.vertical);
}

export const CATEGORIES = ["pioneers", "trailblazers", "sparks"] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABEL: Record<Category, string> = {
  pioneers: "Pioneers",
  trailblazers: "Trailblazers",
  sparks: "Sparks",
};

/** Yi zone codes — the same key in yi.chapters.region and role_assignments.yi_zone. */
export const REGIONS = ["ER", "NER", "NR", "SRTKKA", "SRTN", "WR"] as const;
export type Region = (typeof REGIONS)[number];
// Shown as Yi's own codes. No expanded names: guessing them would be wrong.

export type Layer = "rm" | "nmt";

export const LAYER_LABEL: Record<Layer, string> = {
  rm: "Regional Mentor",
  nmt: "National Management Team",
};

/** Parameter keys are positional (p1..p5); labels come from the matrix doc. */
export const PARAM_KEYS = ["p1", "p2", "p3", "p4", "p5"] as const;
export type ParamKey = (typeof PARAM_KEYS)[number];

export type ParamDef = { key: ParamKey; label: string; hint: string };

// Hints are the Latest Evaluation Matrix's own definition and indicators, word for word (Director, 2026-10-15).
export const LAYER2_PARAMS: ParamDef[] = [
  {
    key: "p1",
    label: "Planning & Execution",
    hint: "Ability of the chapter to convert plans into well-executed initiatives. Indicators: quality of planning; timely execution; resource utilisation; consistency of delivery.",
  },
  {
    key: "p2",
    label: "CMP Achievement",
    hint: "Extent to which the chapter delivers against its committed CMP objectives. Indicators: CMP targets achieved; timeliness; quality of execution; reporting discipline.",
  },
  {
    key: "p3",
    label: "Innovation",
    hint: "Ability to introduce meaningful new approaches, formats or solutions that create additional value. Indicators: new ideas/approaches; problem-solving; relevance; meaningful differentiation.",
  },
  {
    key: "p4",
    label: "Stakeholder Engagement",
    hint: "Effectiveness in engaging and creating value for the chapter’s stakeholders. Indicators: member engagement; Yuva/Thalir/RI engagement; quality of relationships; inclusivity.",
  },
  {
    key: "p5",
    label: "Response",
    hint: "Responsiveness of the chapter to organisational requirements, opportunities and feedback. Indicators: timeliness of responses; responsiveness to regional/national teams; adaptability; closure of action points.",
  },
];

export const LAYER3_PARAMS: ParamDef[] = [
  {
    key: "p1",
    label: "Innovation & 3A Alignment",
    hint: "Extent to which a non-CMP initiative demonstrates meaningful innovation while aligning with Yi’s 3 A’s – Awareness, Action & Advocacy. Indicators: novelty of approach; problem addressed; meaningful innovation; alignment with Awareness, Action or Advocacy; value created beyond routine CMP delivery.",
  },
  {
    key: "p2",
    label: "Scalability",
    hint: "Potential for the initiative or model to be replicated by other chapters or adapted at a larger scale. Indicators: ease of replication; cost/resource efficiency; transferability; documentation/process; potential for national adoption.",
  },
  {
    key: "p3",
    label: "National Alignment",
    hint: "Extent to which the initiative advances Yi’s broader strategic priorities and vision. Indicators: alignment with Yi strategy; relevance to national priorities; contribution to organizational objectives; strategic relevance.",
  },
  {
    key: "p4",
    label: "Measurable Impact",
    hint: "Extent to which the initiative creates demonstrable transformation rather than merely generating participation or attendance. Indicators: quantifiable outcomes; behavioural/social change; beneficiary outcomes; evidence of transformation; sustainability.",
  },
  {
    key: "p5",
    // A normal NMT measure, like p1-p4 (Director, 2026-10-15, from the
    // Latest Evaluation Matrix). Marked 0-10 since 30 Oct; the NMT total is /50.
    label: "Storytelling & Documentation",
    hint: "Ability to capture and communicate the initiative as a compelling, evidence-backed case study. Indicators: quality of documentation; clear problem–solution–impact narrative; evidence/data; visual assets; replicability of the story.",
  },
];

export const PARAMS_FOR_LAYER: Record<Layer, ParamDef[]> = {
  rm: LAYER2_PARAMS,
  nmt: LAYER3_PARAMS,
};

/**
 * Part B (the five parameters) is marked 0-10 since the 30 Oct model change
 * (Piyush; the Director chose 0-10), so a layer total is out of 50.
 */
export const MAX_PARAM = 10;
export const MAX_LAYER_TOTAL = PARAM_KEYS.length * MAX_PARAM;

/**
 * Part A (30 Oct): every RM and NMT member marks the recognition's own
 * Health Card measures (recognition_health_card_measures), each 0-10.
 * Stored in recognition_scores.params next to p1..p5 as `a_<measure_key>`.
 */
export const PART_A_MAX = 10;
export const PART_A_PREFIX = "a_";

/** Word limits: mail 1's, plus the 2026 "why" (recognitions_04). */
export const WORDS = {
  nominationReason: 50,
  flagshipEvent: 50,
  announcementDraft: 100,
  evaluatorReason: 50,
  /** A checker's "send back" note — same 50-word cap as other notes. */
  returnNote: 50,
  /** National Leadership's reason for adding a chapter that did not nominate (Director, 2026-10-10). */
  nlAddedReason: 100,
  nmtComments: 250,
  /** The chapter's "Why should your chapter get this recognition?" (Director, 2026-10-15). */
  justification: 100,
  top3Rationale: 300,
  top3Citation: 250,
  /** Stage 2: the NMT's reason for a chapter's final rank (Piyush, 28 Oct 2026). */
  rankReason: 100,
} as const;

export const RANK_LABEL: Record<1 | 2 | 3, string> = {
  1: "Finalist",
  2: "Finalist",
  3: "Finalist",
};

/** Roles in yi_directory.role_assignments with app='recognitions'. */
export const RX_APP = "recognitions";
export const RX_ROLES = {
  superAdmin: "recognitions_super_admin",
  nationalLeadership: "national_leadership",
  /** National Leadership with view rights only: reads everything National Leadership reads, decides nothing (Piyush, 18 Nov). */
  nationalLeadershipView: "national_leadership_view",
  chapterRep: "chapter_rep",
  rm: "rm",
  /** Checks nominations from one region (yi_zone). Piyush's 2026 deck. */
  regionalChair: "regional_chair",
  nmt: "nmt",
  nmtLeader: "nmt_leader",
} as const;

/** The database CHECK on recognition_nominations.justification (recognitions_04). */
export const JUSTIFICATION_MAX_CHARS = 2000;

/**
 * The Regional Chair + Regional Mentor check step (recognitions_02). Not used
 * in 2026 (Director, 2026-10-15): a submitted nomination goes straight into
 * the race. Hidden, not deleted: set this back to true to bring the Check
 * desk, its actions and its wording back.
 */
export const CHECK_STEP_ENABLED = false;

/**
 * The NMT leader's send-back to the Regional Mentors (recognitions_05).
 * Closed from 20 Nov 2026 (Piyush, national lead, approved by the Director):
 * no NMT may send marks back to the Mentors any more. The server action
 * refuses and the Stage 2 room shows a one-line notice instead of the
 * button. Earlier send-backs, their history and the Mentors' open re-score
 * window (until the Stage 2 deadline) are untouched. Hidden, not deleted:
 * set this back to true to bring the button and the action back.
 */
export const MENTOR_SENDBACK_ENABLED = false;

/** What the NMT leader is told when the send-back to the Mentors is closed. */
export const MENTOR_SENDBACK_CLOSED =
  "Sending marks back to the Regional Mentors is closed from 20 Nov 2026. Marks already sent back stay as they are.";

/**
 * Piyush, 25 Nov 12:18: "RMs dont re-evaluate. only NMTs will do it. RM
 * scores remain intact as before." The Regional Mentors' marks close for good
 * at the original Stage 2 close, even if the Stage 2 deadline is moved later
 * to reopen the NMT leader's ranking for recognitions not ranked in time.
 */
export const MENTOR_MARKS_CLOSE_AT = "2026-11-20T23:59:00+05:30";

/**
 * Piyush, 30 Nov 21:57: "Can we allow the other nmt to finish pending scoring";
 * the Director chose (30 Nov 22:1x) to open it for every NMT member, not only
 * Learning. An NMT member may give and submit any mark still missing from
 * their sheet (marks only, never flags; a submitted mark stays frozen) on any
 * recognition National Leadership has not approved, until this time or the
 * Stage 2 deadline, whichever comes first. Moving the Stage 2 deadline later
 * does not extend it. false = NMT marks locked again (the 5 Nov rule).
 */
export const NMT_LATE_MARKS_ENABLED = true;
export const NMT_LATE_MARKS_CLOSE_AT = "2026-12-01T23:59:00+05:30";

/**
 * Piyush, 28 Oct 11:05: an evaluator's home chapter is recorded and flagged
 * wherever their marks appear, but they still score it. False = home
 * chapters never hide a nomination; true restores the old rule that an
 * evaluator never scores a chapter they are linked to (mail 3).
 */
export const HOME_CHAPTER_BLOCKS_SCORING = false;
