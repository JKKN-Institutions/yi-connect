import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminShell, type NavItem } from "@/components/yi-future/admin/AdminShell";
import { resolveRmScope, RM_ZONE_LABELS } from "@/lib/yi-future/auth/rm-scope";

export const dynamic = "force-dynamic";

const NAV: NavItem[] = [
  { label: "Overview", href: "/yi-future/regional" },
  { label: "Chapters", href: "/yi-future/regional/chapters" },
  { label: "Teams", href: "/yi-future/regional/teams" },
  { label: "Delegates", href: "/yi-future/regional/delegates" },
];

function Notice({
  kicker,
  title,
  body,
}: {
  kicker: string;
  title: string;
  body: string;
}) {
  return (
    <main className="min-h-screen bg-ivory flex items-center justify-center px-6">
      <div className="max-w-md w-full rounded-2xl border border-navy/10 bg-white p-8 text-center shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wide text-amber-600">
          {kicker}
        </p>
        <h1 className="mt-3 text-xl font-semibold text-navy">{title}</h1>
        <p className="mt-3 text-sm text-navy/60">{body}</p>
        <div className="mt-6 flex flex-col gap-2">
          <Link
            href="/yi-future"
            className="rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy/90"
          >
            Back to Yi Future
          </Link>
          <Link
            href="/yi-future/access"
            className="text-xs font-medium text-navy/60 hover:text-navy"
          >
            Sign in with a different account
          </Link>
        </div>
      </div>
    </main>
  );
}

/**
 * Regional Manager area. View-only, limited to the RM's own zone.
 * Every denial is rendered explicitly (never a silent redirect).
 */
export default async function RegionalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const scope = await resolveRmScope();

  if (scope.status === "not_signed_in") {
    redirect("/yi-future/login?redirectTo=/yi-future/regional");
  }
  if (scope.status === "not_rm") {
    return (
      <Notice
        kicker="403 · Access denied"
        title="This area is for Regional Managers"
        body="Your account does not hold a Yi Future Regional Manager role. If you believe it should, contact the Yi Future national team."
      />
    );
  }
  if (scope.status === "no_zone") {
    return (
      <Notice
        kicker="No zone assigned"
        title="Your RM role has no zone yet"
        body="You are listed as a Yi Future Regional Manager, but no zone is set on your role, so there is nothing to show. Ask the Yi Future national team to set your zone."
      />
    );
  }

  const zoneLabel = scope.zones.map((z) => RM_ZONE_LABELS[z]).join(", ");

  return (
    <AdminShell
      title={`Regional view · ${zoneLabel}`}
      roleLabel="Regional Manager"
      items={NAV}
    >
      <p className="mb-4 text-xs text-navy/60">
        View only. You see the {scope.chapters.length} chapters in your zone
        {scope.editionNames.length > 0
          ? ` for ${scope.editionNames.join(", ")}`
          : ""}
        .
      </p>
      {children}
    </AdminShell>
  );
}
