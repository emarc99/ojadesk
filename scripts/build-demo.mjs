/**
 * NetAlpha-bar Ojadesk demo:
 * title card → product walkthrough (thin lower-thirds) → end card
 * + stereo VO @ 44.1k, 1280x720@30, healthy bitrate
 */
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const demoDir = path.join(root, "demo");
const workDir = path.join(demoDir, "build");
const voDir = path.join(workDir, "vo");
fs.mkdirSync(voDir, { recursive: true });

const url = process.env.DEMO_URL || "https://burnthechat.vercel.app";
const FFMPEG =
  process.env.FFMPEG ||
  path.join(
    process.env.LOCALAPPDATA || "",
    "Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.1-full_build/bin/ffmpeg.exe",
  );
const FFPROBE = String(FFMPEG).replace(/ffmpeg(\.exe)?$/i, "ffprobe$1");

const BEATS = [
  {
    id: "01",
    say: "Oh-jah Desk. Every sale builds your credit.",
    lower: "Every sale builds your credit",
    act: "idle",
    pad: 400,
  },
  {
    id: "02",
    say: "Ask once. Get the credit screen — not a wall of text.",
    lower: "Ask once → credit screen",
    act: "shop",
    pad: 900,
  },
  {
    id: "03",
    say: "Score, need list, and caps — computed by the credit engine.",
    lower: "Score + Need list · from code",
    act: "idle",
    pad: 500,
  },
  {
    id: "04",
    say: "Record a sale in plain language. Two bags of rice.",
    lower: "Record a sale",
    act: "sale",
    pad: 1100,
  },
  {
    id: "05",
    say: "A-I writes the invoice. Code re-checks every amount.",
    lower: "AI writes · code verifies",
    act: "idle",
    pad: 400,
  },
  {
    id: "06",
    say: "Mark paid. It counts toward credit.",
    lower: "Mark paid → credit updates",
    act: "paid",
    pad: 1200,
  },
  {
    id: "07",
    say: "Simulate a working-capital advance.",
    lower: "Simulate advance",
    act: "sim",
    pad: 900,
  },
  {
    id: "08",
    say: "Drag the slider. Meters update with zero extra model calls.",
    lower: "Slider · zero extra model calls",
    act: "slider",
    pad: 400,
  },
  {
    id: "09",
    say: "Request the amount on the slider.",
    lower: "Request slider amount",
    act: "request",
    pad: 1100,
  },
  {
    id: "10",
    say: "Lender note. Every digit checked by code.",
    lower: "Digit audit · code-checked",
    act: "prepare",
    pad: 700,
  },
  {
    id: "11",
    say: "Tap cheat. Watch the rules fail closed.",
    lower: "Try to cheat → blocked",
    act: "cheat",
    pad: 1100,
  },
];

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: "inherit", shell: false, cwd: root });
    child.on("exit", (code) =>
      code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`)),
    );
  });
}

function runCapture(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"], shell: false });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("exit", (code) =>
      code === 0 ? resolve(out) : reject(new Error(`${cmd} failed: ${out}`)),
    );
  });
}

async function probeDuration(file) {
  const out = await runCapture(FFPROBE, [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "default=noprint_wrappers=1:nokey=1",
    file,
  ]);
  return Math.max(0.5, Number(String(out).trim()) || 1);
}

async function synthEdge(textFile, outMp3) {
  await run("python", [
    "-m",
    "edge_tts",
    "--voice",
    process.env.DEMO_VOICE || "en-US-AriaNeural",
    "--rate",
    "+2%",
    "--file",
    textFile,
    "--write-media",
    outMp3,
  ]);
}

async function synthSapi(text, wavPath) {
  const psFile = path.join(voDir, "speak.ps1");
  fs.writeFileSync(
    psFile,
    `
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.Rate = 0
$s.Volume = 100
$voices = $s.GetInstalledVoices() | ForEach-Object { $_.VoiceInfo.Name }
$prefer = $voices | Where-Object { $_ -match 'David|Guy|Richard|Mark|Zira' } | Select-Object -First 1
if ($prefer) { $s.SelectVoice($prefer) }
$s.SetOutputToWaveFile('${wavPath.replace(/'/g, "''")}')
$s.Speak([string]@'
${text.replace(/'/g, "''")}
'@)
$s.Dispose()
`,
    "utf8",
  );
  await run("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", psFile]);
}

async function makeVoClip(beat) {
  const mp3 = path.join(voDir, `${beat.id}.mp3`);
  const textFile = path.join(voDir, `${beat.id}.txt`);
  fs.writeFileSync(textFile, beat.say, "utf8");
  let ok = false;
  for (let i = 0; i < 3 && !ok; i++) {
    try {
      await synthEdge(textFile, mp3);
      ok = true;
    } catch {
      await new Promise((r) => setTimeout(r, 800 * (i + 1)));
    }
  }
  if (!ok) {
    const wav = path.join(voDir, `${beat.id}.wav`);
    await synthSapi(beat.say, wav);
    await run(FFMPEG, [
      "-y",
      "-i",
      wav,
      "-ar",
      "44100",
      "-ac",
      "2",
      "-c:a",
      "libmp3lame",
      "-b:a",
      "192k",
      mp3,
    ]);
  } else {
    // Normalize edge-tts to stereo 44.1k
    const tmp = path.join(voDir, `${beat.id}.norm.mp3`);
    await run(FFMPEG, [
      "-y",
      "-i",
      mp3,
      "-ar",
      "44100",
      "-ac",
      "2",
      "-c:a",
      "libmp3lame",
      "-b:a",
      "192k",
      tmp,
    ]);
    fs.renameSync(tmp, mp3);
  }
  return { file: mp3, duration: await probeDuration(mp3) };
}

async function stillToVideo(png, outMp4, seconds) {
  await run(FFMPEG, [
    "-y",
    "-loop",
    "1",
    "-i",
    png,
    "-f",
    "lavfi",
    "-i",
    "anullsrc=channel_layout=stereo:sample_rate=44100",
    "-c:v",
    "libx264",
    "-t",
    String(seconds),
    "-pix_fmt",
    "yuv420p",
    "-r",
    "30",
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    "-shortest",
    outMp4,
  ]);
}

console.log("1/4 Voiceover…");
const durations = [];
for (const beat of BEATS) {
  const { duration } = await makeVoClip(beat);
  durations.push(duration);
  console.log(`  ${beat.id} ${duration.toFixed(2)}s`);
}
const listFile = path.join(voDir, "concat.txt");
fs.writeFileSync(
  listFile,
  BEATS.map((b) => `file '${path.join(voDir, `${b.id}.mp3`).replace(/\\/g, "/")}'`).join("\n") +
    "\n",
);
const voAll = path.join(workDir, "vo-all.mp3");
await run(FFMPEG, ["-y", "-f", "concat", "-safe", "0", "-i", listFile, "-c", "copy", voAll]);

console.log("2/4 Title + end cards…");
const browserCards = await chromium.launch({ headless: true });
const pageCards = await browserCards.newPage({ viewport: { width: 1280, height: 720 } });
const cardsHtml = path.join(root, "scripts/demo-cards.html");
for (const card of ["title", "end"]) {
  await pageCards.goto(`file://${cardsHtml.replace(/\\/g, "/")}?card=${card}`, {
    waitUntil: "networkidle",
  });
  await pageCards.waitForTimeout(600);
  await pageCards.screenshot({
    path: path.join(workDir, `${card}.png`),
    type: "png",
  });
}
await browserCards.close();
await stillToVideo(path.join(workDir, "title.png"), path.join(workDir, "title.mp4"), 3.2);
await stillToVideo(path.join(workDir, "end.png"), path.join(workDir, "end.mp4"), 4.0);

console.log("3/4 Product walkthrough…");
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  deviceScaleFactor: 1,
  recordVideo: { dir: workDir, size: { width: 1280, height: 720 } },
});
const page = await context.newPage();

async function wait(ms) {
  await page.waitForTimeout(ms);
}

async function injectLowerThird() {
  await page.addStyleTag({
    content: `
      #oja-lt {
        position: fixed; left: 40px; bottom: 36px; z-index: 99999;
        display: flex; align-items: stretch; max-width: 720px;
        pointer-events: none; opacity: 0; transform: translateY(8px);
        transition: opacity 220ms ease, transform 220ms ease;
      }
      #oja-lt.is-on { opacity: 1; transform: translateY(0); }
      #oja-lt .bar {
        width: 4px; background: #e07a6a; border-radius: 2px; margin-right: 14px;
      }
      #oja-lt .copy {
        background: rgba(247, 242, 236, 0.92);
        border: 1px solid #d9cfc4;
        border-radius: 8px;
        padding: 10px 14px;
        font: 500 15px/1.3 Outfit, system-ui, sans-serif;
        color: #2a2622;
        letter-spacing: 0.01em;
        backdrop-filter: blur(8px);
      }
    `,
  });
  await page.evaluate(() => {
    if (document.getElementById("oja-lt")) return;
    const el = document.createElement("div");
    el.id = "oja-lt";
    el.innerHTML = `<div class="bar"></div><div class="copy"></div>`;
    document.body.appendChild(el);
  });
}

async function lower(text) {
  await page.evaluate((t) => {
    const el = document.getElementById("oja-lt");
    if (!el) return;
    el.querySelector(".copy").textContent = t;
    el.classList.add("is-on");
  }, text);
}

async function clickChip(label) {
  const chip = page.getByRole("button", { name: label, exact: true }).first();
  await chip.waitFor({ state: "visible", timeout: 15000 });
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
await injectLowerThird();
await page.getByText("ÒjàDesk").first().waitFor({ timeout: 20000 });
const trader = page.getByLabel("Trader profile");
if (await trader.count()) await trader.selectOption("strong").catch(() => {});
const demoToggle = page.getByRole("checkbox", { name: /demo/i });
if ((await demoToggle.count()) && !(await demoToggle.isChecked())) await demoToggle.check();

// Hide noisy chrome for a cleaner product shot
await page.evaluate(() => {
  document.querySelectorAll(".oja-select, .oja-toggle, .oja-mode").forEach((el) => {
    el.style.opacity = "0.35";
  });
});

await wait(900);

for (let i = 0; i < BEATS.length; i++) {
  const beat = BEATS[i];
  const hold = Math.ceil(durations[i] * 1000) + beat.pad;
  await lower(beat.lower);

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
          el.value = String(Math.max(1, Math.floor(max * 0.5)));
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));
        });
        await wait(650);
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
  await wait(hold);
}

const video = page.video();
await context.close();
await browser.close();

const walkWebm = path.join(workDir, "walk.webm");
if (video) {
  const raw = await video.path();
  if (fs.existsSync(walkWebm)) fs.unlinkSync(walkWebm);
  fs.renameSync(raw, walkWebm);
}

const walkMp4 = path.join(workDir, "walk.mp4");
await run(FFMPEG, [
  "-y",
  "-i",
  walkWebm,
  "-i",
  voAll,
  "-filter_complex",
  "[0:v]fps=30,scale=1280:720:flags=lanczos,format=yuv420p[v];[1:a]aformat=sample_rates=44100:channel_layouts=stereo,apad[a]",
  "-map",
  "[v]",
  "-map",
  "[a]",
  "-c:v",
  "libx264",
  "-preset",
  "slow",
  "-crf",
  "18",
  "-c:a",
  "aac",
  "-b:a",
  "192k",
  "-shortest",
  "-movflags",
  "+faststart",
  walkMp4,
]);

console.log("4/4 Concat title + walk + end…");
const concatList = path.join(workDir, "final.txt");
fs.writeFileSync(
  concatList,
  [
    `file '${path.join(workDir, "title.mp4").replace(/\\/g, "/")}'`,
    `file '${walkMp4.replace(/\\/g, "/")}'`,
    `file '${path.join(workDir, "end.mp4").replace(/\\/g, "/")}'`,
  ].join("\n") + "\n",
);

const outMp4 = path.join(demoDir, "ojadesk-demo.mp4");
await run(FFMPEG, [
  "-y",
  "-f",
  "concat",
  "-safe",
  "0",
  "-i",
  concatList,
  "-c:v",
  "libx264",
  "-preset",
  "slow",
  "-crf",
  "18",
  "-r",
  "30",
  "-pix_fmt",
  "yuv420p",
  "-c:a",
  "aac",
  "-b:a",
  "192k",
  "-ar",
  "44100",
  "-ac",
  "2",
  "-movflags",
  "+faststart",
  outMp4,
]);

const meta = await runCapture(FFPROBE, [
  "-v",
  "error",
  "-show_entries",
  "format=duration,bit_rate,size:stream=codec_type,codec_name,width,height,sample_rate,channels",
  "-of",
  "json",
  outMp4,
]);
console.log(meta);
console.log(`Done → ${outMp4}`);
