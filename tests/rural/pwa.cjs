/* eslint-disable @typescript-eslint/no-require-imports */
// Yi RI home-screen app, alerts and no-signal checks. LOCAL ONLY (refuses anything but 127.0.0.1).
// Needs a PRODUCTION build (the offline worker is off in dev):
//   next build --webpack && next start -p 3202
//   NODE_PATH=<folder with playwright> node --env-file=.env.local tests/rural/pwa.cjs
// Uses a throwaway local VAPID key pair from .env.local; never the live one.
// The fake push service is HTTPS with a self-signed cert (PUSH_CERT/PUSH_KEY), so start the local
// server with NODE_TLS_REJECT_UNAUTHORIZED=0. Local test only.
const { chromium } = require("playwright");
const { createClient } = require("@supabase/supabase-js");
const { createServerClient } = require("@supabase/ssr");
const https = require("node:https");
const fs = require("node:fs");
const crypto = require("node:crypto");
const ece = require("http_ece");

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL, ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, SVC = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!/^http:\/\/127\.0\.0\.1:/.test(URL_)) { console.error("Refusing: local database only."); process.exit(2); }
const BASE = process.env.BASE ?? "http://localhost:3202";
const sb = createClient(URL_, SVC, { auth: { persistSession: false } });
const yc = sb.schema("yi_connect"), dir = sb.schema("yi_directory");
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log(`${c ? "PASS" : "FAIL"}  ${m}`); };
const PW = "ri-local-test-only-9137";
const USERS = {
  nat: { email: "ri-pwa-nat@ri-local.test", name: "LOCAL National RI", roles: [["rural", "rural_admin", null]] },
  erode: { email: "ri-pwa-erode@ri-local.test", name: "LOCAL Erode RI Chair", roles: [["rural", "ri_chair", "Erode"]] },
};

async function cleanup() {
  await yc.from("ri_entrepreneurs").delete().eq("is_demo", false);
  const { data: list } = await sb.auth.admin.listUsers({ perPage: 1000 });
  for (const u of list.users.filter((u) => u.email.endsWith("@ri-local.test"))) {
    await yc.from("push_subscriptions").delete().eq("user_id", u.id);
    await dir.from("people").delete().eq("user_id", u.id);
    await sb.auth.admin.deleteUser(u.id);
  }
}
async function makeUsers() {
  for (const u of Object.values(USERS)) {
    const { data, error } = await sb.auth.admin.createUser({ email: u.email, password: PW, email_confirm: true });
    if (error) throw error;
    u.id = data.user.id;
    const { data: p } = await dir.from("people").insert({ user_id: u.id, full_name: u.name, email: u.email, is_active: true }).select("id").single();
    for (const [app, role, ch] of u.roles) await dir.from("role_assignments").insert({ person_id: p.id, app, role, yi_chapter: ch, is_active: true });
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
  // A fake push service on this Mac that records what the website sends (encrypted, like the real one).
  const got = [];
  const srv = https.createServer({ cert: fs.readFileSync(process.env.PUSH_CERT), key: fs.readFileSync(process.env.PUSH_KEY) }, (req, res) => { const b = []; req.on("data", (c) => b.push(c)); req.on("end", () => { got.push({ headers: req.headers, body: Buffer.concat(b) }); res.writeHead(201); res.end(); }); });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const ecdh = crypto.createECDH("prime256v1"); ecdh.generateKeys();
  const authSecret = crypto.randomBytes(16);
  await yc.from("push_subscriptions").insert({ user_id: USERS.nat.id, endpoint: `https://127.0.0.1:${srv.address().port}/push`, p256dh: ecdh.getPublicKey().toString("base64url"), auth: authSecret.toString("base64url") });

  const browser = await chromium.launch({ channel: "chromium" }); // new headless: supports notifications
  const phone = async (who) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    if (who) await ctx.addCookies(await cookiesFor(USERS[who].email));
    return ctx;
  };
  const seen = (loc, t = 30000) => loc.first().waitFor({ timeout: t }).then(() => true, () => false);

  // 1. Home-screen app details, no login needed
  { const r = await fetch(`${BASE}/rural/manifest.webmanifest`); const m = await r.json();
    ok(r.status === 200 && m.scope === "/rural" && m.start_url === "/rural" && m.display === "standalone" && m.short_name === "Yi RI", "app details load without login: name Yi RI, opens /rural, own window");
    const icons = await Promise.all(m.icons.map((i) => fetch(BASE + i.src).then((x) => x.status)));
    ok(icons.every((s) => s === 200) && m.icons.some((i) => i.sizes === "512x512"), `all ${icons.length} app icons load (incl. 512 px)`);
  }

  // 2. Signed-in Erode chair: app card, worker, alerts
  const ctx = await phone("erode");
  // Headless Chromium has no real push service, so stand one in: subscribe() returns a fake but
  // well-formed subscription. Everything after it (our button, Yi Connect's save step, the table) is real.
  await ctx.addInitScript(() => {
    if (!self.PushManager) return;
    let sub = null;
    const mk = () => ({ endpoint: "https://push.example.invalid/ri-test-" + Math.random().toString(36).slice(2), getKey: (n) => new Uint8Array(n === "auth" ? 16 : 65).fill(7).buffer, unsubscribe: async () => { sub = null; return true; }, toJSON() { return {}; } });
    PushManager.prototype.subscribe = async function () { sub = mk(); return sub; };
    PushManager.prototype.getSubscription = async function () { return sub; };
  });
  const p = await ctx.newPage();
  await ctx.grantPermissions(["notifications"], { origin: BASE });
  await p.goto(`${BASE}/rural/chapter`);
  await p.waitForTimeout(1000);
  const links = await p.evaluate(() => [...document.querySelectorAll("link[rel=manifest]")].map((l) => l.getAttribute("href")));
  // Browsers use the FIRST app-details link; the site-wide one may follow it.
  ok(links[0] === "/rural/manifest.webmanifest", `RI pages give Yi RI's app details first (links: ${links.join(", ")})`);
  ok(await seen(p.locator("[data-app-card]")), "signed-in chapter page shows the 'Yi RI on your phone' card");
  const swOk = await p.evaluate(async () => { const r = await Promise.race([navigator.serviceWorker.ready, new Promise((x) => setTimeout(() => x(null), 20000))]); return !!r?.active; });
  ok(swOk, "the offline worker is installed and running");
  await p.reload(); await seen(p.locator("[data-app-card]"));
  const cachedRural = await p.evaluate(async () => { let n = 0; for (const k of await caches.keys()) { const c = await caches.open(k); n += (await c.keys()).filter((r) => new URL(r.url).pathname.startsWith("/rural")).length; } return n; });
  ok(cachedRural === 0, "no RI page is kept in the phone's cache (names and incomes stay off the phone)");
  if (await seen(p.locator("[data-alerts-on]"), 15000)) {
    await p.click("[data-alerts-on]");
    const on = await seen(p.getByText("Alerts are on for this phone."), 20000);
    const { data: subs } = await yc.from("push_subscriptions").select("id").eq("user_id", USERS.erode.id).eq("is_active", true);
    ok(on && subs.length === 1, "Turn on alerts asks permission and saves this phone for alerts");
    if (on) { await p.click("[data-alerts-off]"); await seen(p.getByText("Alerts are off for this phone."));
      const { data: off } = await yc.from("push_subscriptions").select("id").eq("user_id", USERS.erode.id).eq("is_active", true);
      ok(off.length === 0, "Turn off stops alerts for this phone"); }
  } else ok(false, "Turn on alerts button shows");

  // 3. The worker shows an alert from a pushed message (simulated, as the push service would deliver it)
  const shown = true;
  const cdp = await ctx.newCDPSession(p);
  await cdp.send("ServiceWorker.enable");
  const regs = await new Promise((r) => cdp.once("ServiceWorker.workerRegistrationUpdated", (e) => r(e.registrations)));
  const reg = regs.find((x) => x.scopeURL.startsWith(BASE));
  await cdp.send("ServiceWorker.deliverPushMessage", { origin: BASE, registrationId: reg.registrationId, data: JSON.stringify({ title: "Yi RI: new sign-up", body: "Erode chapter signed up an entrepreneur. 3 signed up in Erode so far.", url: "/rural/chapter", tag: "ri-test" }) });
  await p.waitForTimeout(1500);
  const notes = await p.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => ({ t: n.title, b: n.body, u: n.data?.url })));
  ok(shown && notes.some((n) => n.t === "Yi RI: new sign-up" && n.u === "/rural/chapter"), "a pushed alert shows on the phone and opens /rural/chapter when tapped");

  // 4. No signal: bar shows, typed text survives a reload, cleared after saving
  await p.goto(`${BASE}/rural/new`);
  await p.fill("input[name=full_name]", "LOCAL Kept Name"); await p.fill("input[name=village]", "Kept Village");
  await ctx.setOffline(true);
  ok(await seen(p.locator("[data-offline]"), 5000), "no signal: a red bar tells them what is kept");
  await ctx.setOffline(false);
  await p.waitForTimeout(2500); // the worker reloads the page by itself when signal returns
  await p.goto(`${BASE}/rural/new`);
  ok((await p.inputValue("input[name=full_name]")) === "LOCAL Kept Name" && (await p.inputValue("input[name=village]")) === "Kept Village", "typed text comes back after the page reloads");
  await p.fill("input[name=phone]", "9811100051"); await p.selectOption("select[name=business_type]", "Other"); await p.check("input[name=consent]");
  got.length = 0;
  await p.click("form button.btn-primary"); await p.waitForURL("**/rural/e/**?new=1", { timeout: 30000 }).catch(() => {});
  ok(p.url().includes("?new=1"), "sign-up saves");
  const left = await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("ri-draft:")));
  ok(left.length === 0, "the kept text is wiped from the phone once saved");

  // 5. The sign-up sent national an alert: counts only
  for (let i = 0; i < 20 && !got.length; i++) await new Promise((r) => setTimeout(r, 500));
  ok(got.length === 1, "national's phone got exactly one alert for the new sign-up");
  if (got.length) {
    const text = ece.decrypt(got[0].body, { version: "aes128gcm", privateKey: ecdh, authSecret });
    const a = JSON.parse(text.toString());
    ok(/Erode chapter signed up an entrepreneur\. 1 signed up in Erode so far\./.test(a.body) && a.url.startsWith("/rural/chapter"), `alert text: "${a.body}"`);
    ok(!text.toString().includes("LOCAL Kept Name") && !text.toString().includes("9811100051"), "the alert carries no name and no phone number");
  }

  // 6. Demo: no app card for visitors
  { const c2 = await phone(); const q = await c2.newPage(); await q.goto(`${BASE}/rural/demo/national`);
    await seen(q.locator("[data-demo-banner]")); ok((await q.locator("[data-app-card]").count()) === 0, "open demo shows no install/alerts card"); await c2.close(); }

  await browser.close(); srv.close();
  await cleanup();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
