"use client";

// A form that shows the server's answer. Several "My team" forms used to call
// a server action and throw its { ok, error } away, so a refusal ("Only the
// captain can change the leader", "Team is full", "Pick a problem first")
// looked like a button that does nothing (Future 6.0 bug audit, rows 5 and 22).
//
// Sent from onSubmit, not the `action` prop, so React 19 does not reset the
// form after a refused send (a picked radio stays picked). SubmitButton reads
// ResultFormPending for its spinner, because useFormStatus only sees the
// `action` prop.

import { createContext, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

export type FormResult = { ok: true; message?: string } | { ok: false; error: string };

export const ResultFormPending = createContext(false);

export function ResultForm({
  action,
  children,
  className,
  feedbackClassName = "mt-2 text-xs font-semibold",
}: {
  action: (formData: FormData) => Promise<FormResult>;
  children: React.ReactNode;
  className?: string;
  feedbackClassName?: string;
}) {
  const router = useRouter();
  const [result, setResult] = useState<FormResult | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        const formData = new FormData(e.currentTarget);
        setResult(null);
        startTransition(async () => {
          let res: FormResult;
          try {
            res = await action(formData);
          } catch {
            res = {
              ok: false,
              error: "Could not reach the server. Check your connection and try again.",
            };
          }
          setResult(res);
          if (res.ok) router.refresh();
        });
      }}
    >
      <ResultFormPending.Provider value={pending}>{children}</ResultFormPending.Provider>
      {result && (
        <p
          role={result.ok ? "status" : "alert"}
          className={`${feedbackClassName} ${result.ok ? "text-yi-green" : "text-red-600"}`}
        >
          {result.ok ? result.message ?? "Done." : result.error}
        </p>
      )}
    </form>
  );
}
