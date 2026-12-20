/**
 * Record a ~60s ÒjàDesk walkthrough with on-screen captions.
 * Voiceover is generated separately (see scripts/build-demo.mjs).
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = path.resolve("demo");
fs.mkdirSync(OUT_DIR, { recursive: true });

const url = process.env.DEMO_URL || "https://burnthechat.vercel.app";

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  recordVideo: { dir: OUT_DIR, size: { width: 1440, height: 900 } },
});
const page = await context.newPage();

async function waitQuiet(ms) {
  await page.waitForTimeout(ms);
}

async function ensureCaptionStyles() {
  await page.addStyleTag({
    content: `
      #oja-demo-caption {
        position: fixed;
        left: 50%;
        bottom: 7.25rem;
        transform: translateX(-50%);
        z-index: 99999;
        max-width: min(920px, 92vw);
        padding: 0.7rem 1.1rem;
        border-radius: 10px;
        background: rgba(42, 38, 34, 0.88);
        color: #f7f2ec;
        font: 500 1.05rem/1.35 Outfit, system-ui, sans-serif;
        letter-spacing: 0.01em;
        text-align: center;
        box-shadow: 0 10px 40px rgba(0,0,0,0.28);
        pointer-events: none;
        opacity: 0;
        transition: opacity 220ms ease;
      }
      #oja-demo-caption.is-on { opacity: 1; }
      #oja-demo-badge {
        position: fixed;
        top: 4.4rem;
        left: 1.25rem;
        z-index: 99999;
        padding: 0.35rem 0.7rem;
        border-radius: 999px;
        background: color-mix(in srgb, #e07a6a 85%, #2a2622);
        color: #fff;
        font: 600 0.75rem/1 Outfit, system-ui, sans-serif;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        pointer-events: none;
      }
    `,
  });
  await page.evaluate(() => {
    if (!document.getElementById("oja-demo-caption")) {
      const cap = document.createElement("div");
      cap.id = "oja-demo-caption";
      document.body.appendChild(cap);
    }
    if (!document.getElementById("oja-demo-badge")) {
      const badge = document.createElement("div");
      badge.id = "oja-demo-badge";
      badge.textContent = "ÒjàDesk · Demo";
      document.body.appendChild(badge);
    }
  });
}

async function caption(text, holdMs = 2200) {
  await page.evaluate((t) => {
    const el = document.getElementById("oja-demo-caption");
    if (!el) return;
    el.textContent = t;
    el.classList.add("is-on");
  }, text);
  await waitQuiet(holdMs);
}

async function clickChip(label) {
  const chip = page.getByRole("button", { name: label, exact: true }).first();
  await chip.waitFor({ state: "visible", timeout: 10000 });
  await chip.click();
}

async function clickVisible(nameRe, timeout = 8000) {
  const btn = page.getByRole("button", { name: nameRe }).first();
  await btn.waitFor({ state: "visible", timeout });
  await btn.click();
}

try {
  await page.goto(url, { waitUntil: "networkidle", timeout: 90000 });
  await page.evaluate(() => {
    try {
      localStorage.removeItem("ojadesk.shop.v1");
    } catch {
      /* ignore */
    }
  });
  await page.reload({ waitUntil: "networkidle" });
  await ensureCaptionStyles();

  await page.getByText("ÒjàDesk").first().waitFor({ timeout: 20000 });

  // Prefer strong trader + Demo on
  const trader = page.getByLabel("Trader profile");
  if (await trader.count()) {
    await trader.selectOption("strong").catch(() => {});
  }
  const demo = page.getByRole("checkbox", { name: /demo/i });
  if (await demo.count()) {
    const checked = await demo.isChecked();
    if (!checked) await demo.check();
  }

  await caption("ÒjàDesk — every sale builds your credit.", 3200);
  await waitQuiet(800);

  await caption("Ask once. Get the credit screen — not a wall of text.", 2800);
  await page.getByRole("heading", { level: 1 }).waitFor({ timeout: 15000 });
  await waitQuiet(2800);
  await caption("Score, Need list, and caps — all from the credit engine.", 3200);

  await caption("Record a sale in plain language.", 2200);
  await clickChip("Record a sale");
  await waitQuiet(2800);
  await caption("AI writes the invoice. Code re-checks every naira.", 3000);

  const markPaid = page.getByRole("button", { name: "Mark paid" });
  if (await markPaid.count()) {
    await caption("Mark paid — it counts toward credit.", 1800);
    await markPaid.click();
    await waitQuiet(3200);
  }

  await caption("Simulate a working-capital advance.", 2200);
  await clickChip("Simulate advance");
  await waitQuiet(2600);

  const slider = page.locator('input[type="range"]').first();
  if (await slider.count()) {
    await caption("Drag the slider — meters update with zero extra model calls.", 2400);
    await slider.evaluate((el) => {
      el.value = String(Math.max(1, Math.floor(Number(el.max) * 0.55)));
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await waitQuiet(1600);
    await slider.evaluate((el) => {
      el.value = String(el.max);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await waitQuiet(1800);
  }

  const requestBtn = page.getByRole("button", { name: /Request \d+/i }).first();
  if (await requestBtn.count()) {
    await caption("Request the amount on the slider.", 1800);
    await requestBtn.click();
    await waitQuiet(3000);
  } else {
    await clickChip("Confirm");
    await waitQuiet(2800);
  }

  await caption("Lender note — every digit checked by code.", 2800);
  const prepare = page.getByRole("button", { name: /Prepare advance/i });
  if (await prepare.count()) {
    await prepare.click();
    await waitQuiet(2000);
    await caption("Advance packet ready — demo settlement rail.", 2200);
  }

  await caption("Tap cheat. Watch the rules fail closed.", 2200);
  await clickChip("Try to cheat");
  await waitQuiet(3400);

  await caption("Built with OpenUI. Tag @openuidev · #BurnTheChat", 3600);
  await waitQuiet(800);
} finally {
  const video = page.video();
  await context.close();
  await browser.close();
  if (video) {
    const raw = await video.path();
    const dest = path.join(OUT_DIR, "ojadesk-demo.webm");
    if (fs.existsSync(dest)) fs.unlinkSync(dest);
    fs.renameSync(raw, dest);
    console.log(`Wrote ${dest}`);
  }
}
