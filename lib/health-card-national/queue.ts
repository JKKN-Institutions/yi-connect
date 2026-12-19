/**
 * Cards kept on the phone: the half-filled draft, and filed cards that have not
 * reached the server yet (no signal, or signed out). Plain localStorage, so it
 * survives closing the browser. Pure over a Storage-like object, so it is testable.
 */
import type { Answers } from "./smart-form";
import type { CardExtras } from "./checks";

export type QueuedCard = {
  client_id: string;
  answers: Answers;
  client_saved_at: string;
  edit_id?: string | null;
  /** A Chair / Co-Chair correction: why it was corrected (required with edit_id). */
  edit_reason?: string;
  /** Answers to the "please explain" checks (not part of National's form). */
  extras?: CardExtras;
  /** Why the last try failed: "offline" (no signal), "signin" (logged out), "server" (try later). */
  last_error?: "offline" | "signin" | "server" | null;
};

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function storageKeys(mode: "live" | "demo") {
  return mode === "demo"
    ? { queue: "yi-hc-demo-queue-v1", draft: "yi-hc-demo-draft-v1", filed: "yi-hc-demo-filed-v1" }
    : { queue: "yi-hc-queue-v1", draft: "yi-hc-draft-v1", filed: "yi-hc-filed-v1" };
}

function read<T>(store: Store, key: string, fallback: T): T {
  try {
    const raw = store.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export const readQueue = (store: Store, key: string): QueuedCard[] => {
  const q = read<QueuedCard[]>(store, key, []);
  return Array.isArray(q) ? q.filter((c) => c && typeof c.client_id === "string" && c.answers) : [];
};

/** Add or replace (same client_id) a card in the queue. */
export function enqueue(store: Store, key: string, card: QueuedCard): QueuedCard[] {
  const next = [...readQueue(store, key).filter((c) => c.client_id !== card.client_id), card];
  store.setItem(key, JSON.stringify(next));
  return next;
}

export function dequeue(store: Store, key: string, clientId: string): QueuedCard[] {
  const next = readQueue(store, key).filter((c) => c.client_id !== clientId);
  if (next.length) store.setItem(key, JSON.stringify(next));
  else store.removeItem(key);
  return next;
}

export const readDraft = (store: Store, key: string): Answers | null => {
  const d = read<Answers | null>(store, key, null);
  return d && typeof d === "object" && !Array.isArray(d) ? d : null;
};

export function writeDraft(store: Store, key: string, answers: Answers | null) {
  if (answers) store.setItem(key, JSON.stringify(answers));
  else store.removeItem(key);
}

/** Outcome of one send, as the form shows it. */
export type SendResult =
  | { kind: "filed"; id: string }
  | { kind: "queued"; reason: "offline" | "signin" | "server"; message?: string }
  | { kind: "invalid"; errors: Record<string, string>; message: string };

/** Map an HTTP reply (or a thrown network error) to what the form does next. */
export function classifyReply(status: number | "network", body: { ok?: boolean; id?: string; error?: string; errors?: Record<string, string> } | null): SendResult {
  if (status === "network") return { kind: "queued", reason: "offline" };
  if (status === 401) return { kind: "queued", reason: "signin", message: body?.error };
  if (status === 422 || status === 400 || status === 403) {
    return { kind: "invalid", errors: body?.errors ?? {}, message: body?.error ?? "Please check the card." };
  }
  if (status >= 200 && status < 300 && body?.ok && body.id) return { kind: "filed", id: body.id };
  return { kind: "queued", reason: "server", message: body?.error };
}
