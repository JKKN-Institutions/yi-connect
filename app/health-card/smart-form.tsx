"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChapterOption } from "@/lib/health-card-national/chapters";
import {
  PROFILE_QUESTIONS,
  SMART,
  cardTitle,
  choiceText,
  duplicateKey,
  isBlank,
  nationalQuestion,
  validateAnswers,
  visibleQuestions,
  type Answers,
} from "@/lib/health-card-national/smart-form";
import {
  classifyReply,
  dequeue,
  enqueue,
  readDraft,
  readQueue,
  storageKeys,
  writeDraft,
  type QueuedCard,
  type SendResult,
} from "@/lib/health-card-national/queue";
import {
  COUNT_METHODS,
  description,
  looksRecurring,
  normDescription,
  qualityChecks,
  specificLinks,
  type CardExtras,
  type CheckId,
  type RepeatHit,
  type Warning,
} from "@/lib/health-card-national/checks";

export type FormProfile = { name: string; role: string; email: string; chapterLabel: string | null };
type Dup = { name: string; filedAt: string };

type Props = {
  mode: "live" | "demo";
  chapters: ChapterOption[];
  profile: FormProfile;
  today: string;
  editId?: string | null;
  initialAnswers?: Answers | null;
  isChair?: boolean;
  /** Demo only: one made-up card already "filed", so the duplicate warning can be seen. */
  demoFiled?: { chapter: string; date: string; vertical: string; name: string } | null;
};

const PROFILE = new Set<number>(PROFILE_QUESTIONS);

function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
    (Number(c) ^ (Math.floor(Math.random() * 16) >> (Number(c) / 4))).toString(16)
  );
}

function startAnswers(profile: FormProfile, chapters: ChapterOption[], today: string): Answers {
  const a: Answers = { 5: today };
  if (profile.name) a[1] = profile.name;
  if (profile.role) a[2] = profile.role;
  a[4] = profile.email;
  if (profile.chapterLabel) {
    a[6] = profile.chapterLabel;
    const region = chapters.find((c) => c.label === profile.chapterLabel)?.region;
    if (region) a[7] = region;
  }
  return a;
}

const fmtWhen = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

function Linkified({ text }: { text: string }) {
  return (
    <>
      {text.split(/(https?:\/\/\S+)/g).map((part, i) =>
        /^https?:\/\//.test(part) ? (
          <a key={i} href={part} target="_blank" rel="noreferrer" className="hc-link">
            {part}
          </a>
        ) : (
          <span key={i}>{part}</span>
        )
      )}
    </>
  );
}

function Question({
  no,
  value,
  error,
  onChange,
  today,
  chapters,
  readOnly,
}: {
  no: number;
  value: string;
  error?: string;
  onChange: (v: string) => void;
  today: string;
  chapters: ChapterOption[];
  readOnly?: boolean;
}) {
  const meta = SMART[no];
  const q = nationalQuestion(no);
  const id = `hc-q-${no}`;
  const choices = no === 6 ? chapters.map((c) => c.label) : q.choices;
  const required = q.required && !meta.optional;
  return (
    <div className="hc-q" id={`q-${no}`} data-q={no}>
      <label className="hc-label" id={`${id}-l`} htmlFor={meta.kind === "choice" && !meta.longList ? undefined : id}>
        {meta.label}
        {!required && <span className="hc-muted" style={{ fontWeight: 500 }}> (optional)</span>}
      </label>
      {meta.hint && (
        <span className="hc-hint">
          <Linkified text={meta.hint} />
        </span>
      )}
      {meta.kind === "choice" && meta.longList ? (
        <select id={id} className="hc-field" value={value} aria-invalid={!!error} onChange={(e) => onChange(e.target.value)} disabled={readOnly}>
          <option value="">Choose…</option>
          {choices.map((c) => (
            <option key={c} value={c}>
              {choiceText(c)}
            </option>
          ))}
        </select>
      ) : meta.kind === "choice" ? (
        <div className="hc-choices" role="radiogroup" aria-labelledby={`${id}-l`}>
          {choices.map((c) => (
            <button key={c} type="button" role="radio" aria-checked={value === c} className="hc-choice" onClick={() => onChange(c)}>
              <span className="hc-dot" aria-hidden />
              <span>{choiceText(c)}</span>
            </button>
          ))}
        </div>
      ) : meta.kind === "long" ? (
        <textarea id={id} className="hc-field" value={value} aria-invalid={!!error} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input
          id={id}
          className="hc-field"
          value={value}
          aria-invalid={!!error}
          readOnly={readOnly}
          onChange={(e) => onChange(e.target.value)}
          type={meta.kind === "date" ? "date" : meta.kind === "email" ? "email" : meta.kind === "url" ? "url" : "text"}
          inputMode={meta.kind === "int" ? "numeric" : meta.kind === "decimal" ? "decimal" : undefined}
          max={no === 5 ? today : undefined}
          placeholder={meta.kind === "url" ? "https://" : undefined}
          autoComplete={no === 1 ? "name" : no === 4 ? "email" : "off"}
        />
      )}
      {error && <div className="hc-err">{error}</div>}
    </div>
  );
}

function WarningBox({
  w,
  extras,
  setExtras,
  setNote,
  recurring,
  acked,
  onAck,
  flash,
}: {
  w: Warning;
  extras: CardExtras;
  setExtras: (f: (x: CardExtras) => CardExtras) => void;
  setNote: (id: CheckId, text: string) => void;
  recurring: boolean;
  acked: boolean;
  onAck: () => void;
  flash: boolean;
}) {
  const digits = (v: string) => v.replace(/[^\d]/g, "").slice(0, 9);
  return (
    <div className="hc-dup" id={`hc-warn-${w.id}`} data-testid={`warn-${w.id}`} style={flash && !acked ? { boxShadow: "0 0 0 4px rgba(217,154,0,.35)" } : undefined}>
      <div>{w.text}</div>
      {w.id === "big_number" && (
        <div className="hc-q">
          <span className="hc-label">How was it counted?</span>
          <div className="hc-choices" role="radiogroup" aria-label="How was it counted?">
            {COUNT_METHODS.map((m) => (
              <button key={m.key} type="button" role="radio" aria-checked={extras.count_method === m.key} className="hc-choice" onClick={() => setExtras((x) => ({ ...x, count_method: m.key }))}>
                <span className="hc-dot" aria-hidden />
                <span>{m.label}</span>
              </button>
            ))}
          </div>
          {extras.count_method === "reach" && (
            <div className="hc-q">
              <label className="hc-label" htmlFor="hc-reach">Reach (views, listeners, readers, billboard)</label>
              <span className="hc-hint">Put the reach here. In the people box above, put only people who actually took part.</span>
              <input id="hc-reach" className="hc-field" inputMode="numeric" value={extras.reach_count ?? ""} onChange={(e) => setExtras((x) => ({ ...x, reach_count: digits(e.target.value) }))} />
            </div>
          )}
          {extras.count_method === "mou" && (
            <div className="hc-q">
              <label className="hc-label" htmlFor="hc-mou">Total strength of the partner institution (MoU)</label>
              <span className="hc-hint">Put the institution&apos;s strength here. In the people box above, put only people who actually took part.</span>
              <input id="hc-mou" className="hc-field" inputMode="numeric" value={extras.mou_strength ?? ""} onChange={(e) => setExtras((x) => ({ ...x, mou_strength: digits(e.target.value) }))} />
            </div>
          )}
        </div>
      )}
      {w.id === "repeat" && recurring && (
        <div className="hc-q">
          <span className="hc-label">New readers or the same readers?</span>
          <div className="hc-choices" role="radiogroup" aria-label="New readers or the same readers?">
            {(["new", "same"] as const).map((r) => (
              <button key={r} type="button" role="radio" aria-checked={extras.readers === r} className="hc-choice" onClick={() => setExtras((x) => ({ ...x, readers: r }))}>
                <span className="hc-dot" aria-hidden />
                <span>{r === "new" ? "New readers" : "The same readers as before"}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="hc-q">
        <label className="hc-label" htmlFor={`hc-note-${w.id}`}>Please explain (optional)</label>
        <textarea id={`hc-note-${w.id}`} className="hc-field" style={{ minHeight: "4.5rem" }} value={extras.notes?.[w.id] ?? ""} onChange={(e) => setNote(w.id, e.target.value)} />
      </div>
      <div style={{ marginTop: ".6rem" }}>
        {acked ? (
          <span style={{ color: "#229434", fontWeight: 700 }}>Noted. You can file.</span>
        ) : (
          <button type="button" className="hc-btn hc-ghost hc-wide" onClick={onAck}>
            {w.id === "repeat" ? "Yes, different activity" : "OK, file it as it is"}
          </button>
        )}
      </div>
    </div>
  );
}

export function SmartForm({ mode, chapters, profile, today, editId = null, initialAnswers = null, isChair = false, demoFiled = null }: Props) {
  const keys = storageKeys(mode);
  const [answers, setAnswers] = useState<Answers>(() => initialAnswers ?? startAnswers(profile, chapters, today));
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [formMessage, setFormMessage] = useState<string | null>(null);
  const [editingMe, setEditingMe] = useState(() => {
    const a = initialAnswers ?? startAnswers(profile, chapters, today);
    return PROFILE_QUESTIONS.some((n) => isBlank(a[String(n)]));
  });
  const [queue, setQueue] = useState<QueuedCard[]>([]);
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<null | { filed: boolean; reason?: string; message?: string }>(null);
  const [restored, setRestored] = useState(false);
  const [dups, setDups] = useState<Dup[]>([]);
  const [dupAck, setDupAck] = useState(false);
  const [dupFlash, setDupFlash] = useState(false);
  const [repeats, setRepeats] = useState<RepeatHit[]>([]);
  const [extras, setExtras] = useState<CardExtras>({});
  const [acked, setAcked] = useState<CheckId[]>([]);
  const [warnedOnce, setWarnedOnce] = useState(false);
  const flushing = useRef(false);

  const visible = useMemo(() => visibleQuestions(answers), [answers]);
  const reachedEnd = visible[visible.length - 1] === 32;
  const left = visible.filter((n) => {
    const q = nationalQuestion(n);
    return q.required && !SMART[n]?.optional && isBlank(answers[String(n)]);
  }).length;

  // ── the phone's own copy: queue + half-filled draft ──
  useEffect(() => {
    setQueue(readQueue(localStorage, keys.queue));
    setOnline(navigator.onLine);
    if (!editId) {
      const draft = readDraft(localStorage, keys.draft);
      if (draft && Object.keys(draft).some((k) => !PROFILE.has(Number(k)) && k !== "5" && !isBlank(draft[k]))) {
        setAnswers({ ...draft, 4: profile.email });
        setRestored(true);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  // ── sending ──
  const post = useCallback(
    async (card: QueuedCard, fromQueue: boolean): Promise<SendResult> => {
      if (typeof navigator !== "undefined" && navigator.onLine === false) return { kind: "queued", reason: "offline" };
      if (mode === "demo") {
        // DEMO: nothing leaves the phone. A short wait, then "filed" on this phone only.
        await new Promise((r) => setTimeout(r, 500));
        if (navigator.onLine === false) return { kind: "queued", reason: "offline" };
        const filed = JSON.parse(localStorage.getItem(keys.filed) ?? "[]") as Array<{ answers: Answers; at: string }>;
        filed.push({ answers: card.answers, at: new Date().toISOString() });
        localStorage.setItem(keys.filed, JSON.stringify(filed.slice(-20)));
        return { kind: "filed", id: `demo-${card.client_id}` };
      }
      try {
        const res = await fetch("/health-card/api/file", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...card, from_queue: fromQueue }),
        });
        let body = null;
        try {
          body = await res.json();
        } catch {
          body = null;
        }
        return classifyReply(res.status, body);
      } catch {
        return classifyReply("network", null);
      }
    },
    [mode, keys.filed]
  );

  const flush = useCallback(async () => {
    if (flushing.current) return;
    flushing.current = true;
    try {
      for (const card of readQueue(localStorage, keys.queue)) {
        const r = await post(card, true);
        if (r.kind === "filed") setQueue(dequeue(localStorage, keys.queue, card.client_id));
        else setQueue(enqueue(localStorage, keys.queue, { ...card, last_error: r.kind === "queued" ? r.reason : "server" }));
        if (r.kind === "queued" && r.reason === "offline") break;
      }
    } finally {
      flushing.current = false;
    }
  }, [post, keys.queue]);

  useEffect(() => {
    const on = () => {
      setOnline(true);
      void flush();
    };
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    if (navigator.onLine && readQueue(localStorage, keys.queue).length) void flush();
    const t = window.setInterval(() => {
      if (navigator.onLine && readQueue(localStorage, keys.queue).length) void flush();
    }, 30_000);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
      window.clearInterval(t);
    };
  }, [flush, keys.queue]);

  // ── look-ups for the warnings: same chapter + date + vertical, and repeats ──
  const dk = duplicateKey(answers);
  const dkStr = dk ? `${dk.chapter}|${dk.date}|${dk.vertical}` : "";
  const descNorm = normDescription(description(answers));
  const linkStr = specificLinks(answers).join(" ");
  const lookKey = `${dkStr}#${answers[6] ?? ""}|${answers[5] ?? ""}|${descNorm}|${linkStr}`;
  useEffect(() => {
    setDupAck(false);
  }, [dkStr]);
  useEffect(() => {
    let cancelled = false;
    const t = window.setTimeout(async () => {
      let found: Dup[] = [];
      let rep: RepeatHit[] = [];
      if (mode === "demo") {
        if (dk && demoFiled && demoFiled.chapter === dk.chapter && demoFiled.date === dk.date && demoFiled.vertical === dk.vertical) {
          found.push({ name: demoFiled.name, filedAt: new Date(Date.now() - 3 * 3600_000).toISOString() });
        }
        const filed = JSON.parse(localStorage.getItem(keys.filed) ?? "[]") as Array<{ answers: Answers; at: string }>;
        const myLinks = linkStr ? linkStr.split(" ") : [];
        for (const f of filed) {
          const fa = f.answers;
          if (dk && fa[6] === dk.chapter && fa[5] === dk.date && fa[10] === dk.vertical) found.push({ name: fa[1] ?? "you", filedAt: f.at });
          if (descNorm && fa[6] === answers[6] && fa[5] === answers[5] && normDescription(description(fa)) === descNorm) rep.push({ kind: "description", name: fa[1] ?? "you", date: fa[5] ?? "" });
          else if (myLinks.length && fa[5] !== answers[5] && specificLinks(fa).some((l) => myLinks.includes(l))) rep.push({ kind: "link", name: fa[1] ?? "you", date: fa[5] ?? "" });
        }
      } else if (navigator.onLine && (dk || descNorm || linkStr)) {
        try {
          const res = await fetch("/health-card/api/check", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ answers, exclude: editId }),
          });
          const body = await res.json();
          found = Array.isArray(body.matches) ? body.matches : [];
          rep = Array.isArray(body.repeats) ? body.repeats : [];
        } catch {
          found = [];
          rep = [];
        }
      }
      if (!cancelled) {
        setDups(found);
        setRepeats(rep);
      }
    }, 500);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lookKey, mode, editId]);

  // ── "please explain" checks (warnings only; never stop a card) ──
  const warnings = useMemo(() => qualityChecks(answers, extras, repeats), [answers, extras, repeats]);
  const unacked = warnings.filter((w) => !acked.includes(w.id));
  const setNote = (id: CheckId, text: string) => setExtras((x) => ({ ...x, notes: { ...(x.notes ?? {}), [id]: text } }));

  function setAnswer(no: number, v: string) {
    setAnswers((prev) => {
      const next: Answers = { ...prev, [no]: v };
      if (no === 6) {
        const region = chapters.find((c) => c.label === v)?.region;
        if (region) next[7] = region;
      }
      // the half-filled card is kept on the phone after every change the person makes
      if (!editId) writeDraft(localStorage, keys.draft, next);
      return next;
    });
    setErrors((e) => {
      if (!e[no]) return e;
      const n = { ...e };
      delete n[no];
      return n;
    });
  }

  function scrollTo(sel: string) {
    document.querySelector(sel)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  async function submit() {
    setFormMessage(null);
    const errs = validateAnswers(answers, today);
    if (Object.keys(errs).length) {
      setErrors(errs);
      if (PROFILE_QUESTIONS.some((n) => errs[n])) setEditingMe(true);
      const first = visible.find((n) => errs[n]);
      setFormMessage("Some answers need a look. They are marked in red.");
      window.setTimeout(() => scrollTo(first && PROFILE.has(first) ? "#hc-me" : `#q-${first}`), 50);
      return;
    }
    if (dups.length && !dupAck) {
      setDupFlash(true);
      scrollTo("#hc-dup");
      return;
    }
    // Warnings never block: the first tap shows them, the next tap files.
    if (unacked.length && !warnedOnce) {
      setWarnedOnce(true);
      setFormMessage("Please look at the note in yellow before filing. You can still file as it is.");
      scrollTo(`#hc-warn-${unacked[0].id}`);
      return;
    }
    setBusy(true);
    const card: QueuedCard = { client_id: newId(), answers, extras, client_saved_at: new Date().toISOString(), edit_id: editId };
    // Keep it on the phone FIRST, so nothing is lost if the signal or the browser drops mid-send.
    setQueue(enqueue(localStorage, keys.queue, { ...card, last_error: "offline" }));
    if (!editId) writeDraft(localStorage, keys.draft, null);
    const r = await post(card, false);
    setBusy(false);
    if (r.kind === "filed") {
      setQueue(dequeue(localStorage, keys.queue, card.client_id));
      setDone({ filed: true });
    } else if (r.kind === "queued") {
      setQueue(enqueue(localStorage, keys.queue, { ...card, last_error: r.reason }));
      setDone({ filed: false, reason: r.reason, message: r.message });
    } else {
      setQueue(dequeue(localStorage, keys.queue, card.client_id));
      if (!editId) writeDraft(localStorage, keys.draft, answers);
      const numbered: Record<number, string> = {};
      for (const [k, v] of Object.entries(r.errors)) numbered[Number(k)] = v;
      setErrors(numbered);
      setFormMessage(r.message);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function fileAnother() {
    if (!editId) writeDraft(localStorage, keys.draft, null);
    setAnswers(startAnswers(profile, chapters, today));
    setErrors({});
    setExtras({});
    setAcked([]);
    setWarnedOnce(false);
    setDone(null);
    setRestored(false);
    setFormMessage(null);
    window.scrollTo({ top: 0 });
  }

  const reasonText = (r?: string | null) =>
    r === "signin"
      ? "You are signed out. Sign in again on this page and it will send."
      : r === "server"
        ? "Our server did not take it just now. We will keep trying."
        : "No signal. It will send by itself when you are back online.";

  return (
    <>
      {mode === "demo" && <div className="hc-demo">DEMO · made-up data · nothing you type here is saved or sent</div>}
      <header className="hc-top">
        <h1>{editId ? "Correct a Health Card" : "Yi Chapter Health Card"}</h1>
        <p>{editId ? "Your change replaces the card. It still counts from when it was first filed." : "One card per activity. It counts the moment you file it."}</p>
      </header>
      <div className="hc-stripe" />
      <main className="hc-wrap">
        {queue.length > 0 && (
          <section className="hc-unsent" role="alert" data-testid="unsent">
            <strong>
              {queue.length === 1 ? "1 card is NOT SENT yet" : `${queue.length} cards are NOT SENT yet`}
            </strong>
            <div>It is saved on this phone. Don&apos;t clear this browser until it sends.</div>
            <ul>
              {queue.map((c) => (
                <li key={c.client_id}>
                  {choiceText(cardTitle(c.answers))} · {c.answers[5]} — {reasonText(c.last_error)}
                </li>
              ))}
            </ul>
            <button type="button" className="hc-btn hc-ghost" onClick={() => void flush()} disabled={!online}>
              {online ? "Send now" : "Waiting for signal…"}
            </button>
          </section>
        )}

        {done ? (
          done.filed ? (
            <section className="hc-ok" data-testid="filed">
              <h2 style={{ margin: 0, color: "#229434" }}>{editId ? "Correction saved." : "Filed. It counts now."}</h2>
              <p style={{ margin: ".4rem 0 1rem" }}>
                {mode === "demo" ? "In the demo nothing is saved. In the real form, this card is now in your chapter's count." : "Thank you. Your chapter's count has gone up by one."}
              </p>
              {editId ? (
                <a className="hc-btn hc-ghost hc-wide" href="/health-card/chapter">
                  Back to the chapter&apos;s cards
                </a>
              ) : (
                <button type="button" className="hc-btn hc-primary hc-wide" onClick={fileAnother}>
                  File another card
                </button>
              )}
            </section>
          ) : (
            <section className="hc-unsent" data-testid="not-sent">
              <h2 style={{ margin: 0, color: "#c0262d" }}>Not sent yet</h2>
              <p style={{ margin: ".4rem 0 1rem" }}>
                Your card is saved on this phone. {reasonText(done.reason)}
              </p>
              <button type="button" className="hc-btn hc-ghost hc-wide" onClick={fileAnother}>
                Start another card
              </button>
            </section>
          )
        ) : (
          <>
            {restored && (
              <p className="hc-muted" style={{ marginTop: ".8rem" }}>
                We kept your half-filled card from last time.{" "}
                <button type="button" className="hc-link" onClick={fileAnother}>
                  Start fresh
                </button>
              </p>
            )}

            <section className="hc-card hc-me" id="hc-me">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: ".5rem" }}>
                <strong style={{ color: "#000066" }}>{editId ? "Filed by" : "You"}</strong>
                {!editingMe && (
                  <button type="button" className="hc-link" onClick={() => setEditingMe(true)}>
                    Change
                  </button>
                )}
              </div>
              {editingMe ? (
                <>
                  {PROFILE_QUESTIONS.map((no) => (
                    <Question
                      key={no}
                      no={no}
                      value={answers[String(no)] ?? ""}
                      error={errors[no]}
                      onChange={(v) => setAnswer(no, v)}
                      today={today}
                      chapters={chapters}
                      readOnly={no === 4}
                    />
                  ))}
                  {PROFILE_QUESTIONS.every((n) => !isBlank(answers[String(n)])) && (
                    <button type="button" className="hc-btn hc-ghost hc-wide" style={{ marginTop: "1rem" }} onClick={() => setEditingMe(false)}>
                      Done
                    </button>
                  )}
                </>
              ) : (
                <dl>
                  <dt>Name</dt>
                  <dd>{answers[1]}</dd>
                  <dt>Role</dt>
                  <dd>{answers[2]}</dd>
                  <dt>Email</dt>
                  <dd>{answers[4]}</dd>
                  <dt>Chapter</dt>
                  <dd>{choiceText(answers[6] ?? "")}</dd>
                  <dt>Region</dt>
                  <dd>{choiceText(answers[7] ?? "")}</dd>
                </dl>
              )}
            </section>

            <section className="hc-card">
              {visible
                .filter((no) => !PROFILE.has(no))
                .map((no) => (
                  <div key={no}>
                    <Question
                      no={no}
                      value={answers[String(no)] ?? ""}
                      error={errors[no]}
                      onChange={(v) => setAnswer(no, v)}
                      today={today}
                      chapters={chapters}
                    />
                    {no === 10 && dups.length > 0 && (
                      <div className="hc-dup" id="hc-dup" data-testid="duplicate" style={dupFlash && !dupAck ? { boxShadow: "0 0 0 4px rgba(217,154,0,.35)" } : undefined}>
                        <strong>This looks already filed</strong> by {dups[0].name} ({fmtWhen(dups[0].filedAt)})
                        {dups.length > 1 ? ` and ${dups.length - 1} more` : ""}: same chapter, same date, same vertical.
                        <div style={{ marginTop: ".6rem" }}>
                          {dupAck ? (
                            <span style={{ color: "#229434", fontWeight: 700 }}>OK, you will still file this one.</span>
                          ) : (
                            <button type="button" className="hc-btn hc-ghost hc-wide" onClick={() => setDupAck(true)}>
                              It&apos;s a different activity. Still file
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                    {warnings
                      .filter((w) => (visible.includes(w.anchor) ? w.anchor : visible[visible.length - 1]) === no)
                      .map((w) => (
                        <WarningBox
                          key={w.id}
                          w={w}
                          extras={extras}
                          setExtras={setExtras}
                          setNote={setNote}
                          recurring={looksRecurring(answers)}
                          acked={acked.includes(w.id)}
                          onAck={() => setAcked((a) => [...a, w.id])}
                          flash={warnedOnce}
                        />
                      ))}
                  </div>
                ))}
            </section>

            {formMessage && (
              <p className="hc-err" role="alert" style={{ marginTop: "1rem" }}>
                {formMessage}
              </p>
            )}

            <p className="hc-muted" style={{ marginTop: "1rem" }}>
              {mode === "live" && !editId && (
                <>
                  Signed in as {profile.email}.{isChair && " "}
                  {isChair && (
                    <a className="hc-link" href="/health-card/chapter">
                      Your chapter&apos;s cards
                    </a>
                  )}
                </>
              )}
            </p>

            <div className="hc-bar">
              <div>
                <button type="button" className="hc-btn hc-primary hc-wide" onClick={() => void submit()} disabled={busy} data-testid="file">
                  {busy ? "Sending…" : editId ? "Save correction" : reachedEnd && left === 0 ? "File this card" : `File this card (${left || 1} to go)`}
                </button>
                {!online && <div className="hc-err" style={{ textAlign: "center" }}>No signal: the card will be kept on this phone and sent later.</div>}
              </div>
            </div>
          </>
        )}
      </main>
    </>
  );
}
