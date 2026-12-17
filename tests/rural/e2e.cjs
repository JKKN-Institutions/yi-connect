/* eslint-disable @typescript-eslint/no-require-imports */
// Yi RI tracker (/rural) role test. LOCAL ONLY: refuses to run against anything but 127.0.0.1.
// Run from the repo root with a local Supabase that has yi.chapters, yi_directory and the ri migrations:
//   NODE_PATH=<a folder with playwright installed> node --env-file=.env.local tests/rural/e2e.cjs
// (playwright is not a Yi Connect dependency; the dev server must be running on BASE, default :3201)
const { chromium } = require("playwright");
const { createClient } = require("@supabase/supabase-js");
const { createServerClient } = require("@supabase/ssr");
const sharp = require("sharp");
const { join } = require("node:path");
const { tmpdir } = require("node:os");

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL, ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, SVC = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!/^http:\/\/127\.0\.0\.1:/.test(URL_)) { console.error("Refusing: this test only runs against a local database."); process.exit(2); }
const BASE = process.env.BASE ?? "http://localhost:3201";
const sb = createClient(URL_, SVC, { auth: { persistSession: false } });
const yc = sb.schema("yi_connect"), dir = sb.schema("yi_directory");
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${m}`); };
const PW = "ri-local-test-only-9137";
const USERS = {
  nat: { email: "ri-nat@ri-local.test", name: "LOCAL National RI", roles: [["rural", "rural_admin", null]] },
  erode: { email: "ri-erode@ri-local.test", name: "LOCAL Erode RI Chair", roles: [] }, // granted through the RI team screen
  chair: { email: "ri-chair@ri-local.test", name: "LOCAL Erode Chapter Chair", roles: [["yi", "chapter_chair", "Erode"]] },
  trichy: { email: "ri-trichy@ri-local.test", name: "LOCAL Trichy RI Chair", roles: [["rural", "ri_chair", "Trichy"]] },
  none: { email: "ri-none@ri-local.test", name: "LOCAL No role", roles: [] },
};
const PHONES = ["9811100001", "9811100002", "9811100003"];

async function cleanup() {
  await yc.from("ri_entrepreneurs").delete().eq("is_demo", false);
  const { data: list } = await sb.auth.admin.listUsers({ perPage: 1000 });
  for (const u of list.users.filter((u) => u.email.endsWith("@ri-local.test"))) {
    await dir.from("people").delete().eq("user_id", u.id);
    await sb.auth.admin.deleteUser(u.id);
  }
}

async function makeUsers() {
  for (const k of Object.keys(USERS)) {
    const u = USERS[k];
    const { data, error } = await sb.auth.admin.createUser({ email: u.email, password: PW, email_confirm: true });
    if (error) throw error;
    const { data: p } = await dir.from("people").insert({ user_id: data.user.id, full_name: u.name, email: u.email, is_active: true }).select("id").single();
    u.person = p.id;
    for (const [app, role, ch] of u.roles) await dir.from("role_assignments").insert({ person_id: p.id, app, role, yi_chapter: ch, yi_year: 2026, is_active: true });
  }
}

async function cookiesFor(email) {
  const jar = new Map();
  const c = createServerClient(URL_, ANON, { cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: (l) => l.forEach(({ name, value }) => jar.set(name, value)) } });
  const { error } = await c.auth.signInWithPassword({ email, password: PW });
  if (error) throw error;
  return [...jar].map(([name, value]) => ({ name, value, domain: "localhost", path: "/" }));
}

(async () => {
  await cleanup(); await makeUsers();
  const photo = join(tmpdir(), "ri-yc-big.jpg");
  const W = 2000, H = 1500, raw = Buffer.alloc(W * H * 3); for (let i = 0; i < raw.length; i++) raw[i] = (Math.random() * 256) | 0;
  await sharp(raw, { raw: { width: W, height: H, channels: 3 } }).jpeg({ quality: 92 }).toFile(photo);
  const { data: chs } = await sb.schema("yi").from("chapters").select("id,name");
  const C = Object.fromEntries(chs.map((c) => [c.name, c.id]));
  const { data: demoEnt } = await yc.from("ri_entrepreneurs").select("id, full_name").eq("is_demo", true).eq("chapter_id", C.Erode).limit(1).single();

  const browser = await chromium.launch();
  const phone = async (who) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    ctx.on("page", (pg) => { const go = pg.goto.bind(pg); pg.goto = async (u, o) => { try { return await go(u, o); } catch (e) { await pg.waitForTimeout(3000); return go(u, o); } }; });
    if (who) await ctx.addCookies(await cookiesFor(USERS[who].email));
    return ctx;
  };
  const seen = (loc) => loc.first().waitFor({ timeout: 30000 }).then(() => true, () => false);
  const shot = async (p, n) => { await p.addStyleTag({ content: "nextjs-portal{display:none!important}" }).catch(() => {}); await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(600); await p.screenshot({ path: `tests/rural/shots/${n}.png`, fullPage: true }); };
  require("node:fs").mkdirSync("tests/rural/shots", { recursive: true });

  // 1. Open demo, no login
  { const ctx = await phone(); const p = await ctx.newPage();
    await p.goto(`${BASE}/rural/demo`); await p.waitForURL("**/rural/demo/national");
    ok(await seen(p.locator("[data-demo-banner]")) && await seen(p.getByText("Entrepreneurs signed up")), "open demo shows the India view with a DEMO banner, no login");
    await shot(p, "01-demo-national");
    await p.click(`a:has-text('Erode')`); await p.waitForURL("**/rural/demo/chapter?c=**");
    ok(await seen(p.getByRole("heading", { name: "Erode chapter" })) && await seen(p.locator("[data-demo-banner]")), "demo chapter page opens, DEMO banner on it");
    ok((await p.getByText("Sign up entrepreneur").count()) === 0, "demo has no sign-up button (read only)");
    await p.goto(`${BASE}/rural/demo/e/${demoEnt.id}`);
    ok((await p.locator("a[href^='tel:'], a[href*='wa.me']").count()) === 0, "demo hides call and WhatsApp buttons");
    ok(await seen(p.getByText(demoEnt.full_name)) && await seen(p.getByText("Demo is read only")) && (await p.getByRole("link", { name: /Log help/ }).count()) === 0, "demo entrepreneur page opens, read only");
    await shot(p, "02-demo-entrepreneur");
    await p.goto(`${BASE}/rural/demo/stage`);
    ok(await seen(p.getByText("rural entrepreneurs supported")) && await seen(p.locator("[data-demo-banner]")), "demo stage screen opens with DEMO mark");
    await p.goto(`${BASE}/rural`);
    ok(await seen(p.getByText("Sign in to continue")) && await seen(p.getByRole("link", { name: "Sign in with Yi Connect" })), "signed out, /rural asks to sign in (no silent bounce)");
    await p.goto(`${BASE}/rural/team`);
    ok(await seen(p.locator("[data-no-access]")), "signed out, the RI team screen is refused");
    await ctx.close(); }

  // 2. Signed in, no RI role
  { const ctx = await phone("none"); const p = await ctx.newPage();
    await p.goto(`${BASE}/rural`);
    ok(await seen(p.getByText("has no Rural Initiatives role yet")), "Yi Connect login with no RI role gets a plain explanation");
    await ctx.close(); }

  // 3. National: real view starts empty of demo people; grants Erode RI Chair through the team screen
  const nat = await phone("nat"); const pn = await nat.newPage();
  await pn.goto(`${BASE}/rural`); await pn.waitForURL("**/rural/national");
  ok(await seen(pn.getByText("Entrepreneurs signed up")) && (await pn.locator("[data-demo-banner]").count()) === 0, "national lands on the real India view (no DEMO banner)");
  ok((await pn.getByText(demoEnt.full_name).count()) === 0, "made-up people never show on the real screens");
  await pn.goto(`${BASE}/rural/e/${demoEnt.id}`);
  ok(await seen(pn.getByText("We could not find that entrepreneur")), "a demo person's ID opened on a real screen says not found");
  await pn.click("nav a:has-text('RI team')").catch(async () => pn.goto(`${BASE}/rural/team`)); await pn.goto(`${BASE}/rural/team`);
  await pn.fill("#t-email", USERS.erode.email); await pn.selectOption("#t-role", "ri_chair"); await pn.selectOption("#t-chapter", { label: "Erode" });
  await pn.click("button:has-text('Add to RI team')");
  ok(await seen(pn.getByText("LOCAL Erode RI Chair is now RI Chair for Erode")), "national gives someone the Erode RI Chair role from the RI team screen");
  await pn.fill("#t-email", USERS.erode.email); await pn.selectOption("#t-role", "ri_chair"); await pn.selectOption("#t-chapter", { label: "Erode" });
  await pn.click("button:has-text('Add to RI team')");
  ok(await seen(pn.getByText("already has this role")), "the same role twice is refused");
  await pn.fill("#t-email", "ri_erode@ri-local.test"); await pn.selectOption("#t-role", "ri_chair"); await pn.selectOption("#t-chapter", { label: "Erode" });
  await pn.click("button:has-text('Add to RI team')");
  ok(await seen(pn.getByText("They need a Yi Connect login first")), "an underscore in the email does not match a look-alike email (ri-erode)");
  await pn.fill("#t-email", "nobody@ri-local.test"); await pn.click("button:has-text('Add to RI team')");
  ok(await seen(pn.getByText("They need a Yi Connect login first")), "an unknown email is refused in plain words");
  await pn.reload(); await shot(pn, "03-team");
  const { data: ra } = await dir.from("role_assignments").select("yi_year, app, role, yi_chapter, is_active").eq("person_id", USERS.erode.person);
  ok(ra.length === 1 && ra[0].yi_year === new Date().getFullYear() && ra[0].app === "rural" && ra[0].role === "ri_chair" && ra[0].yi_chapter === "Erode" && ra[0].is_active, "the role is stored in yi_directory (app rural, Erode)");
  // national signs up a Trichy entrepreneur
  await pn.goto(`${BASE}/rural/new?c=${C.Trichy}`);
  await pn.fill("input[name=full_name]", "LOCAL Trichy Person"); await pn.fill("input[name=phone]", PHONES[1]);
  await pn.selectOption("select[name=business_type]", "Other"); await pn.check("input[name=consent]");
  await pn.click("form button.btn-primary"); await pn.waitForURL("**/rural/e/**?new=1", { timeout: 20000 }).catch(() => {});
  ok(pn.url().includes("?new=1"), "national signs up an entrepreneur for Trichy");
  const trichyUrl = pn.url().split("?")[0];

  // 4. Erode RI Chair
  const er = await phone("erode"); const pe = await er.newPage();
  await pe.goto(`${BASE}/rural`); await pe.waitForURL("**/rural/chapter");
  ok(await seen(pe.getByRole("heading", { name: "Erode chapter" })), "the new Erode RI Chair lands on the Erode chapter");
  await pe.goto(`${BASE}/rural/new`);
  await pe.fill("input[name=full_name]", "LOCAL Ponni"); await pe.fill("input[name=phone]", "+91 " + PHONES[0]);
  await pe.selectOption("select[name=business_type]", "Food and snacks"); await pe.fill("input[name=start_monthly_income]", "3,000");
  await pe.setInputFiles("input[name=photo]", photo);
  await pe.click("form button.btn-primary");
  ok(await seen(pe.getByText("Please read the consent")) && (await pe.inputValue("input[name=full_name]")) === "LOCAL Ponni", "no consent: refused with a reason, typed name kept");
  await pe.setInputFiles("input[name=photo]", photo); await pe.check("input[name=consent]");
  await pe.click("form button.btn-primary"); await pe.waitForURL("**/rural/e/**?new=1", { timeout: 30000 }).catch(() => {});
  ok(pe.url().includes("?new=1") && await seen(pe.locator("text=/YI-RI-\\d{3,}/")), "Erode RI Chair signs up an entrepreneur with a 2.5 MB phone photo and gets an ID");
  ok((await pe.locator("img[src*='ri-media']").count()) > 0, "the photo shows through a private signed link");
  const entUrl = pe.url().split("?")[0];
  await pe.goto(`${BASE}/rural/new`);
  await pe.fill("input[name=full_name]", "LOCAL Dup"); await pe.fill("input[name=phone]", PHONES[1]);
  await pe.selectOption("select[name=business_type]", "Other"); await pe.check("input[name=consent]"); await pe.click("form button.btn-primary");
  ok(await seen(pe.getByText(/already signed up as YI-RI-\d+ by the Trichy chapter/)) && (await pe.getByText("LOCAL Trichy Person").count()) === 0, "duplicate phone names the other chapter, not the person");
  { const ctx = await phone(); const p = await ctx.newPage();
    await p.goto(`${BASE}/rural/demo/e/${entUrl.split("/").pop()}`);
    ok(await seen(p.getByText("We could not find that entrepreneur")) && (await p.getByText("LOCAL Ponni").count()) === 0, "a real person's ID on the open demo says not found (signed out)");
    await ctx.close(); }
  await pe.goto(entUrl + "/log"); await pe.click("text=Session attended"); await pe.fill("input[name=title]", "LOCAL packaging session"); await pe.fill("input[name=people_count]", "18");
  await pe.click("summary"); await pe.setInputFiles("input[name=photo]", photo); await pe.selectOption("select[name=stage_after]", "learning");
  await pe.click("form button.btn-primary"); await pe.waitForURL("**saved=1", { timeout: 30000 }).catch(() => {});
  ok(await seen(pe.getByText("LOCAL packaging session")) && await seen(pe.getByText("Logged by LOCAL Erode RI Chair")), "help is logged and says who logged it");
  await pe.goto(entUrl + "/income"); await pe.fill("input[name=amount]", "5500"); await pe.click("form button.btn-primary"); await pe.waitForURL("**saved=1", { timeout: 20000 }).catch(() => {});
  ok(await seen(pe.getByText("₹3,000 → ₹5,500")), "income growth shows start → latest");
  await shot(pe, "04-entrepreneur");
  // Tamil
  await pe.goto(`${BASE}/rural/new`); await pe.fill("input[name=full_name]", "LOCAL typed first");
  await pe.click("button[data-lang=ta]");
  ok(await seen(pe.getByText("முழுப் பெயர் *")) && (await pe.inputValue("input[name=full_name]")) === "LOCAL typed first", "Tamil switch shows Tamil labels and keeps what was typed");
  await pe.fill("input[name=phone]", PHONES[2]); await pe.selectOption("select[name=business_type]", { label: "கைத்தறி மற்றும் நெசவு" }); await pe.check("input[name=consent]");
  await shot(pe, "05-tamil-signup");
  await pe.click("form button.btn-primary"); await pe.waitForURL("**/rural/e/**?new=1", { timeout: 20000 }).catch(() => {});
  ok(pe.url().includes("?new=1") && await seen(pe.getByText("Handloom and weaving")), "Tamil sign-up saves, business type stored in English");
  await pe.goto(`${BASE}/rural/new`); await pe.click("button[data-lang=en]"); await seen(pe.getByText("Full name *"));
  // denials
  await pe.goto(trichyUrl);
  ok(await seen(pe.getByText("belongs to another chapter")), "Erode login opening a Trichy entrepreneur gets the clear no-access page");
  await pe.goto(`${BASE}/rural/chapter?c=${C.Trichy}`);
  ok(await seen(pe.getByText("This chapter is not yours")), "Erode login cannot open Trichy's list");
  await pe.goto(`${BASE}/rural/national`); ok(await seen(pe.getByText("national RI team only")), "chapter login cannot open the India view");
  await pe.goto(`${BASE}/rural/team`); ok(await seen(pe.getByText("national RI team only")), "chapter login cannot open the RI team screen");
  ok((await pe.locator("nav a:has-text('RI team')").count()) === 0, "chapter login has no RI team button");
  await shot(pe, "06-no-access");
  const r = await pe.request.get(trichyUrl); ok(!(await r.text()).includes("LOCAL Trichy Person"), "Trichy entrepreneur's name never appears in an Erode response");
  await er.close();

  // 5. Directory chapter chair (app yi) sees Erode, Trichy RI Chair does not
  { const ctx = await phone("chair"); const p = await ctx.newPage();
    await p.goto(`${BASE}/rural`); await p.waitForURL("**/rural/chapter");
    ok(await seen(p.getByText("LOCAL Ponni")), "Erode Chapter Chair (Yi Connect role) sees the Erode list without an extra RI role");
    await ctx.close(); }
  { const ctx = await phone("trichy"); const p = await ctx.newPage();
    await p.goto(`${BASE}/rural`); await p.waitForURL("**/rural/chapter");
    ok(await seen(p.getByRole("heading", { name: "Trichy chapter" })) && (await p.getByText("LOCAL Ponni").count()) === 0, "Trichy RI Chair sees only Trichy");
    await p.goto(entUrl); ok(await seen(p.getByText("belongs to another chapter")), "Trichy login cannot open the Erode entrepreneur");
    await ctx.close(); }

  // 6. National sees everything real; removes the Erode role, which then stops working
  await pn.goto(`${BASE}/rural/national`);
  ok(await seen(pn.getByText(/Gap alerts \(\d+\)/)), "national India view lists gap alerts");
  await shot(pn, "07-national-real");
  await pn.goto(entUrl); ok(await seen(pn.getByText("LOCAL Ponni")), "national can open any chapter's entrepreneur");
  await pn.goto(`${BASE}/rural/team`);
  const row = pn.locator(`li[data-role-email='${USERS.erode.email}']`);
  await row.locator("button:has-text('Remove')").click(); await pn.waitForTimeout(1500);
  { const ctx = await phone("erode"); const p = await ctx.newPage();
    await p.goto(`${BASE}/rural`); ok(await seen(p.getByText("has no Rural Initiatives role yet")), "after national removes the role, that person is refused");
    await ctx.close(); }
  await nat.close(); await browser.close();

  // 7. Public key reads nothing
  const anon = createClient(URL_, ANON, { auth: { persistSession: false }, db: { schema: "yi_connect" } });
  for (const t of ["ri_entrepreneurs", "ri_help_logs", "ri_income_entries", "ri_chapter_totals"]) {
    const { data } = await anon.from(t).select("*").limit(1); ok(!data || data.length === 0, `public key cannot read ${t}`);
  }
  const { error: insErr } = await anon.from("ri_entrepreneurs").insert({ full_name: "x", phone: "9811100009", business_type: "Other", chapter_id: C.Erode, consent_at: new Date().toISOString() });
  ok(!!insErr, "public key cannot write");
  const { data: files } = await anon.storage.from("ri-media").list("entrepreneurs"); ok(!files || files.length === 0, "public key cannot list photos");

  // cleanup (local only)
  const { data: real } = await yc.from("ri_entrepreneurs").select("photo_path, logo_path, ri_help_logs(photo_path)").eq("is_demo", false);
  const paths = (real ?? []).flatMap((e) => [e.photo_path, e.logo_path, ...e.ri_help_logs.map((h) => h.photo_path)]).filter(Boolean);
  if (paths.length) await sb.storage.from("ri-media").remove(paths);
  await cleanup();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
