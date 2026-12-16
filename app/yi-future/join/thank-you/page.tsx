import Link from "next/link";
import type { Metadata } from "next";
import { JoinHeader } from "@/components/yi-future/brand/JoinHeader";

export const metadata: Metadata = {
  title: "You're in — Future 6.0",
};

export default async function ThankYouPage({
  searchParams,
}: {
  searchParams: Promise<{ returning?: string }>;
}) {
  // Nothing secret is read from the URL: the access code and the chapter
  // contact were shown on the previous screen from the server's response. A
  // code in the URL leaks into browser history and logs, and a URL lookup
  // would let anyone read chapter chairs' phone numbers. Old links that still
  // carry ?code= / ?email= are ignored.
  const { returning } = await searchParams;
  const isReturning = returning === "1";

  return (
    <main className="min-h-screen bg-ivory flex flex-col">
      <header className="relative border-b border-navy/10 bg-white safe-top">
        <div className="max-w-6xl mx-auto px-4">
          <JoinHeader />
        </div>
      </header>

      <section className="flex-1 px-4 py-10 sm:py-16">
        <div className="max-w-2xl mx-auto space-y-6">
          {/* Hero card */}
          <div className="bg-white border border-navy/10 rounded-lg p-6 sm:p-10 text-center">
            <div className="text-5xl mb-3">{isReturning ? "🌟" : "🎉"}</div>
            {isReturning && (
              <div className="inline-block px-3 py-1 rounded-full bg-yi-gold/15 text-yi-gold text-xs font-bold uppercase tracking-wider mb-3">
                Welcome back — Future alumni
              </div>
            )}
            <h1 className="text-2xl sm:text-3xl font-extrabold text-navy">
              {isReturning ? "Great to see you again!" : "You're in!"}
            </h1>
            <p className="mt-2 text-sm text-navy/70">
              {isReturning
                ? "You participated in a previous edition. Your experience gives your team an edge this time."
                : <>Welcome to{" "}<strong className="text-navy">Yi YUVA Future 6.0</strong>. Your registration is confirmed.</>
              }
            </p>
          </div>

          {/* Access code reminder (the code itself was shown on the
              previous screen; it is never carried in this page's URL) */}
          <div className="bg-gradient-to-br from-navy to-navy-dark rounded-lg p-6 text-center">
            <p className="text-sm font-semibold text-yi-gold">
              Keep your 6-character access code safe — you need it to log in.
            </p>
            <p className="mt-1 text-xs text-ivory/70">
              It was shown on the previous screen. After you log in you can see
              it again on your home page. Lost it? Ask your chapter team below.
            </p>
          </div>

          {/* What happens next */}
          <div className="bg-white border border-navy/10 rounded-lg p-6 sm:p-8">
            <h2 className="text-xs font-semibold uppercase tracking-widest text-yi-gold mb-4">
              What happens next
            </h2>
            <ol className="space-y-4">
              <Step
                n={1}
                title="Log in with your access code"
                body="Use your 6-character access code to log in at any time. Your chapter admin will assign you to a team."
              />
              <Step
                n={2}
                title="Team formation"
                body="Your team captain will invite you — or you can invite others from your chapter. Teams are 1–5 members."
              />
              <Step
                n={3}
                title="Pick a problem statement"
                body="Once your team is confirmed, you'll choose a problem statement from one of the four tracks and begin the 90-day journey."
              />
            </ol>
          </div>

          {/* Chapter contact */}
          <div className="bg-white border border-navy/10 rounded-lg p-6 text-center">
            <p className="text-xs font-semibold uppercase tracking-widest text-navy/50 mb-2">
              Your chapter contact
            </p>
            <p className="text-xs text-navy/60">
              Your chapter contact was shown on the previous screen. Reach out
              to your Yi chapter chair for any questions.
            </p>
          </div>

          {/* CTA */}
          <div className="text-center">
            <Link
              href="/yi-future/access"
              className="inline-block px-8 py-4 min-h-[44px] rounded-xl bg-[#F5A623] text-navy font-extrabold hover:bg-[#F5A623]/90 transition-all text-base shadow-lg hover:shadow-xl"
            >
              Log in with your code →
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-navy/10 py-6 px-4 bg-white">
        <p className="text-center text-[11px] text-navy/40">
          Yi YUVA Future 6.0 · From Opinions to Impact
        </p>
      </footer>
    </main>
  );
}

function Step({
  n,
  title,
  body,
}: {
  n: number;
  title: string;
  body: string;
}) {
  return (
    <li className="flex items-start gap-3">
      <span className="inline-flex items-center justify-center h-7 w-7 rounded-full bg-navy/5 text-xs font-bold text-navy shrink-0">
        {n}
      </span>
      <div>
        <p className="text-sm font-semibold text-navy">{title}</p>
        <p className="mt-0.5 text-xs text-navy/60">{body}</p>
      </div>
    </li>
  );
}
