/**
 * Build a voiced ÒjàDesk demo:
 * - edge-tts per beat
 * - Playwright capture with captions + waits matching each VO clip
 * - ffmpeg → ojadesk-demo.mp4
 */
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const demoDir = path.join(root, "demo");
const voDir = path.join(demoDir, "vo");
fs.mkdirSync(voDir, { recursive: true });

const url = process.env.DEMO_URL || "https://burnthechat.vercel.app";
const voice = process.env.DEMO_VOICE || "en-US-AndrewNeural";

const FFMPEG =
  process.env.FFMPEG ||
  [
    path.join(
      process.env.LOCALAPPDATA || "",
      "Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.1-full_build/bin/ffmpeg.exe",
    ),
    "ffmpeg",
  ].find((p) => p === "ffmpeg" || fs.existsSync(p));

/** @type {{ id: string, say: string, caption: string, act?: string }[]} */
const BEATS = [
  {
    id: "01-intro",
    say: "Oh-jah Desk. Every sale builds your credit.",
    caption: "ÒjàDesk — every sale builds your credit.",
    act: "idle",
  },
  {
    id: "02-ask",
    say: "Ask once. Get the credit screen — not a wall of text.",
    caption: "Ask once. Get the screen — not a text wall.",
    act: "shop",
  },
  {
    id: "03-score",
    say: "Score, need list, and caps — all from the credit engine.",
    caption: "Score + Need list from the credit engine.",
    act: "idle",
  },
  {
    id: "04-sale",
    say: "Record a sale in plain language. Two bags of rice.",
    caption: "Record a sale in plain language.",
    act: "sale",
  },
  {
    id: "05-verify",
    say: "A-I writes the invoice. Code re-checks every amount.",
    caption: "AI writes the invoice. Code re-checks every naira.",
    act: "idle",
  },
  {
    id: "06-paid",
    say: "Mark paid. It counts toward your credit.",
    caption: "Mark paid — it counts toward credit.",
    act: "paid",
  },
  {
    id: "07-sim",
    say: "Now simulate a working-capital advance.",
    caption: "Simulate a working-capital advance.",
    act: "sim",
  },
  {
    id: "08-slider",
    say: "Drag the slider. Meters update with zero extra model calls.",
    caption: "Slider updates from code — zero extra model calls.",
    act: "slider",
  },
  {
    id: "09-request",
    say: "Request the amount on the slider.",
    caption: "Request the amount on the slider.",
    act: "request",
  },
  {
    id: "10-audit",
    say: "Lender note. Every digit checked by code.",
    caption: "Lender note — every digit checked by code.",
    act: "prepare",
  },
  {
    id: "11-cheat",
    say: "Tap cheat. Watch the rules fail closed.",
    caption: "Tap cheat. Watch the rules fail closed.",
    act: "cheat",
  },
  {
    id: "12-end",
    say: "Built with Open U-I. Tag Open U-I Dev. Burn the Chat.",
    caption: "Built with OpenUI · @openuidev · #BurnTheChat",
    act: "idle",
  },
];

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      stdio: "inherit",
      shell: false,
      cwd: root,
      ...opts,
    });
    child.on("exit", (code) =>
      code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`)),
    );
  });
}

function runShell(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      stdio: "inherit",
      shell: true,
      cwd: root,
      ...opts,
    });
    child.on("exit", (code) =>
      code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`)),
    );
  });
}

function probeDuration(file) {
  return new Promise((resolve, reject) => {
    const probe = String(FFMPEG).replace(/ffmpeg(\.exe)?$/i, "ffprobe$1");
    const child = spawn(
      probe,
      [
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        file,
      ],
      { shell: false },
    );
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", () => {});
    child.on("exit", (code) => {
      if (code !== 0) return reject(new Error(`ffprobe failed on ${file}`));
      resolve(Math.max(0.4, Number(out.trim()) || 1));
    });
  });
}

console.log("1/3 Synthesizing voiceover beats…");
const durations = [];
for (const beat of BEATS) {
  const wav = path.join(voDir, `${beat.id}.wav`);
  const out = path.join(voDir, `${beat.id}.mp3`);
  // Offline Windows SAPI (edge-tts is flaky / rate-limited from some networks)
  const ps = `
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.Rate = 1
$s.Volume = 100
$s.SetOutputToWaveFile('${wav.replace(/'/g, "''")}')
$s.Speak([string]@'
${beat.say.replace(/'/g, "''")}
'@)
$s.Dispose()
`;
  const psFile = path.join(voDir, `${beat.id}.ps1`);
  fs.writeFileSync(psFile, ps, "utf8");
  await run("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", psFile]);
  await run(FFMPEG, ["-y", "-i", wav, "-codec:a", "libmp3lame", "-qscale:a", "3", out]);
  const sec = await probeDuration(out);
  durations.push(sec);
  console.log(`  ${beat.id}: ${sec.toFixed(2)}s`);
}

const listFile = path.join(voDir, "concat.txt");
fs.writeFileSync(
  listFile,
  BEATS.map((b) => `file '${path.join(voDir, `${b.id}.mp3`).replace(/\\/g, "/")}'`).join("\n"),
);
const voMp3 = path.join(demoDir, "ojadesk-demo-vo.mp3");
await run(FFMPEG, ["-y", "-f", "concat", "-safe", "0", "-i", listFile, "-c", "copy", voMp3]);

console.log("2/3 Recording screen with synced captions…");
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  recordVideo: { dir: demoDir, size: { width: 1440, height: 900 } },
});
const page = await context.newPage();

async function waitQuiet(ms) {
  await page.waitForTimeout(ms);
}

async function ensureChrome() {
  await page.addStyleTag({
    content: `
      #oja-demo-caption {
        position: fixed; left: 50%; bottom: 1.25rem; transform: translateX(-50%);
        z-index: 99999; max-width: min(920px, 92vw); padding: 0.75rem 1.15rem;
        border-radius: 10px; background: rgba(42, 38, 34, 0.9); color: #f7f2ec;
        font: 500 1.08rem/1.35 Outfit, system-ui, sans-serif; text-align: center;
        box-shadow: 0 12px 40px rgba(0,0,0,0.3); pointer-events: none;
        opacity: 0; transition: opacity 180ms ease;
      }
      #oja-demo-caption.is-on { opacity: 1; }
      #oja-demo-badge {
        position: fixed; top: 1rem; left: 1rem; z-index: 99999;
        padding: 0.35rem 0.75rem; border-radius: 999px;
        background: #c45d4e; color: #fff;
        font: 600 0.72rem/1 Outfit, system-ui, sans-serif;
        letter-spacing: 0.05em; text-transform: uppercase; pointer-events: none;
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

async function showCaption(text) {
  await page.evaluate((t) => {
    const el = document.getElementById("oja-demo-caption");
    if (!el) return;
    el.textContent = t;
    el.classList.add("is-on");
  }, text);
}

async function clickChip(label) {
  const chip = page.getByRole("button", { name: label, exact: true }).first();
  await chip.waitFor({ state: "visible", timeout: 12000 });
  await chip.click();
}

await page.goto(url, { waitUntil: "networkidle", timeout: 90000 });
await page.evaluate(() => {
  try {
    localStorage.removeItem("ojadesk.shop.v1");
  } catch {
    /* ignore */
  }
});
await page.reload({ waitUntil: "networkidle" });
await ensureChrome();
await page.getByText("ÒjàDesk").first().waitFor({ timeout: 20000 });

const trader = page.getByLabel("Trader profile");
if (await trader.count()) await trader.selectOption("strong").catch(() => {});
const demoToggle = page.getByRole("checkbox", { name: /demo/i });
if ((await demoToggle.count()) && !(await demoToggle.isChecked())) {
  await demoToggle.check();
}

// Lead-in so the desk paints before VO starts
await waitQuiet(1200);

for (let i = 0; i < BEATS.length; i++) {
  const beat = BEATS[i];
  const hold = Math.ceil(durations[i] * 1000) + 350;
  await showCaption(beat.caption);

  switch (beat.act) {
    case "shop":
      await clickChip("How's my shop?");
      break;
    case "sale":
      await clickChip("Record a sale");
      break;
    case "paid": {
      const markPaid = page.getByRole("button", { name: "Mark paid" });
      if (await markPaid.count()) await markPaid.click();
      break;
    }
    case "sim":
      await clickChip("Simulate advance");
      break;
    case "slider": {
      const slider = page.locator('input[type="range"]').first();
      if (await slider.count()) {
        await slider.evaluate((el) => {
          const max = Number(el.max) || 25;
          el.value = String(Math.max(1, Math.floor(max * 0.55)));
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));
        });
        await waitQuiet(700);
        await slider.evaluate((el) => {
          el.value = String(el.max || 25);
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));
        });
      }
      break;
    }
    case "request": {
      const requestBtn = page.getByRole("button", { name: /Request \d+/i }).first();
      if (await requestBtn.count()) await requestBtn.click();
      else await clickChip("Confirm");
      break;
    }
    case "prepare": {
      const prepare = page.getByRole("button", { name: /Prepare advance/i });
      if (await prepare.count()) await prepare.click();
      break;
    }
    case "cheat":
      await clickChip("Try to cheat");
      break;
    default:
      break;
  }

  await waitQuiet(hold);
}

const video = page.video();
await context.close();
await browser.close();

const webm = path.join(demoDir, "ojadesk-demo.webm");
if (video) {
  const raw = await video.path();
  if (fs.existsSync(webm)) fs.unlinkSync(webm);
  fs.renameSync(raw, webm);
}

console.log("3/3 Muxing mp4…");
const mp4 = path.join(demoDir, "ojadesk-demo.mp4");
// Pad shorter stream so VO and picture stay paired end-to-end
await run(FFMPEG, [
  "-y",
  "-i",
  webm,
  "-i",
  voMp3,
  "-filter_complex",
  "[1:a]apad[a];[0:v]tpad=stop_mode=clone:stop_duration=2[v]",
  "-map",
  "[v]",
  "-map",
  "[a]",
  "-c:v",
  "libx264",
  "-pix_fmt",
  "yuv420p",
  "-c:a",
  "aac",
  "-b:a",
  "192k",
  "-shortest",
  "-movflags",
  "+faststart",
  mp4,
]);

console.log(`Done → ${mp4}`);
console.log(`VO   → ${voMp3}`);
