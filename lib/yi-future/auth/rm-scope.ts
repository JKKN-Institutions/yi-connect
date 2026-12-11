/**
 * Yi Future Regional Manager (RM) scope.
 *
 * An RM is a VIEW-ONLY, ZONE-SCOPED role (Director, 9 Dec 2026: "View all now,
 * own zone later"). Source of truth is yi_directory.role_assignments:
 *   app='future', role='future_rm', yi_zone=<zone>, is_active=true
 * (CLAUDE.md: yi_directory is the mother source — no per-vertical RM table).
 *
 * Zone of a chapter = future.chapters.region. NER is merged into ER (Director,
 * 9 Dec 2026), so an ER RM also covers chapters whose region is NER.
 *
 * `future_rm` is deliberately NOT in any national/chapter role set in
 * require-access.ts or admin-source.ts, so every existing write action and the
 * national admin area already refuse an RM. This file only grants READ scope
 * for the /yi-future/regional pages.
 *
 * Fail CLOSED: no person, no RM row, or an RM row whose zone is null/unknown
 * grants nothing. "no_zone" is a distinct status so the page can say so
 * explicitly instead of showing India-wide data or redirecting silently.
 */
import { cache } from "react";
import {
  createClient,
  createServiceClient,
} from "@/lib/yi-future/supabase/server";

export const ROLE_FUTURE_RM = "future_rm";

export const RM_ZONES = ["ER", "NER", "NR", "SRTKKA", "SRTN", "WR"] as const;
export type RmZone = (typeof RM_ZONES)[number];

export const RM_ZONE_LABELS: Record<RmZone, string> = {
  ER: "East + North-East",
  NER: "North-East",
  NR: "North",
  SRTKKA: "South (KKA)",
  SRTN: "South (TN)",
  WR: "West",
};

/** Chapter regions an RM of a given zone covers. NER merged into ER. */
const ZONE_REGIONS: Record<RmZone, string[]> = {
  ER: ["ER", "NER"],
  NER: ["NER"],
  NR: ["NR"],
  SRTKKA: ["SRTKKA"],
  SRTN: ["SRTN"],
  WR: ["WR"],
};

export type RmChapter = {
  id: string;
  name: string;
  city: string | null;
  region: string | null;
};

export type RmScope =
  | { status: "not_signed_in" }
  | { status: "not_rm" }
  | { status: "no_zone" }
  | {
      status: "ok";
      userId: string;
      zones: RmZone[];
      editionIds: string[];
      editionNames: string[];
      chapters: RmChapter[];
      chapterIds: string[];
    };

function isRmZone(z: string | null | undefined): z is RmZone {
  return !!z && (RM_ZONES as readonly string[]).includes(z);
}

async function resolve(): Promise<RmScope> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { status: "not_signed_in" };

  const svc = await createServiceClient();
  // yi_directory + future.chapters (a view) are not in the generated future
  // types → loose client (the established cross-schema pattern).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const dir = svc as any;

  // Person by user_id, falling back to email (same rule as require-access.ts).
  let personId: string | null = null;
  {
    const { data } = await dir
      .schema("yi_directory")
      .from("people")
      .select("id")
      .eq("user_id", user.id)
      .limit(2);
    const rows = (data as { id: string }[] | null) ?? [];
    if (rows.length === 1) personId = rows[0].id;
  }
  if (!personId && user.email) {
    const { data } = await dir
      .schema("yi_directory")
      .from("people")
      .select("id")
      .eq("email", user.email.toLowerCase())
      .limit(2);
    const rows = (data as { id: string }[] | null) ?? [];
    // Two people rows sharing an email = ambiguous → deny.
    if (rows.length === 1) personId = rows[0].id;
  }
  if (!personId) return { status: "not_rm" };

  const { data: roleRows, error: roleErr } = await dir
    .schema("yi_directory")
    .from("role_assignments")
    .select("yi_zone, yi_edition_id")
    .eq("person_id", personId)
    .eq("app", "future")
    .eq("role", ROLE_FUTURE_RM)
    .eq("is_active", true);
  if (roleErr) return { status: "not_rm" };
  const rows =
    (roleRows as { yi_zone: string | null; yi_edition_id: string | null }[] | null) ??
    [];
  if (rows.length === 0) return { status: "not_rm" };

  const zones = [...new Set(rows.map((r) => r.yi_zone).filter(isRmZone))];
  if (zones.length === 0) return { status: "no_zone" };

  // Edition: the one(s) the RM grant names; a grant with no edition follows
  // the active edition.
  const editionIds = new Set<string>();
  const needsActive = rows.some((r) => isRmZone(r.yi_zone) && !r.yi_edition_id);
  for (const r of rows) {
    if (isRmZone(r.yi_zone) && r.yi_edition_id) editionIds.add(r.yi_edition_id);
  }
  if (needsActive) {
    const { data: active } = await svc
      .schema("future")
      .from("editions")
      .select("id")
      .eq("is_active", true);
    for (const e of (active as { id: string }[] | null) ?? []) editionIds.add(e.id);
  }

  let editionNames: string[] = [];
  if (editionIds.size > 0) {
    const { data: eds } = await svc
      .schema("future")
      .from("editions")
      .select("id, name")
      .in("id", [...editionIds]);
    editionNames = ((eds as { id: string; name: string }[] | null) ?? []).map(
      (e) => e.name
    );
  }

  const regions = [...new Set(zones.flatMap((z) => ZONE_REGIONS[z]))];
  const { data: chRows } = await dir
    .schema("future")
    .from("chapters")
    .select("id, name, city, region")
    .in("region", regions)
    .eq("is_active", true)
    .order("name");
  const chapters = ((chRows as RmChapter[] | null) ?? []).filter(
    (c) => !!c.id && !!c.region && regions.includes(c.region)
  );

  return {
    status: "ok",
    userId: user.id,
    zones,
    editionIds: [...editionIds],
    editionNames,
    chapters,
    chapterIds: chapters.map((c) => c.id),
  };
}

/** Resolve the signed-in user's RM scope (memoised per request). */
export const resolveRmScope = cache(resolve);
