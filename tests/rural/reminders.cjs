/* eslint-disable @typescript-eslint/no-require-imports */
// RI timed reminders (weekly help gap, monthly income) and the monthly quiet-chapters alert to the national team. LOCAL ONLY: refuses anything but 127.0.0.1.
// Seeds a few non-demo people with LOCAL phone numbers, calls the three cron routes on a running
// local server, prints the count and exact alert text per chapter, then removes what it added.
//   RI_REMINDERS_ENABLED=true next dev -p 3203            (MODE=on, the default)
//   next dev -p 3203                                       (MODE=off: switch not set)
//   RI_REMINDERS_ENABLED=true VAPID_PRIVATE_KEY= next dev -p 3203   (MODE=nokeys)
//   MODE=on BASE=http://localhost:3203 node --env-file=.env.local tests/rural/reminders.cjs
const { createClient } = require("@supabase/supabase-js");
const { execFileSync } = require("node:child_process");

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL, SVC = process.env.SUPABASE_SERVICE_ROLE_KEY, SECRET = process.env.CRON_SECRET;
if (!/^http:\/\/127\.0\.0\.1:/.test(URL_)) { console.error("Refusing: this test only runs against a local database."); process.exit(2); }
const DB_URL = process.env.LOCAL_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:56422/postgres";
if (!/@127\.0\.0\.1:\d+\//.test(DB_URL)) { console.error("Refusing: LOCAL_DB_URL must be 127.0.0.1."); process.exit(2); }
const sql = (q) => execFileSync("psql", [DB_URL, "-v", "ON_ERROR_STOP=1", "-Atqc", q], { encoding: "utf8" });
const DIR_TABLES = ["role_assignments", "people"];
const readable = (t, yes) => sql(`${yes ? "grant select on" : "revoke select on"} yi_directory.${t} ${yes ? "to" : "from"} service_role`);
const BASE = process.env.BASE ?? "http://localhost:3203", MODE = process.env.MODE ?? "on";
const sb = createClient(URL_, SVC, { auth: { persistSession: false } });
const yc = sb.schema("yi_connect"), dir = sb.schema("yi_directory");
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log(`${c ? "PASS" : "FAIL"}  ${m}`); };
const PHONE = (n) => `98222000${String(n).padStart(2, "0")}`;
const DOMAIN = "@ri-remind.test";
const daysAgo = (n) => new Date(Date.now() - n * 86400_000).toISOString();
const ymd = (n) => new Date(Date.now() + 5.5 * 3600_000 - n * 86400_000).toISOString().slice(0, 10);
const ist = new Date(Date.now() + 5.5 * 3600_000);
const lastMonth = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() - 1, 1)).toISOString().slice(0, 10);

async function cleanup() {
  if (MODE === "on") for (const t of DIR_TABLES) readable(t, true); // in case an earlier run was killed half-way
  await yc.from("ri_entrepreneurs").delete().eq("is_demo", true).eq("full_name", "LOCAL Demo");
  await yc.from("ri_entrepreneurs").delete().eq("is_demo", false).in("phone", Array.from({ length: 20 }, (_, i) => PHONE(i)));
  const { data: list } = await sb.auth.admin.listUsers({ perPage: 1000 });
  for (const u of list.users.filter((u) => u.email.endsWith(DOMAIN))) {
    const { data: ppl } = await dir.from("people").select("id").eq("user_id", u.id);
    for (const p of ppl ?? []) await dir.from("role_assignments").delete().eq("person_id", p.id);
    await dir.from("people").delete().eq("user_id", u.id);
    await sb.auth.admin.deleteUser(u.id);
  }
}

async function user(key, roles) {
  const { data, error } = await sb.auth.admin.createUser({ email: key + DOMAIN, password: "ri-remind-local-only-5521", email_confirm: true });
  if (error) throw error;
  const { data: p } = await dir.from("people").insert({ user_id: data.user.id, full_name: "LOCAL " + key, email: key + DOMAIN, is_active: true }).select("id").single();
  for (const [app, role, ch, extra] of roles) {
    const { error: e2 } = await dir.from("role_assignments").insert({ person_id: p.id, app, role, yi_chapter: ch, yi_year: 2026, is_active: true, ...extra });
    if (e2) throw e2;
  }
}

async function ent(n, chapterId, createdDaysAgo, helpDaysAgo, incomeLastMonth) {
  const { data, error } = await yc.from("ri_entrepreneurs").insert({
    chapter_id: chapterId, full_name: `LOCAL Test ${n}`, phone: PHONE(n), business_type: "Other",
    consent_at: daysAgo(createdDaysAgo), created_at: daysAgo(createdDaysAgo), is_demo: false,
  }).select("id").single();
  if (error) throw error;
  if (helpDaysAgo != null) await yc.from("ri_help_logs").insert({ entrepreneur_id: data.id, kind: "mentoring", title: "LOCAL test", happened_on: ymd(helpDaysAgo) });
  if (incomeLastMonth) await yc.from("ri_income_entries").insert({ entrepreneur_id: data.id, month: lastMonth, amount: 1000 });
}

const call = async (path, headers = {}) => {
  const r = await fetch(BASE + path, { headers, redirect: "manual" });
  let body = null; try { body = await r.json(); } catch { /* not json */ }
  return { status: r.status, body };
};
const auth = { authorization: `Bearer ${SECRET}` };
const QUIET = "/rural/api/cron/quiet-chapters";
const must = async (q) => { const { data, error } = await q; if (error) throw error; return data; };

/** Runs after the two reminder checks: at that point only `other` is quiet (Erode and Trichy have fresh entries). */
async function quietChecks(chs, other) {
  console.log("\n--- quiet chapters (national team) ---");
  // National team: 2 count (one has an end date still ahead). The rest must be left out.
  await user("nat-admin", [["rural", "rural_admin", null]]);
  await user("nat-temp", [["rural", "rural_super_admin", null, { valid_until: daysAgo(-5) }]]);
  await user("nat-expired", [["rural", "rural_super_admin", null, { valid_until: daysAgo(1) }]]);
  await user("nat-future", [["rural", "rural_admin", null, { valid_from: daysAgo(-5) }]]);
  await user("nat-off", [["rural", "rural_admin", null, { is_active: false }]]);
  await user("platform", [["yi", "platform_super_admin", null]]);

  const dry = async () => (await call(`${QUIET}?dry=1`, auth)).body;
  const expect = (b, want, m) => {
    const names = want.map((c) => c.name).sort((a, z) => a.localeCompare(z));
    ok(JSON.stringify(b?.chapters) === JSON.stringify(names), `quiet: ${m} (got ${JSON.stringify(b?.chapters)})`);
    const list = names.slice(0, 3).join(", ") + (names.length > 3 ? ` and ${names.length - 3} more` : "");
    const body = `${names.length === 1 ? "1 chapter has" : `${names.length} chapters have`} added nothing for 30 days: ${list}.`;
    ok(b?.alert?.body === body, `quiet: text "${b?.alert?.body}"`);
  };
  const add = (n, chapter, signedUp, extra = {}) => must(yc.from("ri_entrepreneurs").insert({
    chapter_id: chapter.id, full_name: `LOCAL Test ${n}`, phone: PHONE(n), business_type: "Other",
    consent_at: daysAgo(signedUp), created_at: daysAgo(signedUp), is_demo: false, ...extra,
  }).select("id").single());
  const help = (e, happened, recorded) => must(yc.from("ri_help_logs").insert({ entrepreneur_id: e.id, kind: "mentoring", title: "LOCAL test", happened_on: ymd(happened), created_at: daysAgo(recorded) }));
  const income = (e, month, recorded) => must(yc.from("ri_income_entries").insert({ entrepreneur_id: e.id, month, amount: 1000, created_at: daysAgo(recorded) }));

  // A demo person helped today must not make a quiet chapter look active.
  await help(await add(18, other, 40, { full_name: "LOCAL Demo", is_demo: true }), 0, 0);
  const one = await dry();
  expect(one, [other], "one chapter, demo help ignored");
  ok(one?.recipients === 2, `quiet: goes to 2 current national roles; expired, future, switched-off, platform and chapter roles left out (got ${one?.recipients})`);
  ok(one?.alert?.title === "Yi RI: chapters that may need a hand" && one.alert.url === "/rural/national" && one.alert.tag === "ri-quiet-chapters", "quiet: title, link and fixed tag");

  // A failed read of roles or people must be an error (500), never "no-one to send to".
  const routes = ["/rural/api/cron/help-reminder", "/rural/api/cron/income-reminder", QUIET];
  for (const t of DIR_TABLES) {
    readable(t, false);
    try {
      for (const path of routes) {
        const r = await call(`${path}?dry=1`, auth);
        ok(r.status === 500 && r.body?.error === "failed", `${path.split("/").pop()}: cannot read ${t} -> 500 (got ${r.status} ${JSON.stringify(r.body).slice(0, 60)})`);
      }
    } finally { readable(t, true); }
  }

  const [a, b, c, d, e, f] = chs.filter((x) => !["Erode", "Trichy", other.name].includes(x.name));
  await help(await add(8, a, 60), 35, 35);                // a: last entry 35 days ago -> quiet
  await income(await add(9, b, 60), "2026-01-01", 31);    // b: income typed in 31 days ago -> quiet
  await income(await add(10, c, 60), "2026-01-01", 29);   // c: income typed in 29 days ago -> active
  const late = await add(11, d, 60); await help(late, 50, 2);   // d: old help typed in 2 days ago -> active
  await add(12, e, 29);                                   // e: nobody signed up 30+ days ago -> skipped
  await add(13, f, 60); await help(await add(14, f, 5), 3, 3);  // f: only the newest person was helped -> active
  expect(await dry(), [other, a, b], "three chapters; late-typed, 29-day, new-only and new-person-helped chapters left out");

  await must(yc.from("ri_help_logs").delete().eq("entrepreneur_id", late.id));
  const four = await dry();
  expect(four, [other, a, b, d], "four chapters");
  ok(!/LOCAL|98222|1000|₹/.test(four.alert.title + four.alert.body), "quiet: no people's names, phones or income");

  const real = await call(QUIET, auth);
  ok(real.status === 200 && real.body?.dryRun === false && !real.body.result.skipped, `quiet: real run -> 200, send path ran (${JSON.stringify(real.body?.result)})`);

  for (const n of [7, 8, 9, 11]) await help(await must(yc.from("ri_entrepreneurs").select("id").eq("phone", PHONE(n)).eq("is_demo", false).single()), 0, 0);
  const none = (await call(QUIET, auth)).body;
  ok(none?.result?.skipped === "none-quiet" && none.alert === null, `quiet: no quiet chapter -> nothing sent (${JSON.stringify(none)})`);
}

(async () => {
  await cleanup();
  const { data: chs } = await sb.schema("yi").from("chapters").select("id,name");
  const C = Object.fromEntries(chs.map((c) => [c.name, c.id]));
  const other = chs.find((c) => !["Erode", "Trichy"].includes(c.name));
  const { count: demoErode } = await yc.from("ri_entrepreneurs").select("id", { count: "exact", head: true }).eq("is_demo", true).eq("chapter_id", C.Erode);
  console.log(`(local demo entrepreneurs in Erode, which must not be counted: ${demoErode})`);

  // Erode RI team = chair + member, plus the Erode Chapter Chair (app 'yi'): 3 people (Director box 17 Dec 10:2x).
  await user("erode-ri-chair", [["rural", "ri_chair", "Erode"]]);
  await user("erode-ri-member", [["rural", "ri_member", "Erode"]]);
  await user("erode-chapter-chair", [["yi", "chapter_chair", "Erode"]]);
  // Erode chapter name typed in other capitals still counts (page access ignores capitals too), and so does an
  // end date still ahead. Ended, not-started and switched-off roles do not. Erode total = 5 people.
  await user("erode-caps", [["rural", "ri_co_chair", "ERODE"]]);
  await user("erode-lower-chair", [["yi", "chapter_co_chair", "erode", { valid_until: daysAgo(-5) }]]);
  await user("erode-ended", [["rural", "ri_member", "Erode", { valid_until: daysAgo(1) }]]);
  await user("erode-chair-ended", [["yi", "chapter_chair", "Erode", { valid_until: daysAgo(1) }]]);
  await user("erode-not-started", [["rural", "ri_member", "Erode", { valid_from: daysAgo(-5) }]]);
  await user("erode-off", [["rural", "ri_member", "Erode", { is_active: false }]]);
  await user("trichy-ri-chair", [["rural", "ri_chair", "Trichy"]]);

  // Erode: help gap = 1 and 4 (2 people); income missing = 2 and 4 (2 people); 3 is new this month, counted in neither.
  await ent(1, C.Erode, 40, null, true);
  await ent(2, C.Erode, 40, 10, false);
  await ent(3, C.Erode, 0, null, false);
  await ent(4, C.Erode, 45, 35, false);
  await ent(5, C.Erode, 60, 30, true);      // helped exactly 30 days ago: still inside the window
  // Trichy: all fine -> no alert at all (zero-count chapter skipped).
  await ent(6, C.Trichy, 40, 3, true);
  // Another chapter with no RI team: counted, but nobody to send to.
  await ent(7, other.id, 40, null, false);

  try {
    const r401 = await call("/rural/api/cron/help-reminder");
    ok(r401.status === 401, `no secret -> 401 (got ${r401.status})`);
    const rBad = await call("/rural/api/cron/income-reminder", { authorization: "Bearer wrong" });
    ok(rBad.status === 401, `wrong secret -> 401 (got ${rBad.status})`);

    const rQuiet = [await call(QUIET), await call(QUIET, { authorization: "Bearer wrong" })];
    ok(rQuiet.every((r) => r.status === 401), `quiet: no secret and wrong secret -> 401 (got ${rQuiet.map((r) => r.status)})`);

    if (MODE === "off") {
      for (const k of ["help-reminder", "income-reminder", "quiet-chapters"]) {
        const r = await call(`/rural/api/cron/${k}?dry=1`, auth);
        ok(r.status === 200 && r.body?.skipped === "disabled", `${k}: switch off -> does nothing (${JSON.stringify(r.body)})`);
      }
    } else if (MODE === "nokeys") {
      for (const k of ["help-reminder", "income-reminder", "quiet-chapters"]) {
        const r = await call(`/rural/api/cron/${k}`, auth);
        ok(r.status === 200 && r.body?.skipped === "push-not-configured", `${k}: no push keys -> quiet no-op (${JSON.stringify(r.body)})`);
      }
    } else {
      for (const [k, want] of [["help", { Erode: 2, [other.name]: 1 }], ["income", { Erode: 2, [other.name]: 1 }]]) {
        const r = await call(`/rural/api/cron/${k}-reminder?dry=1`, auth);
        ok(r.status === 200, `${k}: dry run -> 200`);
        const rows = r.body?.chapters ?? [];
        console.log(`\n--- ${k} reminder (dry run) ---`);
        for (const c of rows) console.log(`  ${c.chapter}: count ${c.count}, logins to alert ${c.recipients}\n    TITLE: ${c.alert.title}\n    BODY:  ${c.alert.body}\n    LINK:  ${c.alert.url}`);
        const by = Object.fromEntries(rows.map((c) => [c.chapter, c]));
        for (const [ch, n] of Object.entries(want)) ok(by[ch]?.count === n, `${k}: ${ch} count ${n} (got ${by[ch]?.count})`);
        ok(!by.Trichy, `${k}: Trichy (count 0) is skipped`);
        ok(by.Erode?.recipients === 5, `${k}: Erode goes to its 5 current people, whatever the capitals; ended, not-started and off roles left out (got ${by.Erode?.recipients})`);
        ok(by[other.name]?.recipients === 0, `${k}: ${other.name} has no RI team -> nobody`);
        const text = rows.map((c) => c.alert.title + c.alert.body).join(" ");
        ok(!/LOCAL|98222|1000|₹/.test(text), `${k}: no names, phones or income in the alert text`);
        // Real run: no devices are subscribed locally, so nothing is delivered, but the send path runs.
        const real = await call(`/rural/api/cron/${k}-reminder`, auth);
        ok(real.status === 200 && real.body?.dryRun === false, `${k}: real run -> 200 (${JSON.stringify(real.body?.chapters?.map((c) => [c.chapter, c.result]))})`);
      }
      await quietChecks(chs, other);
    }
  } finally {
    await cleanup();
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(async (e) => { console.error(e); await cleanup().catch(() => {}); process.exit(1); });
