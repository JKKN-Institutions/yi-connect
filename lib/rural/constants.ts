export const BRAND = { saffron: "#FD7215", green: "#229434", navy: "#000066" };

export const STAGES = [
  { key: "onboarded", label: "Onboarded", hint: "Signed up, no help yet" },
  { key: "learning", label: "Learning", hint: "Attending sessions and training" },
  { key: "growing", label: "Growing", hint: "Sales or income going up" },
  { key: "scaling", label: "Scaling", hint: "New markets, staff or products" },
] as const;
export type StageKey = (typeof STAGES)[number]["key"];
export const stageLabel = (k: string) => STAGES.find((s) => s.key === k)?.label ?? k;

export const HELP_KINDS = [
  { key: "session", label: "Session attended", icon: "🎤" },
  { key: "mentoring", label: "Mentoring", icon: "🤝" },
  { key: "training", label: "Skill training", icon: "🛠️" },
  { key: "market", label: "Market / buyer link", icon: "🛒" },
  { key: "finance", label: "Loan / finance help", icon: "🏦" },
  { key: "scaleup", label: "Scale-up support", icon: "📈" },
  { key: "other", label: "Other help", icon: "✳️" },
] as const;
export const helpKind = (k: string) => HELP_KINDS.find((h) => h.key === k) ?? HELP_KINDS[6];

export const BUSINESS_TYPES = [
  "Food and snacks", "Tailoring and garments", "Handloom and weaving", "Handicrafts",
  "Dairy and cattle", "Farming and produce", "Poultry and goats", "Beauty and wellness",
  "Shop / retail", "Repair and services", "Other",
];


/** Days without help after which an entrepreneur shows up as a gap. */
export const GAP_DAYS = 30;

export const rupees = (n: number | null | undefined) =>
  n == null ? "—" : "₹" + Math.round(n).toLocaleString("en-IN");

/** Roles live in yi_directory.role_assignments with app = RURAL_APP. */
export const RURAL_APP = "rural";
export const RURAL_YEAR = 2026;
export const NATIONAL_ROLES = ["rural_admin", "rural_super_admin"];
export const CHAPTER_ROLES = [
  { key: "ri_chair", label: "RI Chair" },
  { key: "ri_co_chair", label: "RI Co-Chair" },
  { key: "ri_member", label: "RI member" },
] as const;
export const roleLabel = (r: string) =>
  CHAPTER_ROLES.find((x) => x.key === r)?.label ??
  ({ rural_admin: "National RI team", rural_super_admin: "National RI team", chapter_chair: "Chapter Chair", chapter_co_chair: "Chapter Co-Chair", platform_super_admin: "Platform admin", super_admin: "Platform admin" } as Record<string, string>)[r] ?? r;
