import Link from "next/link";
import type { RuralViewer } from "@/lib/rural/access";
import { OfflineBar } from "./AppCard";

export function DemoBanner() {
  return (
    <div className="bg-[#FD7215] px-4 py-1.5 text-center text-xs font-bold text-white" data-demo-banner>
      DEMO · All people here are made up · Read only
    </div>
  );
}

export function Shell({ v, children, back }: { v: RuralViewer; children: React.ReactNode; back?: { href: string; label: string } }) {
  const b = v.base;
  const home = v.national ? `${b}/national` : `${b}/chapter`;
  return (
    <div className="mx-auto max-w-3xl pb-24">
      <header className="sticky top-0 z-10 bg-[#000066] text-white">
        {v.demo && <DemoBanner />}
        <OfflineBar />
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <Link href={home} className="flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-[#FD7215] text-sm font-black">Yi</span>
            <span className="leading-tight">
              <span className="block text-sm font-bold">Rural Initiatives</span>
              <span className="block text-[11px] text-white/70">Entrepreneur tracker</span>
            </span>
          </Link>
          <div className="text-right text-[11px] leading-tight text-white/80">
            <div className="font-semibold text-white">{v.name}</div>
            <div>{v.title}</div>
            {v.demo ? <Link href="/rural" className="underline">Sign in</Link> : <Link href="/hub" className="underline">Yi Connect</Link>}
          </div>
        </div>
        <div className="h-1 bg-gradient-to-r from-[#FD7215] via-white to-[#229434]" />
      </header>
      {back && (
        <div className="px-4 pt-3">
          <Link href={back.href} className="text-sm font-medium text-[#000066]/70">← {back.label}</Link>
        </div>
      )}
      <main className="px-4 pt-3">{children}</main>
      <nav className="fixed inset-x-0 bottom-0 z-10 border-t border-black/10 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-3xl justify-around py-2 text-xs font-medium text-[#000066]">
          {v.national ? (
            <>
              <Link href={`${b}/national`} className="px-3 py-1">🇮🇳 National</Link>
              <Link href={`${b}/chapter`} className="px-3 py-1">📋 Chapters</Link>
              <Link href={`${b}/stage`} className="px-3 py-1">🎤 Stage screen</Link>
              {!v.demo && <Link href="/rural/team" className="px-3 py-1">⚙️ RI team</Link>}
            </>
          ) : (
            <>
              <Link href={`${b}/chapter`} className="px-3 py-1">📋 My chapter</Link>
              <Link href={`${b}/new`} className="px-3 py-1">➕ Sign up</Link>
            </>
          )}
        </div>
      </nav>
    </div>
  );
}

export function Stat({ label, value, tone = "navy", sub }: { label: string; value: React.ReactNode; tone?: "navy" | "saffron" | "green" | "red"; sub?: string }) {
  const c = { navy: "text-[#000066]", saffron: "text-[#FD7215]", green: "text-[#229434]", red: "text-red-600" }[tone];
  return (
    <div className="card p-3">
      <div className={`text-2xl font-black ${c}`}>{value}</div>
      <div className="text-xs font-medium text-black/60">{label}</div>
      {sub && <div className="mt-0.5 text-[11px] text-black/45">{sub}</div>}
    </div>
  );
}

export function StageChip({ stage }: { stage: string }) {
  const map: Record<string, string> = {
    onboarded: "bg-black/5 text-black/70", learning: "bg-[#000066]/10 text-[#000066]",
    growing: "bg-[#FD7215]/15 text-[#FD7215]", scaling: "bg-[#229434]/15 text-[#229434]",
  };
  return <span className={`chip ${map[stage] ?? map.onboarded}`}>{stage.charAt(0).toUpperCase() + stage.slice(1)}</span>;
}

/** Explicit denial, never a silent redirect (Yi Connect rule). */
export function NoAccess({ title = "You don't have access to this", reason, signIn }: { title?: string; reason: string; signIn?: boolean }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 text-center" data-no-access>
      <div className="text-5xl">🔒</div>
      <h1 className="mt-3 text-xl font-black text-[#000066]">{title}</h1>
      <p className="mt-2 text-black/70">{reason}</p>
      <p className="mt-2 text-sm text-black/50">If you think you should, contact your chapter&apos;s RI Chair or the national RI team.</p>
      {signIn ? (
        <a href="/login?redirectTo=/rural" className="btn btn-primary mt-6">Sign in with Yi Connect</a>
      ) : (
        <a href="/rural" className="btn btn-primary mt-6">Go to my RI home page</a>
      )}
      <a href="/rural/demo" className="mt-3 text-sm text-[#000066] underline">See the demo with made-up people</a>
    </div>
  );
}
