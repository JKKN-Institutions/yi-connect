"use client";

import { useContext } from "react";
import { useFormStatus } from "react-dom";
import { ResultFormPending } from "./ResultForm";

export function SubmitButton({
  children,
  pendingText,
  className = "",
  disabled = false,
}: {
  children: React.ReactNode;
  pendingText?: string;
  className?: string;
  disabled?: boolean;
}) {
  const { pending: formPending } = useFormStatus();
  // Inside a ResultForm the send runs from onSubmit, which useFormStatus
  // cannot see; the ResultForm says when it is busy instead.
  const resultFormPending = useContext(ResultFormPending);
  const pending = formPending || resultFormPending;

  return (
    <button
      type="submit"
      disabled={pending || disabled}
      className={`relative transition-all ${
        pending ? "opacity-70 cursor-wait" : ""
      } ${disabled ? "opacity-40 cursor-not-allowed" : ""} ${className}`}
    >
      {pending ? (
        <span className="flex items-center justify-center gap-2">
          <span className="h-3.5 w-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
          {pendingText ?? children}
        </span>
      ) : (
        children
      )}
    </button>
  );
}
