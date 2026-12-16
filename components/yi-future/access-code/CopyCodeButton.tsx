"use client";

import { useState } from "react";

/**
 * Copies an access code to the clipboard. If the browser refuses (insecure
 * context, old phone browser) it says so, so the learner knows to write the
 * code down instead of assuming it was copied.
 */
export function CopyCodeButton({
  code,
  className,
}: {
  code: string;
  className?: string;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setState("copied");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState("idle"), 2500);
  }

  return (
    <button
      type="button"
      onClick={copy}
      className={
        className ??
        "inline-flex items-center justify-center min-h-[44px] px-4 py-2 rounded-md bg-[#F5A623] text-navy text-sm font-bold hover:bg-[#F5A623]/90"
      }
    >
      {state === "copied"
        ? "Copied ✓"
        : state === "failed"
          ? "Couldn't copy — write it down"
          : "Copy code"}
    </button>
  );
}
