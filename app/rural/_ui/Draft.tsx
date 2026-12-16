"use client";
import { useEffect } from "react";

const PREFIX = "ri-draft:";
const DAY = 24 * 3600 * 1000;

/** Keep typed text (not photos) on this phone until saved, so no signal never loses work. Kept 24 hours. */
export function useDraft(key: string, form: React.RefObject<HTMLFormElement | null>) {
  useEffect(() => {
    const f = form.current; if (!f) return;
    try {
      const raw = localStorage.getItem(PREFIX + key);
      const d = raw ? (JSON.parse(raw) as { at: number; v: Record<string, string> }) : null;
      if (d && Date.now() - d.at < DAY) {
        for (const [k, val] of Object.entries(d.v)) {
          const el = f.elements.namedItem(k) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null;
          if (!el || (el as HTMLInputElement).type === "file" || (el as HTMLInputElement).type === "hidden" || el.value) continue;
          if ((el as HTMLInputElement).type === "checkbox" || (el as HTMLInputElement).type === "radio") continue;
          el.value = val; el.dispatchEvent(new Event("input", { bubbles: true }));
        }
      } else if (d) localStorage.removeItem(PREFIX + key);
    } catch { /* no storage: nothing to restore */ }
    const save = () => {
      const v: Record<string, string> = {};
      for (const el of Array.from(f.elements) as HTMLInputElement[]) {
        if (!el.name || ["file", "hidden", "checkbox", "radio", "submit"].includes(el.type)) continue;
        if (el.value) v[el.name] = el.value;
      }
      try { localStorage.setItem(PREFIX + key, JSON.stringify({ at: Date.now(), v })); } catch { /* full or blocked */ }
    };
    f.addEventListener("input", save); f.addEventListener("change", save);
    return () => { f.removeEventListener("input", save); f.removeEventListener("change", save); };
  }, [key, form]);
}

/** Rendered on the page a save lands on: the draft is done. */
export function ClearDraft({ keys }: { keys: string[] }) {
  useEffect(() => { for (const k of keys) try { localStorage.removeItem(PREFIX + k); } catch { /* ignore */ } }, [keys]);
  return null;
}
