/* eslint-disable @typescript-eslint/no-require-imports */
// Health Card smart form: phone click-through on the DEMO page (/health-card/demo).
// The demo never sends anything; as a second guard this script aborts every request to
// /health-card/api/* and every non-GET request, and fails if any was attempted.
// Run (dev server already up on BASE, default http://localhost:3217):
//   NODE_PATH=<folder with playwright> node tests/health-card/demo-e2e.cjs
// Chromium only (WebKit's request blocking is not reliable for this).
const { chromium } = require("playwright");
const { mkdirSync } = require("node:fs");
const { join } = require("node:path");

const BASE = process.env.BASE ?? "http://localhost:3217";
const OUT = process.env.SHOTS ?? join(__dirname, "..", "..", "screenshots");
mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log(`${c ? "PASS" : "FAIL"}  ${m}`); };
const blocked = [];

(async () => {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await ctx.route("**/*", (route) => {
    const r = route.request();
    if (r.url().includes("/health-card/api/") || r.method() !== "GET") {
      blocked.push(`${r.method()} ${r.url()}`);
      return route.abort();
    }
    return route.continue();
  });
  const page = await ctx.newPage();

  async function fresh() {
    await page.goto(`${BASE}/health-card/demo`, { waitUntil: "networkidle" });
    await page.evaluate(() => { localStorage.clear(); return true; });
    await page.reload({ waitUntil: "networkidle" });
  }
  const q = (no) => page.locator(`[data-q="${no}"]`).first();
  const pick = async (no, words) => { await q(no).getByRole("radio", { name: words, exact: true }).click(); };
  const type = async (no, text) => { await q(no).locator("input, textarea").fill(text); };
  // questions shown in the form body (the "You" card holds 1, 2, 4, 6, 7 and is closed)
  const shown = () => page.$$eval("[data-q]", (els) => els.map((e) => Number(e.getAttribute("data-q"))));
  const shot = (name, full = true) => page.screenshot({ path: join(OUT, `${name}.png`), fullPage: full });

  // 1. Start
  await fresh();
  ok((await shown()).join() === "5,9,10", `start shows only date, partner, vertical (got ${await shown()})`);
  ok(await page.getByText("Demo Member").isVisible(), "details card is pre-filled from the profile");
  await shot("01-start");

  // 2. Health
  await pick(10, "Health");
  await pick(69, "Mental Wellness & Life Skills Training ( Action CMP)");
  await pick(70, "Action");
  await pick(12, "Membership");
  await pick(52, "No");
  ok((await shown()).join() === "5,9,10,69,70,12,26,51,52,25,31,32", `Health path questions (got ${await shown()})`);
  await page.getByTestId("duplicate").waitFor({ timeout: 5000 }).catch(() => {});
  ok(await page.getByTestId("duplicate").isVisible(), "duplicate warning shows for Erode + Health + today");
  await shot("02-health-path");
  await page.getByTestId("duplicate").screenshot({ path: join(OUT, "03-duplicate-warning.png") });
  await type(26, "18");
  await type(25, "Mental wellness session for members with a counsellor from Erode GH.");
  await page.getByTestId("file").click();
  await page.waitForTimeout(400);
  ok(!(await page.getByTestId("filed").isVisible().catch(() => false)), "duplicate not acknowledged: card is NOT filed yet");
  await page.getByRole("button", { name: /Still file/ }).click();
  await page.getByTestId("file").click();
  await page.getByTestId("filed").waitFor({ timeout: 5000 });
  ok(await page.getByTestId("filed").isVisible(), "after 'Still file' the card files (demo: on this phone only)");
  await shot("04-health-filed");

  // 3. Climate Change (water)
  await fresh();
  await pick(10, "Climate Change");
  await pick(67, "Water Warriors Initiative( Action CMP)");
  await pick(70, "Action");
  await pick(12, "Thalir");
  ok((await shown()).join() === "5,9,10,67,38,21,70,12,73,27,25,31,32", `Climate water path questions (got ${await shown()})`);
  ok(!(await shown()).includes(20), "water volume asked once (20 and 21 merged)");
  await shot("05-climate-water-path");
  await pick(67, "Afforestation Drives( Action CMP)");
  ok((await shown()).join() === "5,9,10,67,37,19,70,12,73,27,25,31,32", `Climate afforestation path (got ${await shown()})`);

  // 4. Thalir
  await fresh();
  await pick(10, "Thalir");
  await pick(39, "Acquisitions");
  await pick(41, "No");
  ok((await shown()).join() === "5,9,10,39,34,54,40,41,42,25,31,32", `Thalir acquisitions path (got ${await shown()})`);
  await shot("06-thalir-acquisitions-path");
  await pick(39, "Young Indians Parliament");
  await pick(43, "City");
  ok((await shown()).join() === "5,9,10,39,43,78,44,45,46,47,48,49,50,31,32", `Thalir YIP path, no loop (got ${await shown()})`);
  await shot("07-thalir-yip-path");

  // 5. Sports
  await fresh();
  await pick(10, "Sports");
  await pick(55, "Rural Initiatives");
  await pick(57, "Sports Competition");
  await pick(52, "Yes");
  ok((await shown()).join() === "5,9,10,55,60,56,57,59,58,26,51,52,53,25,31,32", `Sports path (got ${await shown()})`);
  ok(!(await shown()).includes(12), "stakeholder asked once (12/55/61 merged)");
  await shot("08-sports-path");

  // 6. Validation: blanks are marked, nothing is filed
  await fresh();
  await pick(10, "SIG");
  await pick(52, "No");
  await page.getByTestId("file").click();
  await page.waitForTimeout(300);
  ok((await page.locator(".hc-err").count()) >= 2, "missing answers are marked in red");
  await shot("09-validation");

  // 7. Offline: the card is kept on the phone, "not sent yet" in red, sent when back online
  await type(71, "9");
  await type(25, "SIG members met the district collector on the river clean-up plan.");
  await ctx.setOffline(true);
  await page.getByTestId("file").click();
  await page.getByTestId("not-sent").waitFor({ timeout: 5000 });
  ok(await page.getByTestId("not-sent").isVisible(), "offline: 'Not sent yet' screen");
  ok(await page.getByTestId("unsent").isVisible(), "offline: red 'NOT SENT yet' banner");
  const color = await page.getByTestId("unsent").evaluate((el) => getComputedStyle(el).borderColor);
  ok(/192, 38, 45/.test(color), `banner is red (${color})`);
  const queued = await page.evaluate(() => JSON.parse(localStorage.getItem("yi-hc-demo-queue-v1") || "[]").length);
  ok(queued === 1, "the card is saved in the phone's storage");
  await shot("10-offline-not-sent");
  await ctx.setOffline(false);
  await page.getByTestId("unsent").waitFor({ state: "detached", timeout: 10000 }).catch(() => {});
  ok(!(await page.getByTestId("unsent").isVisible().catch(() => false)), "back online: the card sends by itself and the red banner goes");
  await shot("11-back-online-sent");

  // 9. "Please explain" checks: warnings, never blocking
  await fresh();
  await pick(10, "Membership Engagement");
  await pick(52, "No");
  await type(26, "1500");
  await type(25, "About 150 members joined the city walk.");
  await page.getByTestId("warn-big_number").waitFor({ timeout: 5000 });
  ok(await page.getByTestId("warn-big_number").isVisible(), "big number (1,500) asks how it was counted");
  ok(await page.getByTestId("warn-wrong_box").isVisible(), "wrong box: 1,500 members, and the description says 150");
  ok(/Please explain/.test(await page.getByTestId("warn-big_number").innerText()), "plain wording: 'Please explain'");
  ok(!/error/i.test(await page.getByTestId("warn-big_number").innerText()), "never says 'error'");
  await page.getByTestId("warn-big_number").getByRole("radio", { name: /^Reach/ }).click();
  ok(await page.locator("#hc-reach").isVisible(), "reach gets its own box");
  await page.locator("#hc-note-big_number").fill("Count from the walk's registration desk.");
  await page.getByTestId("warn-big_number").screenshot({ path: join(OUT, "12-check-big-number.png") });
  await page.getByTestId("warn-wrong_box").screenshot({ path: join(OUT, "13-check-wrong-box.png") });
  await page.getByTestId("file").click();
  await page.waitForTimeout(400);
  ok(!(await page.getByTestId("filed").isVisible().catch(() => false)), "first tap shows the notes, does not file yet");
  await page.getByTestId("file").click();
  await page.getByTestId("filed").waitFor({ timeout: 5000 });
  ok(await page.getByTestId("filed").isVisible(), "second tap files anyway: the checks never block");

  // repeat: the same post link used again on another date
  await page.getByRole("button", { name: "File another card" }).click();
  await pick(10, "SIG");
  await pick(52, "No");
  await type(71, "8");
  await type(25, "SIG meet on water");
  await type(31, "https://www.instagram.com/p/DEMO123/");
  await page.getByTestId("file").click();
  await page.getByTestId("filed").waitFor({ timeout: 5000 });
  await page.getByRole("button", { name: "File another card" }).click();
  await q(5).locator("input").fill("2026-12-10");
  await pick(10, "SIG");
  await pick(52, "No");
  await type(71, "8");
  await type(25, "Our monthly newsletter to members");
  await type(31, "https://www.instagram.com/p/DEMO123/?igsh=xyz");
  await page.getByTestId("warn-repeat").waitFor({ timeout: 5000 }).catch(() => {});
  ok(await page.getByTestId("warn-repeat").isVisible(), "repeat: the same post link on another date asks 'Filed already?'");
  ok(/new readers or the same readers/i.test(await page.getByTestId("warn-repeat").innerText()), "newsletter: asks new or same readers");
  await page.getByTestId("warn-repeat").screenshot({ path: join(OUT, "14-check-repeat.png") });
  await page.getByRole("button", { name: "Yes, different activity" }).click();
  await page.getByTestId("file").click();
  await page.getByTestId("filed").waitFor({ timeout: 5000 });
  ok(await page.getByTestId("filed").isVisible(), "'Yes, different activity' then file: filed");

  // 8. Half-filled card survives closing the page
  await fresh();
  await pick(10, "Road Safety");
  await page.reload({ waitUntil: "networkidle" });
  await q(66).waitFor({ timeout: 5000 }).catch(() => {}); // restored after the page wakes up
  ok((await shown()).includes(66), "half-filled card is still there after reopening the page");

  ok(blocked.length === 0, `no request tried to save anything (${blocked.length} blocked${blocked.length ? ": " + blocked.join(", ") : ""})`);
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed · screenshots in ${OUT}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
