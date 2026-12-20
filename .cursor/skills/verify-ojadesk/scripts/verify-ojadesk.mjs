#!/usr/bin/env node
/**
 * Playwright helper for verify-ojadesk.
 * Usage:
 *   node .cursor/skills/verify-ojadesk/scripts/verify-ojadesk.mjs doctor
 *   node .cursor/skills/verify-ojadesk/scripts/verify-ojadesk.mjs reset
 *   node .cursor/skills/verify-ojadesk/scripts/verify-ojadesk.mjs click-chip "How's my shop?"
 *   node .cursor/skills/verify-ojadesk/scripts/verify-ojadesk.mjs click-button "Mark paid"
 *   node .cursor/skills/verify-ojadesk/scripts/verify-ojadesk.mjs select-trader strong
 *   node .cursor/skills/verify-ojadesk/scripts/verify-ojadesk.mjs wait-text "Mama Bisi"
 *   node .cursor/skills/verify-ojadesk/scripts/verify-ojadesk.mjs snapshot artifacts/desk/aria.txt
 *   node .cursor/skills/verify-ojadesk/scripts/verify-ojadesk.mjs screenshot artifacts/desk/screen.png
 *   node .cursor/skills/verify-ojadesk/scripts/verify-ojadesk.mjs drive-desk
 *
 * Env:
 *   OJADESK_URL (default http://127.0.0.1:3010)
 *   OJADESK_PROFILE (Playwright profile dir; default .cursor/skills/verify-ojadesk/.profile)
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SKILL_ROOT = path.resolve(__dirname, "..");
const REPO_ROOT = path.resolve(SKILL_ROOT, "../../..");
const URL = process.env.OJADESK_URL || "http://127.0.0.1:3010";
const PROFILE = process.env.OJADESK_PROFILE || path.join(SKILL_ROOT, ".profile");
const STATE = path.join(PROFILE, "browser.json");

function absEvidence(p) {
  return path.isAbsolute(p) ? p : path.resolve(REPO_ROOT, p);
}

async function withPage(fn) {
  fs.mkdirSync(PROFILE, { recursive: true });
  const browser = await chromium.launchPersistentContext(PROFILE, {
    headless: true,
    viewport: { width: 1280, height: 800 },
  });
  try {
    const page = browser.pages()[0] || (await browser.newPage());
    await fn(page);
  } finally {
    await browser.close();
  }
}

async function ensureApp(page) {
  await page.goto(URL, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.getByText("ÒjàDesk").first().waitFor({ timeout: 30000 });
  // Wait for golden desk stream to settle
  await page.waitForTimeout(1200);
}

async function seedSession(page, traderId = "strong") {
  await page.goto(URL, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.evaluate((id) => {
    const session = {
      traderId: id,
      demoMode: true,
      extraSales: [],
      lastInvoice: null,
      lastAdvanceAmount: 25,
    };
    localStorage.setItem("ojadesk.shop.v1", JSON.stringify(session));
  }, traderId);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByText("ÒjàDesk").first().waitFor({ timeout: 30000 });
  await page.waitForTimeout(1800);
}

async function resetSession(page) {
  await seedSession(page, "strong");
}

async function doctor() {
  const res = await fetch(URL, { redirect: "follow" });
  if (!res.ok) {
    console.error(`doctor FAIL: ${URL} → HTTP ${res.status}`);
    process.exit(1);
  }
  const html = await res.text();
  if (!/ÒjàDesk|Ojadesk|ojadesk/i.test(html)) {
    console.error(`doctor FAIL: page at ${URL} does not look like ÒjàDesk`);
    process.exit(1);
  }
  console.log(
    JSON.stringify(
      {
        ok: true,
        url: URL,
        profile: PROFILE,
        storageKey: "ojadesk.shop.v1",
        note: "Use Demo mode so /api/desk streams golden Lang without THESYS_API_KEY",
      },
      null,
      2,
    ),
  );
}

async function driveDesk() {
  const outDir = absEvidence("artifacts/verify-ojadesk/desk");
  fs.mkdirSync(outDir, { recursive: true });
  await withPage(async (page) => {
    await seedSession(page, "strong");
    await page.getByRole("heading", { level: 1 }).waitFor({ timeout: 15000 });
    await page.waitForTimeout(800);
    const body = await page.locator("body").innerText();
    fs.writeFileSync(path.join(outDir, "body.txt"), body, "utf8");
    await page.screenshot({ path: path.join(outDir, "screen.png"), fullPage: true });
    const aria = await page.locator("body").ariaSnapshot();
    fs.writeFileSync(path.join(outDir, "aria.txt"), aria, "utf8");
    const ok =
      /Mama Bisi|credit|Score|Need|advance/i.test(body) &&
      /ÒjàDesk/.test(body);
    if (!ok) {
      console.error("drive-desk FAIL: desk content missing expected credit signals");
      process.exit(1);
    }
    console.log(
      JSON.stringify(
        {
          ok: true,
          feature: "credit-desk",
          evidence: {
            body: path.join(outDir, "body.txt"),
            screenshot: path.join(outDir, "screen.png"),
            aria: path.join(outDir, "aria.txt"),
          },
        },
        null,
        2,
      ),
    );
  });
}

const [cmd, ...args] = process.argv.slice(2);

switch (cmd) {
  case "doctor":
    await doctor();
    break;
  case "reset":
    await withPage(async (page) => {
      await resetSession(page);
      console.log("reset ok");
    });
    break;
  case "select-trader":
    await withPage(async (page) => {
      // Settings <details> hides the select — seed via localStorage instead.
      await seedSession(page, args[0] || "strong");
      console.log(`trader=${args[0] || "strong"}`);
    });
    break;
  case "click-chip":
    await withPage(async (page) => {
      await ensureApp(page);
      await page.getByRole("button", { name: args[0], exact: true }).click();
      await page.waitForTimeout(2200);
      console.log(`clicked chip: ${args[0]}`);
    });
    break;
  case "click-button":
    await withPage(async (page) => {
      await ensureApp(page);
      await page.getByRole("button", { name: args[0] }).first().click();
      await page.waitForTimeout(2200);
      console.log(`clicked button: ${args[0]}`);
    });
    break;
  case "wait-text":
    await withPage(async (page) => {
      await ensureApp(page);
      await page.getByText(args[0]).first().waitFor({ timeout: 15000 });
      console.log(`found: ${args[0]}`);
    });
    break;
  case "screenshot": {
    const dest = absEvidence(args[0] || "artifacts/verify-ojadesk/screen.png");
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    await withPage(async (page) => {
      await ensureApp(page);
      await page.screenshot({ path: dest, fullPage: true });
      console.log(dest);
    });
    break;
  }
  case "snapshot": {
    const dest = absEvidence(args[0] || "artifacts/verify-ojadesk/aria.txt");
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    await withPage(async (page) => {
      await ensureApp(page);
      const aria = await page.locator("body").ariaSnapshot();
      fs.writeFileSync(dest, aria, "utf8");
      console.log(dest);
    });
    break;
  }
  case "drive-desk":
    await driveDesk();
    break;
  default:
    console.error(`Unknown command: ${cmd}`);
    process.exit(2);
}
