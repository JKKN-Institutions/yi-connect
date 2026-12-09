"use client";

import { useState, useTransition } from "react";
import { setActiveEdition } from "@/app/yi-future/actions/editions";

/**
 * "Set active" with an in-page confirm step. Making an edition current
 * moves every national page, the sign-up page and chapter dashboards to
 * it, so the admin must confirm by name first, and sees the result
 * (success or the error) instead of a silent no-op.
 */
export function SetActiveEditionButton({
  id,
  name,
  currentName,
}: {
  id: string;
  name: string;
  currentName: string | null;
}) {
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(
    null
  );
  const [pending, startTransition] = useTransition();

  if (!confirming) {
    return (
      <div className="space-y-1">
        <button
          type="button"
          onClick={() => {
            setResult(null);
            setConfirming(true);
          }}
          className="text-xs text-navy/60 hover:text-yi-gold font-semibold"
        >
          Set active
        </button>
        {result && (
          <p
            role="status"
            className={`text-xs ${result.ok ? "text-yi-green" : "text-red-600"}`}
          >
            {result.text}
          </p>
        )}
      </div>
    );
  }

  return (
    <div
      role="alertdialog"
      aria-label={`Make ${name} the current edition`}
      className="max-w-xs space-y-2 rounded-md border border-yi-gold/40 bg-yi-gold/5 p-3 text-xs text-navy"
    >
      <p className="font-semibold">Make {name} the current edition?</p>
      <p className="text-navy/70">
        {currentName ? (
          <>
            <span className="font-semibold">{currentName}</span> stops being
            current.{" "}
          </>
        ) : null}
        National pages, the sign-up page and chapter dashboards switch to{" "}
        {name}. Chapter chairs are carried over; other chapter team roles
        must be added again for {name}.
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const r = await setActiveEdition(id);
              setConfirming(false);
              setResult(
                r.ok
                  ? { ok: true, text: r.message ?? `${name} is now current.` }
                  : { ok: false, text: r.error }
              );
            })
          }
          className="rounded bg-navy px-3 py-1 font-semibold text-ivory hover:bg-navy-dark disabled:opacity-50"
        >
          {pending ? "Switching…" : `Yes, make ${name} current`}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => setConfirming(false)}
          className="rounded border border-navy/20 px-3 py-1 font-semibold text-navy hover:border-navy/40"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
