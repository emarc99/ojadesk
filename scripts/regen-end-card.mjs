import { chromium } from "playwright";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const html = path.join(root, "scripts", "demo-cards.html").replace(/\\/g, "/");
await page.goto(`file:///${html}?card=end`, { waitUntil: "networkidle" });
await page.waitForTimeout(500);
await page.screenshot({ path: path.join(root, "demo", "build", "end.png"), type: "png" });
await browser.close();
console.log("end.png ok");
