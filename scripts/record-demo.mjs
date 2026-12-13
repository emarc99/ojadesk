import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = path.resolve("demo");
fs.mkdirSync(OUT_DIR, { recursive: true });

const url = process.env.DEMO_URL || "https://burnthechat.vercel.app";

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  recordVideo: { dir: OUT_DIR, size: { width: 1440, height: 900 } },
});
const page = await context.newPage();

async function waitQuiet(ms = 1800) {
  await page.waitForTimeout(ms);
}

async function clickChip(label) {
  const chip = page.getByRole("button", { name: label, exact: true }).first();
  await chip.click();
  await waitQuiet(2500);
}

try {
  await page.goto(url, { waitUntil: "networkidle", timeout: 60000 });
  await waitQuiet(3500);

  // Desk already loading; ensure golden mode visible
  await page.getByText("ÒjàDesk").first().waitFor({ timeout: 15000 });
  await waitQuiet(2000);

  await clickChip("Log a sale");
  const markPaid = page.getByRole("button", { name: "Mark paid" });
  if (await markPaid.count()) {
    await markPaid.click();
    await waitQuiet(2500);
  }

  await clickChip("Run advance");
  const slider = page.locator('input[type="range"]').first();
  if (await slider.count()) {
    await slider.evaluate((el) => {
      el.value = "15";
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await waitQuiet(1500);
    await slider.evaluate((el) => {
      el.value = "25";
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await waitQuiet(1500);
  }

  const requestBtn = page.getByRole("button", { name: /Request/i }).first();
  if (await requestBtn.count()) {
    await requestBtn.click();
    await waitQuiet(2500);
  } else {
    await clickChip("Confirm");
  }

  const prepare = page.getByRole("button", { name: /Prepare advance/i });
  if (await prepare.count()) {
    await prepare.click();
    await waitQuiet(1500);
  }

  await clickChip("Break rules");
  await waitQuiet(3000);

  await clickChip("Shop signal");
  await waitQuiet(2500);
} finally {
  const video = page.video();
  await context.close();
  await browser.close();
  if (video) {
    const raw = await video.path();
    const dest = path.join(OUT_DIR, "ojadesk-demo.webm");
    fs.renameSync(raw, dest);
    console.log(`Wrote ${dest}`);
  }
}
