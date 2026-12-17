/* eslint-disable @typescript-eslint/no-require-imports */
// RI timed reminders (weekly help gap, monthly income). LOCAL ONLY: refuses anything but 127.0.0.1.
// Seeds a few non-demo people with LOCAL phone numbers, calls the two cron routes on a running
// local server, prints the count and exact alert text per chapter, then removes what it added.
//   RI_REMINDERS_ENABLED=true next dev -p 3203            (MODE=on, the default)
//   next dev -p 3203                                       (MODE=off: switch not set)
//   RI_REMINDERS_ENABLED=true VAPID_PRIVATE_KEY= next dev -p 3203   (MODE=nokeys)
//   MODE=on BASE=http://localhost:3203 node --env-file=.env.local tests/rural/reminders.cjs
const { createClient } = require("@supabase/supabase-js");

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL, SVC = process.env.SUPABASE_SERVICE_ROLE_KEY, SECRET = process.env.CRON_SECRET;
if (!/^http:\/\/127\.0\.0\.1:/.test(URL_)) { console.error("Refusing: this test only runs against a local database."); process.exit(2); }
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
  for (const [app, role, ch] of roles) await dir.from("role_assignments").insert({ person_id: p.id, app, role, yi_chapter: ch, yi_year: 2026, is_active: true });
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

    if (MODE === "off") {
      for (const k of ["help", "income"]) {
        const r = await call(`/rural/api/cron/${k}-reminder?dry=1`, auth);
        ok(r.status === 200 && r.body?.skipped === "disabled", `${k}: switch off -> does nothing (${JSON.stringify(r.body)})`);
      }
    } else if (MODE === "nokeys") {
      for (const k of ["help", "income"]) {
        const r = await call(`/rural/api/cron/${k}-reminder`, auth);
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
        ok(by.Erode?.recipients === 3, `${k}: Erode goes to RI chair + member + Chapter Chair (got ${by.Erode?.recipients})`);
        ok(by[other.name]?.recipients === 0, `${k}: ${other.name} has no RI team -> nobody`);
        const text = rows.map((c) => c.alert.title + c.alert.body).join(" ");
        ok(!/LOCAL|98222|1000|₹/.test(text), `${k}: no names, phones or income in the alert text`);
        // Real run: no devices are subscribed locally, so nothing is delivered, but the send path runs.
        const real = await call(`/rural/api/cron/${k}-reminder`, auth);
        ok(real.status === 200 && real.body?.dryRun === false, `${k}: real run -> 200 (${JSON.stringify(real.body?.chapters?.map((c) => [c.chapter, c.result]))})`);
      }
    }
  } finally {
    await cleanup();
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(async (e) => { console.error(e); await cleanup().catch(() => {}); process.exit(1); });
