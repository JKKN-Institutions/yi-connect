"use client";

import { useState, useTransition } from "react";
import { revealDelegateAccessCode } from "@/app/yi-future/actions/delegates";
import { CopyCodeButton } from "./CopyCodeButton";

/**
 * Per-row "Show code" for the chapter delegates table. The code is NOT in the
 * page HTML: it is fetched one row at a time by a server action that checks the
 * admin's chapter scope. A refusal shows the action's own error text.
 */
export function RevealCodeButton({ delegateId }: { delegateId: string }) {
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function reveal() {
    setError(null);
    startTransition(async () => {
      try {
        const res = await revealDelegateAccessCode(delegateId);
        if (res.ok) setCode(res.code);
        else setError(res.error);
      } catch {
        setError("Couldn't reach the server — try again.");
      }
    });
  }

  if (code) {
    return (
      <span className="inline-flex items-center gap-2">
        <code className="text-xs font-mono font-bold tracking-wider bg-yi-gold/10 text-yi-gold px-2 py-0.5 rounded select-all">
          {code}
        </code>
        <CopyCodeButton
          code={code}
          className="text-xs text-navy/60 hover:text-navy underline"
        />
      </span>
    );
  }

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={reveal}
        disabled={pending}
        className="text-xs font-semibold text-navy hover:text-yi-gold disabled:opacity-50"
      >
        {pending ? "Loading…" : "Show code"}
      </button>
      {error && (
        <span role="alert" className="text-xs text-red-700">
          {error}
        </span>
      )}
    </span>
  );
}
