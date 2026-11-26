#!/usr/bin/env node
/**
 * Two-browser Puzzle Hold'em smoke test.
 *
 * Prereqs:
 *   1. Local replica with gh_backend deployed (`dfx start`, `dfx deploy gh_backend --network local`).
 *   2. A static export built against that local replica, served at BASE_URL
 *      (localhost is treated as a local IC network, so each browser context gets
 *      its own Ed25519 play identity).
 *   3. Chrome/Chromium (set CHROME_PATH if it is not the macOS default).
 *
 * The test creates a FREE table (buy-in 0), has a second browser context join,
 * deals a hand and makes four hole picks. It fails if the four picks do not
 * complete. Screenshot: /tmp/puzzle-poker-e2e.png.
 */
import puppeteer from "puppeteer-core";

const CHROME =
  process.env.CHROME_PATH ||
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const BASE =
  process.env.BASE_URL ||
  "http://127.0.0.1:8899/arcade/puzzle-poker/onchain/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function clickText(page, text) {
  for (let i = 0; i < 20; i++) {
    const ok = await page.evaluate((t) => {
      const el = [...document.querySelectorAll("button, a")].find(
        (n) => (n.textContent || "").trim() === t && !n.disabled,
      );
      if (!el) return false;
      el.click();
      return true;
    }, text);
    if (ok) return true;
    await sleep(500);
  }
  return false;
}

async function clickOffer(page) {
  return page.evaluate(() => {
    const el = [...document.querySelectorAll("button")].find(
      (n) => !n.disabled && /[♣♦♥♠]/.test(n.textContent || ""),
    );
    if (!el) return false;
    el.click();
    return true;
  });
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
});
try {
  const c1 = await browser.createBrowserContext();
  const c2 = await browser.createBrowserContext();
  const p1 = await c1.newPage();
  const p2 = await c2.newPage();
  await p1.setViewport({ width: 1280, height: 900 });
  await p2.setViewport({ width: 1280, height: 900 });

  await p1.goto(BASE, { waitUntil: "domcontentloaded", timeout: 30000 });
  await sleep(3500);
  if (!(await clickText(p1, "Sign in"))) throw new Error("player 1 sign-in failed");
  await sleep(1500);

  const buyInSet = await p1.evaluate(() => {
    const input = document.querySelector('input[aria-label="Buy-in ICP per player"]');
    if (!input) return false;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setter.call(input, "0");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  });
  if (!buyInSet) throw new Error("buy-in input not found");
  await sleep(400);
  if (!(await clickText(p1, "Create table"))) throw new Error("create table failed");
  await p1.waitForFunction(() => location.search.includes("table="), { timeout: 20000 });
  const tableUrl = p1.url();
  const tableId = new URL(tableUrl).searchParams.get("table");
  console.log("table:", tableId);

  await p2.goto(tableUrl, { waitUntil: "domcontentloaded", timeout: 30000 });
  await sleep(3500);
  if (!(await clickText(p2, "Sign in"))) throw new Error("player 2 sign-in failed");
  await sleep(1500);
  if (!(await clickText(p2, "Join table"))) throw new Error("player 2 join failed");
  await sleep(2500);
  if (!(await clickText(p1, "Deal hand"))) throw new Error("deal hand failed");
  await sleep(2500);

  let picks = 0;
  for (let i = 0; i < 12 && picks < 4; i++) {
    if ((await clickOffer(p1)) || (await clickOffer(p2))) {
      picks += 1;
      console.log("pick", picks);
      await sleep(2200);
    } else {
      await sleep(1200);
    }
  }
  await p1.screenshot({ path: "/tmp/puzzle-poker-e2e.png" });
  if (picks < 4) throw new Error(`only ${picks}/4 picks completed`);
  console.log("ok: table, join, deal and four picks");
} finally {
  await browser.close();
}
