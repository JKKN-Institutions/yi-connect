"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarCheck, Check, ChevronLeft, ChevronRight, Copy, MessageCircleQuestion, RotateCcw, Search, WifiOff } from "lucide-react";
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
  PEOPLE_COUNT_QUESTIONS,
  description,
  looksRecurring,
  normDescription,
  qualityChecks,
  specificLinks,
  type CardExtras,
  type CheckId,
  type RepeatHit,
  placesNamed,
  repeatHits,
  type Warning,
} from "@/lib/health-card-national/checks";

export type FormProfile = { name: string; role: string; email: string; chapterLabel: string | null };
import {
  EMPTY_PREFILL,
  buildPrefill,
  checkInTarget,
  chipsFor,
  designationFor,
  eventToAnswers,
  likeLastTime,
  phoneLastKey,
  readLast,
  withRemembered,
  writeLast,
  type Prefill,
  type YiEvent,
} from "@/lib/health-card-national/prefill";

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
  /** Demo only: made-up earlier cards and Yi Connect events, so the faster-filing offers can be seen. */
  demoCards?: Array<{ answers: Answers; date: string }>;
  demoEvents?: YiEvent[];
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

/** National writes "( Action CMP)" at the end of many activity names: show it as a small tag. */
function splitCmp(text: string): { title: string; tag: string | null; tone: "aw" | "ac" | "ad" | null } {
  const m = text.match(/^(.*\S)\s*\(\s*((Awareness|Action|Advocacy)[^()]*CMP)\s*\)$/);
  if (!m) return { title: text, tag: null, tone: null };
  return { title: m[1], tag: m[2].replace(/\s+/g, " "), tone: m[3] === "Awareness" ? "aw" : m[3] === "Action" ? "ac" : "ad" };
}

function Choices({ choices, value, onPick, labelledBy, label, lastTime }: { choices: readonly string[]; value: string; onPick: (c: string) => void; labelledBy?: string; label?: string; lastTime?: string }) {
  const texts = choices.map(choiceText);
  const tiles = texts.every((t) => t.length <= 28);
  return (
    <div className={tiles ? "hc-choices hc-tiles" : "hc-choices"} role="radiogroup" aria-labelledby={labelledBy} aria-label={label}>
      {choices.map((c, i) => {
        const { title, tag, tone } = splitCmp(texts[i]);
        return (
          <button key={c} type="button" role="radio" aria-checked={value === c} aria-label={texts[i]} className="hc-choice" onClick={() => onPick(c)}>
            <span className="hc-choice-text" aria-hidden>
              <span>{title}</span>
              {tag && <span className={`hc-tag hc-tag-${tone}`}>{tag}</span>}
              {lastTime === c && <span className="hc-tag hc-tag-last">Last time</span>}
            </span>
            <span className="hc-tick" aria-hidden>
              <Check size={16} strokeWidth={3.5} />
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** The long chapter list: type a few letters, tap the chapter. */
function ChapterPicker({ id, value, chapters, invalid, onChange }: { id: string; value: string; chapters: ChapterOption[]; invalid: boolean; onChange: (v: string) => void }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(!value);
  if (!open && value) {
    return (
      <div className="hc-picked">
        <span>{choiceText(value)}</span>
        <button type="button" className="hc-link" onClick={() => setOpen(true)}>
          Change
        </button>
      </div>
    );
  }
  const needle = query.trim().toLowerCase();
  const list = chapters.filter((c) => choiceText(c.label).toLowerCase().includes(needle));
  return (
    <div className="hc-picker">
      <div className="hc-search">
        <Search size={20} aria-hidden />
        <input
          id={id}
          className="hc-field"
          type="search"
          value={query}
          aria-invalid={invalid}
          placeholder="Type your chapter's name"
          autoComplete="off"
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className="hc-options" role="listbox" aria-label="Chapters">
        {list.map((c) => (
          <button
            key={c.label}
            type="button"
            role="option"
            aria-selected={value === c.label}
            className="hc-option"
            onClick={() => {
              onChange(c.label);
              setQuery("");
              setOpen(false);
            }}
          >
            <span>{choiceText(c.label)}</span>
            {value === c.label && <Check size={18} strokeWidth={3} aria-hidden />}
          </button>
        ))}
        {list.length === 0 && <div className="hc-muted hc-option-none">No chapter with that name. Try fewer letters.</div>}
      </div>
    </div>
  );
}

const dayBefore = (ymd: string) => new Date(Date.parse(`${ymd}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

function Question({
  no,
  value,
  error,
  onChange,
  today,
  chapters,
  readOnly,
  chips,
  lastTime,
}: {
  no: number;
  value: string;
  error?: string;
  onChange: (v: string) => void;
  today: string;
  chapters: ChapterOption[];
  readOnly?: boolean;
  /** Tap-to-fill suggestions from what the chapter has filed before, or from Yi Connect. */
  chips?: Array<{ text: string; value: string; note?: string }>;
  /** The vertical this phone filed last, marked on its tile. */
  lastTime?: string;
}) {
  const meta = SMART[no];
  const q = nationalQuestion(no);
  const id = `hc-q-${no}`;
  const required = q.required && !meta.optional;
  const buttons = meta.kind === "choice" && no !== 6;
  const hint = meta.hint && !/^(optional\.?|leave blank if (there was )?none\.?)$/i.test(meta.hint.trim()) ? meta.hint : null;
  return (
    <div className="hc-q" id={`q-${no}`} data-q={no}>
      <label className="hc-label" id={`${id}-l`} htmlFor={buttons ? undefined : id}>
        {meta.label}
        {!required && <span className="hc-optional"> optional</span>}
      </label>
      {hint && (
        <span className="hc-hint">
          <Linkified text={hint} />
        </span>
      )}
      {no === 6 ? (
        <ChapterPicker id={id} value={value} chapters={chapters} invalid={!!error} onChange={onChange} />
      ) : meta.kind === "choice" ? (
        <Choices choices={q.choices} value={value} onPick={onChange} labelledBy={`${id}-l`} lastTime={lastTime} />
      ) : meta.kind === "long" ? (
        <>
          <textarea id={id} className="hc-field" value={value} aria-invalid={!!error} onChange={(e) => onChange(e.target.value)} />
          <span className="hc-count" aria-hidden>
            {value.trim() ? `${value.trim().split(/\s+/).length} words` : "A few plain sentences are enough."}
          </span>
        </>
      ) : (
        <>
          {no === 5 && (
            <div className="hc-quick">
              {[
                { label: "Today", ymd: today },
                { label: "Yesterday", ymd: dayBefore(today) },
              ].map((d) => (
                <button key={d.label} type="button" className="hc-quick-btn" aria-pressed={value === d.ymd} onClick={() => onChange(d.ymd)}>
                  {d.label}
                </button>
              ))}
            </div>
          )}
          <input
            id={id}
            className={meta.kind === "int" || meta.kind === "decimal" ? "hc-field hc-num" : "hc-field"}
            value={value}
            aria-invalid={!!error}
            readOnly={readOnly}
            onChange={(e) => onChange(e.target.value)}
            type={meta.kind === "date" ? "date" : meta.kind === "email" ? "email" : meta.kind === "url" ? "url" : "text"}
            inputMode={meta.kind === "int" ? "numeric" : meta.kind === "decimal" ? "decimal" : undefined}
            max={no === 5 ? today : undefined}
            placeholder={meta.kind === "url" ? "https://" : meta.kind === "int" || meta.kind === "decimal" ? "0" : undefined}
            autoComplete={no === 1 ? "name" : no === 4 ? "email" : "off"}
          />
        </>
      )}
      {chips && chips.some((c) => c.value !== value) && (
        <div className="hc-chips">
          <span className="hc-chips-label">{chips[0].note ?? "Used before"}</span>
          {chips
            .filter((c) => c.value !== value)
            .map((c) => (
              <button key={c.value} type="button" className="hc-chip-btn" onClick={() => onChange(c.value)}>
                {c.text}
              </button>
            ))}
        </div>
      )}
      {error && <div className="hc-err">{error}</div>}
    </div>
  );
}

const CHECK_TITLE: Record<CheckId, string> = {
  big_number: "Help us count it right",
  repeat: "Is this one already in?",
  wrong_box: "A quick look at the numbers",
};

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
    <div className={flash && !acked ? "hc-note hc-flash" : "hc-note"} id={`hc-warn-${w.id}`} data-testid={`warn-${w.id}`}>
      <div className="hc-note-head">
        <span className="hc-note-icon" aria-hidden>
          <MessageCircleQuestion size={20} />
        </span>
        <strong>{w.text.startsWith("This is word-for-word") ? "Same words as an earlier card" : CHECK_TITLE[w.id]}</strong>
      </div>
      {(() => {
        const t = noteParts(w.text);
        return (
          <div className="hc-note-text">
            <p>{t.lead}</p>
            {t.items.length > 0 && (
              <ul>
                {t.items.map((it) => (
                  <li key={it}>{it}</li>
                ))}
              </ul>
            )}
            {t.tail && <p>{t.tail}</p>}
          </div>
        );
      })()}
      {w.id === "big_number" && (
        <div className="hc-sub">
          <span className="hc-sublabel">How was it counted?</span>
          <div className="hc-choices" role="radiogroup" aria-label="How was it counted?">
            {COUNT_METHODS.map((m) => {
              const [head, ...rest] = m.label.split(": ");
              return (
                <button key={m.key} type="button" role="radio" aria-checked={extras.count_method === m.key} aria-label={m.label} className="hc-choice" onClick={() => setExtras((x) => ({ ...x, count_method: m.key }))}>
                  <span className="hc-choice-text" aria-hidden>
                    <span>{head}</span>
                    {rest.length > 0 && <span className="hc-choice-more">{rest.join(": ")}</span>}
                  </span>
                  <span className="hc-tick" aria-hidden>
                    <Check size={16} strokeWidth={3.5} />
                  </span>
                </button>
              );
            })}
          </div>
          {extras.count_method === "reach" && (
            <div className="hc-sub">
              <label className="hc-sublabel" htmlFor="hc-reach">Reach (views, listeners, readers, billboard)</label>
              <span className="hc-hint">Put the reach here. In the people box above, put only people who actually took part.</span>
              <input id="hc-reach" className="hc-field hc-num" inputMode="numeric" value={extras.reach_count ?? ""} onChange={(e) => setExtras((x) => ({ ...x, reach_count: digits(e.target.value) }))} />
            </div>
          )}
          {extras.count_method === "mou" && (
            <div className="hc-sub">
              <label className="hc-sublabel" htmlFor="hc-mou">Total strength of the partner institution (MoU)</label>
              <span className="hc-hint">Put the institution&apos;s strength here. In the people box above, put only people who actually took part.</span>
              <input id="hc-mou" className="hc-field hc-num" inputMode="numeric" value={extras.mou_strength ?? ""} onChange={(e) => setExtras((x) => ({ ...x, mou_strength: digits(e.target.value) }))} />
            </div>
          )}
        </div>
      )}
      {w.id === "repeat" && recurring && (
        <div className="hc-sub">
          <span className="hc-sublabel">New readers or the same readers?</span>
          <div className="hc-choices hc-tiles" role="radiogroup" aria-label="New readers or the same readers?">
            {(["new", "same"] as const).map((r) => {
              const text = r === "new" ? "New readers" : "The same readers as before";
              return (
                <button key={r} type="button" role="radio" aria-checked={extras.readers === r} aria-label={text} className="hc-choice" onClick={() => setExtras((x) => ({ ...x, readers: r }))}>
                  <span className="hc-choice-text" aria-hidden>
                    <span>{text}</span>
                  </span>
                  <span className="hc-tick" aria-hidden>
                    <Check size={16} strokeWidth={3.5} />
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      <div className="hc-sub">
        <label className="hc-sublabel" htmlFor={`hc-note-${w.id}`}>
          Add a line for the national team <span className="hc-optional">optional</span>
        </label>
        <textarea id={`hc-note-${w.id}`} className="hc-field hc-short" value={extras.notes?.[w.id] ?? ""} onChange={(e) => setNote(w.id, e.target.value)} />
      </div>
      <div className="hc-note-foot">
        {acked ? (
          <span className="hc-noted">
            <Check size={18} strokeWidth={3} aria-hidden /> Noted. You can file.
          </span>
        ) : (
          <button type="button" className="hc-btn hc-ghost hc-wide" onClick={onAck}>
            {w.id === "repeat" && !w.text.startsWith("This is word-for-word") ? "Yes, different activity" : "OK, file it as it is"}
          </button>
        )}
      </div>
    </div>
  );
}

type Panel = { key: string; qs: number[] };

/** Screens of the form: a choice or a long answer gets its own screen; short boxes share one (up to 3). */
function buildPanels(body: number[]): Panel[] {
  const out: Panel[] = [];
  let run: number[] = [];
  const flush = () => {
    if (run.length) out.push({ key: `p${run[0]}`, qs: run });
    run = [];
  };
  for (const no of body) {
    const kind = SMART[no].kind;
    if (kind === "choice" || kind === "long") {
      flush();
      out.push({ key: `p${no}`, qs: [no] });
      continue;
    }
    const isUrl = kind === "url";
    if (run.length && (SMART[run[0]].kind === "url") !== isUrl) flush();
    run.push(no);
    if (run.length === 3) flush();
  }
  flush();
  return out;
}

const PEOPLE = new Set<number>(PEOPLE_COUNT_QUESTIONS);
const REVIEW_GROUPS: Array<{ title: string; has: (no: number) => boolean }> = [
  { title: "The activity", has: (no) => !PEOPLE.has(no) && ![19, 21, 22, 46, 25, 78, 31, 32].includes(no) },
  { title: "The numbers", has: (no) => PEOPLE.has(no) || [19, 21, 22, 46].includes(no) },
  { title: "What happened", has: (no) => no === 25 || no === 78 },
  { title: "Links", has: (no) => no === 31 || no === 32 },
];

const fmtDay = (ymd: string) => {
  const t = Date.parse(`${ymd}T00:00:00Z`);
  return Number.isNaN(t) ? ymd : new Date(t).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
};

const fmtShort = (ymd: string) => {
  const t = Date.parse(`${ymd}T00:00:00Z`);
  return Number.isNaN(t) ? ymd : new Date(t).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
};

/** The check's own words, laid out as clean sentences: the asks become a short list. Wording unchanged. */
function noteParts(text: string): { lead: string; items: string[]; tail: string } {
  const asLine = (x: string) => {
    const t = x.trim();
    const up = t.charAt(0).toUpperCase() + t.slice(1);
    return /[.?!]$/.test(up) ? up : `${up}.`;
  };
  const explain = /^([\s\S]*?)Please explain: ([\s\S]+)$/.exec(text);
  if (explain) return { lead: `${explain[1]}Please explain:`, items: explain[2].split("; ").map(asLine), tail: "" };
  const check = /^Please check: ([\s\S]+?)\.? Please explain\.$/.exec(text);
  if (check) {
    // one ask can hold its own "; " ("...most chapters have; is this the right box?"): keep it whole
    const items: string[] = [];
    for (const part of check[1].split("; ")) {
      if (items.length && /^(is this the right box|name the (schools|colleges))/.test(part)) items[items.length - 1] += `. ${part.charAt(0).toUpperCase()}${part.slice(1)}`;
      else items.push(part);
    }
    return { lead: "Please check:", items: items.map(asLine), tail: "Please explain." };
  }
  return { lead: text, items: [], tail: "" };
}

function shownValue(no: number, v: string | undefined): string {
  if (isBlank(v)) return "";
  const kind = SMART[no].kind;
  if (kind === "date") return fmtDay(v!);
  if (kind === "choice") return choiceText(v!);
  if (kind === "int" && /^\d+$/.test(v!.trim())) return Number(v!.trim()).toLocaleString("en-IN");
  return v!.trim();
}

export function SmartForm({ mode, chapters, profile, today, editId = null, initialAnswers = null, isChair = false, demoFiled = null, demoCards, demoEvents }: Props) {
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
  // screens (look only): which one is in view, the "Saved" mark, and where to scroll next
  const [active, setActive] = useState(0);
  const [saved, setSaved] = useState(false);
  const advance = useRef<number | null>(null);
  const jump = useRef<"blank" | "review" | "open" | null>(editId ? "review" : null);
  // faster filing: offers from earlier cards and Yi Connect (the filer taps to accept; see prefill.ts)
  const [prefill, setPrefill] = useState<Prefill>(EMPTY_PREFILL);
  // a Chair / Co-Chair correction must say why (Director, 19 Dec 2026)
  const [editReason, setEditReason] = useState("");
  const [phoneVertical, setPhoneVertical] = useState<string | undefined>(undefined);
  const [copied, setCopied] = useState<null | { what: string; undo: Answers; at: string }>(null);
  const [eventPick, setEventPick] = useState<YiEvent | null>(null);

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
        setSaved(true);
        jump.current = "blank";
      } else {
        // this phone remembers the filer's own details, so they are asked once
        const last = readLast(localStorage, phoneLastKey(mode));
        setPhoneVertical(last.vertical);
        const mine = withRemembered(startAnswers(profile, chapters, today), last);
        setAnswers(mine);
        if (PROFILE_QUESTIONS.every((n) => !isBlank(mine[String(n)]))) setEditingMe(false);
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
  const placeStr = placesNamed(answers).join("|").toLowerCase();
  const lookKey = `${dkStr}#${answers[6] ?? ""}|${answers[5] ?? ""}|${descNorm}|${linkStr}|${placeStr}`;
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
        for (const f of filed) {
          const fa = f.answers;
          if (dk && fa[6] === dk.chapter && fa[5] === dk.date && fa[10] === dk.vertical) found.push({ name: fa[1] ?? "you", filedAt: f.at });
        }
        rep = repeatHits(answers, [
          ...filed.map((f) => ({ answers: f.answers, name: f.answers[1] ?? "you", date: f.answers[5] ?? "" })),
          ...(demoCards ?? []).map((c) => ({ answers: c.answers, name: c.answers[1] ?? "a chapter member", date: c.date })),
        ]);
      } else if (navigator.onLine && (dk || descNorm || linkStr || placeStr)) {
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
    if (!editId) setSaved(true);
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
    if (editId && !editReason.trim()) {
      setFormMessage("Please say why you are correcting this card.");
      scrollTo("#hc-edit-reason");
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
    const card: QueuedCard = { client_id: newId(), answers, extras, client_saved_at: new Date().toISOString(), edit_id: editId, ...(editId ? { edit_reason: editReason.trim() } : {}) };
    // Keep it on the phone FIRST, so nothing is lost if the signal or the browser drops mid-send.
    setQueue(enqueue(localStorage, keys.queue, { ...card, last_error: "offline" }));
    if (!editId) writeDraft(localStorage, keys.draft, null);
    if (!editId) writeLast(localStorage, phoneLastKey(mode), answers);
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
    setAnswers(withRemembered(startAnswers(profile, chapters, today), readLast(localStorage, phoneLastKey(mode))));
    setErrors({});
    setExtras({});
    setAcked([]);
    setWarnedOnce(false);
    setDone(null);
    setRestored(false);
    setSaved(false);
    setCopied(null);
    setEventPick(null);
    setPhoneVertical(readLast(localStorage, phoneLastKey(mode)).vertical);
    setFormMessage(null);
    window.scrollTo({ top: 0 });
  }

  const reasonText = (r?: string | null) =>
    r === "signin"
      ? "You are signed out. Sign in again on this page and it will send."
      : r === "server"
        ? "Our server did not take it just now. We will keep trying."
        : "No signal. It will send by itself when you are back online.";

  // ── screens: one question (or a small group) in focus at a time. Every question on the
  //    path stays in the page, so nothing typed is ever hidden or lost by moving about. ──
  const panels = useMemo(() => buildPanels(visible.filter((no) => !PROFILE.has(no))), [visible]);
  const meFirst = editingMe ? 1 : 0;
  const reviewAt = reachedEnd ? meFirst + panels.length : -1;
  const total = meFirst + panels.length + (reachedEnd ? 1 : 0);
  const current = Math.min(active, total - 1);
  const onReview = current === reviewAt;
  const needsAnswer = (no: number) => nationalQuestion(no).required && !SMART[no]?.optional && isBlank(answers[String(no)]);

  const lastGo = useRef({ i: 0, at: 0 });
  const goPanel = useCallback((i: number, smooth = true) => {
    lastGo.current = { i, at: Date.now() };
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.querySelector(`[data-panel="${i}"]`)?.scrollIntoView({ behavior: smooth && !calm ? "smooth" : "auto", block: "start" });
  }, []);
  const goQuestion = (no: number) => {
    const i = panels.findIndex((p) => p.qs.includes(no));
    if (i >= 0) goPanel(meFirst + i);
  };

  // which screen is in view
  useEffect(() => {
    let raf = 0;
    const calc = () => {
      raf = 0;
      const line = window.innerHeight * 0.45;
      let idx = 0;
      document.querySelectorAll<HTMLElement>("[data-panel]").forEach((el) => {
        if (el.getBoundingClientRect().top <= line) idx = Number(el.dataset.panel);
      });
      setActive(idx);
    };
    const on = () => {
      if (!raf) raf = requestAnimationFrame(calc);
    };
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    calc();
    return () => {
      window.removeEventListener("scroll", on);
      window.removeEventListener("resize", on);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [total, done]);

  // after a tap on a choice, bring the next screen up; after reopening, go to where the person left off
  useEffect(() => {
    if (advance.current !== null) {
      const i = panels.findIndex((p) => p.qs.includes(advance.current!));
      advance.current = null;
      if (i >= 0 && meFirst + i + 1 < total) goPanel(meFirst + i + 1);
    } else if (jump.current === "review" && reviewAt >= 0) {
      jump.current = null;
      goPanel(reviewAt, false);
    } else if (jump.current === "open") {
      jump.current = null;
      const i = panels.findIndex((p, at) => at > 0 && p.qs.some((n) => isBlank(answers[String(n)])));
      goPanel(i >= 0 ? meFirst + i : total - 1);
    } else if (jump.current === "blank" && restored) {
      jump.current = null;
      const i = panels.findIndex((p) => p.qs.some(needsAnswer));
      const to = i >= 0 ? meFirst + i : total - 1;
      if (to > 0) goPanel(to, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers, restored]);

  // ── faster filing: look up what can be offered for this chapter and date (read-only) ──
  const offerChapter = answers[6] ?? "";
  const offerDate = answers[5] ?? "";
  useEffect(() => {
    if (editId || !offerChapter) return;
    let cancelled = false;
    const t = window.setTimeout(async () => {
      if (mode === "demo") {
        const mine = (JSON.parse(localStorage.getItem(keys.filed) ?? "[]") as Array<{ answers: Answers; at: string }>)
          .filter((f) => f.answers[6] === offerChapter)
          .map((f) => ({ answers: f.answers, date: f.answers[5] ?? "" }));
        if (!cancelled) setPrefill(buildPrefill([...mine, ...(offerChapter === "Erode" ? demoCards ?? [] : [])], offerChapter === "Erode" ? demoEvents ?? [] : []));
        return;
      }
      if (!navigator.onLine || !/^\d{4}-\d{2}-\d{2}$/.test(offerDate)) return;
      try {
        const res = await fetch("/health-card/api/prefill", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ chapter: offerChapter, date: offerDate }),
        });
        const body = await res.json();
        if (!cancelled && body?.ok) setPrefill({ last: body.last ?? {}, memory: body.memory ?? EMPTY_PREFILL.memory, events: Array.isArray(body.events) ? body.events : [] });
      } catch {
        /* no offers: the form works the same without them */
      }
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, editId, offerChapter, offerDate, done]);

  function replaceAnswers(next: Answers) {
    setAnswers(next);
    if (!editId) {
      writeDraft(localStorage, keys.draft, next);
      setSaved(true);
    }
    setErrors({});
  }
  /** The screen a copy lands on: the first one after the date screen that still has a blank. */
  const landingKey = (next: Answers) => {
    const ps = buildPanels(visibleQuestions(next).filter((no) => !PROFILE.has(no)));
    return (ps.find((p, at) => at > 0 && p.qs.some((n) => isBlank(next[String(n)]))) ?? ps[ps.length - 1]).key;
  };
  function fileLikeLast(vertical: string) {
    const prev = prefill.last[vertical];
    if (!prev) return;
    const next = likeLastTime(prev.answers, { ...answers, 10: vertical });
    setCopied({ what: `the ${choiceText(vertical)} card of ${fmtShort(prev.date)}`, undo: copied?.undo ?? answers, at: landingKey(next) });
    jump.current = "open";
    replaceAnswers(next);
  }
  function pickEvent(ev: YiEvent) {
    const next = eventToAnswers(ev, answers, nationalQuestion(10).choices, today);
    setCopied({ what: `"${ev.title}" in Yi Connect`, undo: answers, at: landingKey(next) });
    setEventPick(ev);
    jump.current = "open";
    replaceAnswers(next);
  }
  function undoCopy() {
    if (!copied) return;
    replaceAnswers(copied.undo);
    setCopied(null);
    setEventPick(null);
    goPanel(meFirst);
  }
  const chipsOf = (no: number): Array<{ text: string; value: string; note?: string }> | undefined => {
    if (eventPick?.checkedIn && checkInTarget(answers) === no) {
      const n = String(eventPick.checkedIn);
      return [{ text: `${n} members`, value: n, note: "From check-in in Yi Connect" }];
    }
    const names = chipsFor(no, prefill.memory).slice(0, 4);
    return names.length ? names.map((t) => ({ text: t, value: t })) : undefined;
  };
  // a note that arrives late (already filed) must not push the screen in view down the page
  const dupCount = dups.length;
  useEffect(() => {
    // (if a move to another screen is still under way, finish at that screen)
    const to = Date.now() - lastGo.current.at < 1500 ? lastGo.current.i : current;
    if (dupCount && to > meFirst + panels.findIndex((p) => p.qs.includes(10))) window.setTimeout(() => goPanel(to, false), 60);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dupCount]);

  const likeOffers = Object.keys(prefill.last)
    .sort((a, b) => (a === phoneVertical ? -1 : b === phoneVertical ? 1 : prefill.last[a].date < prefill.last[b].date ? 1 : -1))
    .slice(0, 2);
  const canStartFast = !editId && isBlank(answers[10]) && !copied && (likeOffers.length > 0 || prefill.events.length > 0);
  const afterVertical = panels.findIndex((p) => p.qs.includes(10)) + 1;
  const kindBlank = afterVertical > 0 && panels[afterVertical]?.qs.every((n) => isBlank(answers[String(n)]));

  function pickBody(no: number, v: string) {
    const alone = panels.find((p) => p.qs.includes(no))?.qs.length === 1;
    if (alone && SMART[no].kind === "choice") advance.current = no;
    setAnswer(no, v);
    // a chief guest picked from the chapter's earlier cards brings their designation along
    if (no === 47 && isBlank(answers[48])) {
      const d = designationFor(v, prefill.memory);
      if (d && chipsFor(47, prefill.memory).includes(v)) setAnswer(48, d);
    }
  }

  function next() {
    const onMe = editingMe && current === 0;
    const qs: number[] = onMe ? [...PROFILE_QUESTIONS] : panels[current - meFirst]?.qs ?? [];
    const errs = validateAnswers(answers, today);
    const mine = qs.filter((n) => errs[n]);
    if (mine.length) {
      setErrors((e) => {
        const n = { ...e };
        for (const k of mine) n[k] = errs[k];
        return n;
      });
      scrollTo(`#q-${mine[0]}`);
      return;
    }
    goPanel(current + 1);
  }

  const openNotes: Array<{ key: string; title: string; sel: string }> = [
    ...(dups.length && !dupAck ? [{ key: "dup", title: "This looks already filed", sel: "#hc-dup" }] : []),
    ...unacked.map((w) => ({ key: w.id, title: CHECK_TITLE[w.id], sel: `#hc-warn-${w.id}` })),
  ];

  const title = editId ? "Correct a Health Card" : "Yi Health Card";

  return (
    <>
      {mode === "demo" && <div className="hc-demo">Demo. Made-up data. Nothing you type here is saved or sent.</div>}
      <header className="hc-head">
        <div className="hc-head-row">
          <h1 className="hc-brand">
            <span className="hc-brand-mark" aria-hidden>
              <i />
              <i />
              <i />
            </span>
            {title}
          </h1>
          <div className="hc-state" aria-live="polite">
            {queue.length > 0 ? (
              <span className="hc-state-bad">{queue.length} not sent</span>
            ) : !online ? (
              <span className="hc-state-off">
                <WifiOff size={16} aria-hidden /> No signal
              </span>
            ) : saved && !done ? (
              <span className="hc-state-ok">
                <Check size={16} strokeWidth={3} aria-hidden /> Saved on this phone
              </span>
            ) : null}
          </div>
        </div>
        {!done && (
          <div className="hc-progress">
            <span className="hc-step-text">{reachedEnd ? `Step ${current + 1} of ${total}` : `Step ${current + 1}`}</span>
            <span className="hc-steps" aria-hidden>
              {Array.from({ length: total }, (_, i) => (
                <i key={i} className={i === reviewAt ? "hc-seg hc-seg-end" : "hc-seg"} data-on={i <= current || undefined} />
              ))}
              {!reachedEnd && <i className="hc-seg hc-seg-more" />}
            </span>
          </div>
        )}
        {!done && !onReview && dups.length > 0 && !dupAck && (
          <button type="button" className="hc-strip" onClick={() => scrollTo("#hc-dup")}>
            <span>This looks already filed for today</span>
            <b>See</b>
          </button>
        )}
      </header>
      <main className={!done && !onReview && dups.length > 0 && !dupAck ? "hc-wrap hc-has-strip" : "hc-wrap"}>
        {queue.length > 0 && (
          <section className="hc-unsent" role="alert" data-testid="unsent">
            <div className="hc-unsent-head">
              <WifiOff size={22} aria-hidden />
              <strong>{queue.length === 1 ? "1 card is NOT SENT yet" : `${queue.length} cards are NOT SENT yet`}</strong>
            </div>
            <div>It is saved on this phone. Don&apos;t clear this browser until it sends.</div>
            <ul>
              {queue.map((c) => (
                <li key={c.client_id}>
                  <b>{choiceText(cardTitle(c.answers))}</b>, {fmtDay(c.answers[5] ?? "")}
                  <span>{reasonText(c.last_error)}</span>
                </li>
              ))}
            </ul>
            <button type="button" className="hc-btn hc-ghost hc-wide" onClick={() => void flush()} disabled={!online}>
              {online ? "Send now" : "Waiting for signal…"}
            </button>
          </section>
        )}

        {done ? (
          done.filed ? (
            <section className="hc-done" data-testid="filed">
              <div className="hc-stamp" aria-hidden>
                <span className="hc-burst">
                  {Array.from({ length: 12 }, (_, i) => (
                    <i key={i} style={{ "--a": `${i * 30}deg` } as React.CSSProperties} />
                  ))}
                </span>
                <span className="hc-stamp-ring">
                  <Check size={44} strokeWidth={3} />
                </span>
              </div>
              <h2 className="hc-done-title">{editId ? "Correction saved." : "Filed. It counts now."}</h2>
              <p className="hc-done-text">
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
            <section className="hc-done hc-done-wait" data-testid="not-sent">
              <div className="hc-wait-icon" aria-hidden>
                <WifiOff size={38} />
              </div>
              <h2 className="hc-done-title">Not sent yet</h2>
              <p className="hc-done-text">Your card is saved on this phone. {reasonText(done.reason)}</p>
              <button type="button" className="hc-btn hc-ghost hc-wide" onClick={fileAnother}>
                Start another card
              </button>
            </section>
          )
        ) : (
          <>
            {!editingMe && (
              <section className="hc-me" id="hc-me">
                <div className="hc-me-text">
                  <span className="hc-me-by">{editId ? "Filed by" : "Filing as"}</span>
                  <span className="hc-me-who">{answers[1]}</span>
                  <span className="hc-me-what">
                    {answers[2]}, {choiceText(answers[6] ?? "")}
                  </span>
                </div>
                <button type="button" className="hc-link" onClick={() => setEditingMe(true)}>
                  Change
                </button>
              </section>
            )}
            {restored && (
              <p className="hc-kept">
                We kept your half-filled card from last time.{" "}
                <button type="button" className="hc-link" onClick={fileAnother}>
                  Start fresh
                </button>
              </p>
            )}

            {editingMe && (
              <section className="hc-panel" id="hc-me" data-panel={0}>
                <h2 className="hc-title">{editId ? "Who filed this card?" : "First, who is filing?"}</h2>
                <p className="hc-lead">We remember this on your login, so you only do it once.</p>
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
                  <button type="button" className="hc-btn hc-ghost hc-wide hc-me-done" onClick={() => setEditingMe(false)}>
                    Done
                  </button>
                )}
              </section>
            )}

            {panels.map((p, i) => (
              <section key={p.key} className="hc-panel" data-panel={meFirst + i} data-n={p.qs.length} data-kind={SMART[p.qs[0]].kind}>
                {i === 0 && canStartFast && (
                  <div className="hc-fast" data-testid="start-fast">
                    <strong>Start faster</strong>
                    <p>One tap fills what rarely changes. You still give the numbers and say what happened.</p>
                    {prefill.events.slice(0, 1).map((ev) => (
                      <button key={ev.id} type="button" className="hc-fast-btn" onClick={() => pickEvent(ev)}>
                        <CalendarCheck size={20} aria-hidden />
                        <span>
                          <b>{ev.title}</b>
                          <small>
                            In Yi Connect, {fmtShort(ev.date)}
                            {ev.checkedIn ? `, ${ev.checkedIn} checked in` : ""}
                          </small>
                        </span>
                      </button>
                    ))}
                    {likeOffers.map((v) => {
                      const prev = prefill.last[v];
                      const kind = choiceText(cardTitle(prev.answers)).split(" · ")[1];
                      return (
                        <button key={v} type="button" className="hc-fast-btn" onClick={() => fileLikeLast(v)}>
                          <Copy size={20} aria-hidden />
                          <span>
                            <b>{choiceText(v)}, like last time</b>
                            <small>
                              {[`As on ${fmtShort(prev.date)}`, kind ? splitCmp(kind).title : ""].filter(Boolean).join(": ")}
                            </small>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
                {i === afterVertical && i > 0 && !editId && kindBlank && prefill.last[answers[10] ?? ""] && (
                  <div className="hc-fast" data-testid="like-last">
                    <strong>Same as the last {choiceText(answers[10] ?? "")} card?</strong>
                    <p>Copies the activity type, who took part and the partner from {fmtShort(prefill.last[answers[10]!].date)}. The date, the numbers and what happened stay blank.</p>
                    <button type="button" className="hc-btn hc-ghost hc-wide" onClick={() => fileLikeLast(answers[10]!)}>
                      <Copy size={18} aria-hidden /> File like last time
                    </button>
                  </div>
                )}
                {copied?.at === p.key && (
                  <div className="hc-copied" data-testid="copied">
                    <span>
                      <Check size={18} strokeWidth={3} aria-hidden /> Copied from {copied.what}. Check each line and change anything.
                    </span>
                    <button type="button" className="hc-link" onClick={undoCopy}>
                      <RotateCcw size={15} aria-hidden /> Undo
                    </button>
                  </div>
                )}
                {p.qs.map((no) => (
                  <div key={no}>
                    <Question
                      no={no}
                      value={answers[String(no)] ?? ""}
                      error={errors[no]}
                      onChange={(v) => pickBody(no, v)}
                      today={today}
                      chapters={chapters}
                      chips={chipsOf(no)}
                      lastTime={no === 10 ? phoneVertical : undefined}
                    />
                    {no === 10 && dups.length > 0 && (
                      <div className={dupFlash && !dupAck ? "hc-note hc-flash" : "hc-note"} id="hc-dup" data-testid="duplicate">
                        <div className="hc-note-head">
                          <span className="hc-note-icon" aria-hidden>
                            <Copy size={18} />
                          </span>
                          <strong>This looks already filed</strong>
                        </div>
                        <p className="hc-note-text">
                          {dups[0].name} filed one on {fmtWhen(dups[0].filedAt)}
                          {dups.length > 1 ? `, and ${dups.length - 1} more` : ""}: same chapter, same date, same vertical.
                        </p>
                        <div className="hc-note-foot">
                          {dupAck ? (
                            <span className="hc-noted">
                              <Check size={18} strokeWidth={3} aria-hidden /> OK, you will still file this one.
                            </span>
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
            ))}

            {reachedEnd && (
              <section className="hc-panel hc-review" data-panel={reviewAt}>
                <h2 className="hc-title">{editId ? "Check and save" : "Check and file"}</h2>
                <p className="hc-lead">A last look. Tap any line to change it.</p>

                {openNotes.length > 0 && (
                  <div className="hc-note hc-note-list">
                    <strong>{openNotes.length === 1 ? "One note to look at first" : `${openNotes.length} notes to look at first`}</strong>
                    {openNotes.map((n) => (
                      <button key={n.key} type="button" className="hc-note-jump" onClick={() => scrollTo(n.sel)}>
                        <span>{n.title}</span>
                        <ChevronRight size={18} aria-hidden />
                      </button>
                    ))}
                  </div>
                )}

                <div className="hc-group">
                  <h3>{editId ? "Filed by" : "You"}</h3>
                  {PROFILE_QUESTIONS.map((no) => (
                    <button
                      key={no}
                      type="button"
                      className="hc-row"
                      onClick={() => {
                        setEditingMe(true);
                        window.setTimeout(() => scrollTo("#hc-me"), 50);
                      }}
                    >
                      <span className="hc-row-label">{SMART[no].label.replace(/^Your /, "").replace(/^./, (c) => c.toUpperCase())}</span>
                      <span className="hc-row-value">{shownValue(no, answers[String(no)]) || "Needs an answer"}</span>
                      {no !== 4 && <span className="hc-row-edit">Edit</span>}
                    </button>
                  ))}
                </div>

                {REVIEW_GROUPS.map((g) => {
                  const qs = panels.flatMap((p) => p.qs).filter(g.has);
                  if (!qs.length) return null;
                  return (
                    <div className="hc-group" key={g.title}>
                      <h3>{g.title}</h3>
                      {qs.map((no) => {
                        const v = shownValue(no, answers[String(no)]);
                        return (
                          <button key={no} type="button" className="hc-row" data-missing={needsAnswer(no) || undefined} onClick={() => goQuestion(no)}>
                            <span className="hc-row-label">{SMART[no].label}</span>
                            <span className={v ? "hc-row-value" : "hc-row-value hc-row-blank"}>{v || (needsAnswer(no) ? "Needs an answer" : "Left blank")}</span>
                            <span className="hc-row-edit">{needsAnswer(no) ? "Answer" : "Edit"}</span>
                          </button>
                        );
                      })}
                    </div>
                  );
                })}

                {editId && (
                  <div className="hc-q" id="hc-edit-reason">
                    <label className="hc-label" htmlFor="hc-edit-why">
                      Why are you correcting this card?
                    </label>
                    <p className="hc-hint">Kept with the card, with your name, so the chapter can see what changed and why.</p>
                    <input
                      id="hc-edit-why"
                      className="hc-field"
                      data-testid="edit-reason"
                      value={editReason}
                      maxLength={500}
                      placeholder="For example: wrong date, numbers fixed"
                      onChange={(e) => setEditReason(e.target.value)}
                    />
                  </div>
                )}

                {formMessage && (
                  <p className="hc-err hc-form-msg" role="alert">
                    {formMessage}
                  </p>
                )}
                <button type="button" className="hc-btn hc-primary hc-wide hc-file" onClick={() => void submit()} disabled={busy} data-testid="file">
                  {busy ? (
                    <>
                      <span className="hc-spin" aria-hidden /> Sending…
                    </>
                  ) : editId ? (
                    "Save correction"
                  ) : left === 0 ? (
                    "File this card"
                  ) : (
                    `File this card (${left} to go)`
                  )}
                </button>
                {!online && <p className="hc-offline-note">No signal: the card will be kept on this phone and sent later.</p>}
                <p className="hc-fineprint">{editId ? "Your change replaces the card. It still counts from when it was first filed." : "One card per activity. It counts the moment you file it."}</p>
              </section>
            )}

            {mode === "live" && !editId && (
              <p className="hc-muted hc-signed">
                Signed in as {profile.email}.{isChair && " "}
                {isChair && (
                  <a className="hc-link" href="/health-card/chapter">
                    Your chapter&apos;s cards
                  </a>
                )}
              </p>
            )}

            {!onReview && (
              <div className="hc-bar">
                <div>
                  <button type="button" className="hc-btn hc-ghost hc-back" onClick={() => goPanel(current - 1)} disabled={current === 0}>
                    <ChevronLeft size={20} aria-hidden /> Back
                  </button>
                  <button type="button" className="hc-btn hc-primary hc-next" onClick={next}>
                    {reachedEnd && current === reviewAt - 1 ? "Check and file" : "Next"}
                    <ChevronRight size={20} aria-hidden />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </>
  );
}
