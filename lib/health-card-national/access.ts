/**
 * Who may do what on the national Health Card (Director, 19 Dec 2026). Pure: the server
 * (server.ts, the routes) and the tests call these same functions.
 *
 *  1. WHO FILES: only people Yi Connect already knows, with a chapter role. Two sources,
 *     either is enough:
 *       a. yi_directory (the canonical identity store for every Yi app): an active person
 *          holding an active, in-date role assignment whose chapter is one of National's
 *          chapters: Chair, Co-Chair, a vertical's chapter roles (YIP chapter admin /
 *          organiser, RI chair / member, Varnam, Yi Future core team, ...). Roles held by
 *          people outside Yi (a college's Yuva institution coordinator, a Yuva mentor)
 *          do not count.
 *       b. Yi Connect's own chapter records: an active yi_connect.members row with a
 *          chapter, holding the Chair, Co-Chair, EC Member or Executive Member role
 *          (yi_connect.user_roles). A plain "Member" role does not count.
 *     A login with no such role is refused, never given a card.
 *  2. CHAPTER MEMORY: a chapter's earlier cards (partners, schools, guests) and its Yi
 *     Connect events go only to filers of that same chapter.
 *  3. CHAIR / CO-CHAIR: both may correct or remove that chapter's cards; every correct,
 *     remove and put-back is written to the card's change_log with who and why.
 */
import { nationalLabelForYiName } from "./chapters";

export const NOT_KNOWN_MESSAGE = "We couldn't find you in Yi Connect. Ask your Chapter Chair to add you.";

/**
 * Chapter-wide chair roles, matched by role name on any app: the same rule as
 * CHAPTER_WIDE_CHAIR_ROLES in lib/yi/auth/yi-directory-roles.ts (chapter_chair is being
 * re-tagged from app='future' to app='yi'; no other app uses these names).
 */
export const CHAIR_ROLES: readonly string[] = ["chapter_chair", "chapter_co_chair"];

/** One role row with `is_active` already EFFECTIVE (stored flag AND inside its date window). */
export type HcRole = { app: string; role: string; yi_chapter: string | null; is_active: boolean; is_primary?: boolean };
export type HcIdentity = { personId: string; name: string; roles: HcRole[] } | null;

function labelsFor(roles: readonly HcRole[], nationalLabels: readonly string[], keep: (r: HcRole) => boolean): string[] {
  const out = new Set<string>();
  for (const r of roles) {
    if (!r.is_active || !keep(r)) continue;
    const label = nationalLabelForYiName((r.yi_chapter ?? "").trim() || null, nationalLabels);
    if (label) out.add(label);
  }
  return [...out];
}

/** National chapter labels this person files for (any active chapter role). Empty = not known. */
export function filerChapters(id: HcIdentity, nationalLabels: readonly string[]): string[] {
  return id ? labelsFor(id.roles, nationalLabels, isMemberRole) : [];
}

/** National chapter labels this person may correct / remove cards for (Chair or Co-Chair). */
export function chairChapters(id: HcIdentity, nationalLabels: readonly string[]): string[] {
  return id ? labelsFor(id.roles, nationalLabels, (r) => CHAIR_ROLES.includes(r.role)) : [];
}

/** Directory roles held by people outside Yi (college staff, outside mentors): never make a filer. */
export const NON_MEMBER_DIRECTORY_ROLES: ReadonlyArray<{ app: string; role: string }> = [
  { app: "yuva", role: "institution_coordinator" },
  { app: "yuva", role: "mentor" },
];
const isMemberRole = (r: HcRole) => !NON_MEMBER_DIRECTORY_ROLES.some((n) => n.app === r.app && n.role === r.role);

/** Yi Connect's own role names (yi_connect.roles) that are chapter roles, as directory-style role names. */
export const YI_CONNECT_CHAPTER_ROLES: Readonly<Record<string, string>> = {
  Chair: "chapter_chair",
  "Co-Chair": "chapter_co_chair",
  "EC Member": "ec_member",
  "Executive Member": "executive_member",
};

/**
 * Source b: a Yi Connect member's chapter roles, in the same shape as directory roles.
 * Only an active membership with a chapter, and only the chapter roles above.
 */
export function rolesFromYiConnect(member: { membership_status: string | null; chapterName: string | null } | null, roleNames: readonly string[]): HcRole[] {
  if (!member || member.membership_status !== "active" || !(member.chapterName ?? "").trim()) return [];
  const out: HcRole[] = [];
  for (const name of new Set(roleNames)) {
    const role = YI_CONNECT_CHAPTER_ROLES[name];
    if (role) out.push({ app: "yi_connect", role, yi_chapter: member.chapterName, is_active: true });
  }
  return out;
}

export const isKnownFiler = (id: HcIdentity, nationalLabels: readonly string[]) => filerChapters(id, nationalLabels).length > 0;

/** May this filer see `chapter`'s earlier cards and events? Only a filer of that chapter. */
export function memoryAllowed(myChapters: readonly string[], chapter: string): boolean {
  return !!chapter && myChapters.includes(chapter);
}

/**
 * The yi_directory person for a login, from the rows found by the login's (verified)
 * email when none is linked by user id. Only a row not yet linked to another login
 * counts, and two or more such rows are ambiguous: fail closed (null).
 */
export function pickPersonByEmail<T extends { user_id: string | null }>(rows: readonly T[], userId: string): T | null {
  const usable = rows.filter((r) => r.user_id === null || r.user_id === userId);
  return usable.length === 1 ? usable[0] : null;
}

/** One line of a card's change history (yi_connect.national_health_cards.change_log). */
export type ChangeEntry = {
  at: string;
  action: "corrected" | "removed" | "put_back";
  by: string;
  by_email: string;
  reason: string;
};

/** A reason as stored: trimmed, at most 500 characters; "" when missing. */
export const cleanReason = (raw: unknown) => (typeof raw === "string" ? raw.replace(/\s+/g, " ").trim().slice(0, 500) : "");

/** Correct and remove need a reason; put back does not (it records "Put back"). */
export function reasonRequired(action: ChangeEntry["action"]) {
  return action !== "put_back";
}

/** The change_log after one more action. Never drops earlier lines. */
export function appendChange(log: unknown, entry: ChangeEntry): ChangeEntry[] {
  const prev = Array.isArray(log) ? (log as ChangeEntry[]) : [];
  return [...prev, { ...entry, reason: entry.reason || (entry.action === "put_back" ? "Put back" : entry.reason) }];
}
