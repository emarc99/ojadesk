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

const url = process.env.DEMO_URL || "http://localhost:3010";
const FFMPEG =
  process.env.FFMPEG ||
  path.join(
    process.env.LOCALAPPDATA || "",
    "Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.1-full_build/bin/ffmpeg.exe",
  );
const FFPROBE = String(FFMPEG).replace(/ffmpeg(\.exe)?$/i, "ffprobe$1");

const BEATS = [
  { id: "01", say: "How's my shop?", act: "shop", pad: 600 },
  { id: "02", say: "Seventy-three. Eligible. You can draw twenty-five.", act: "idle", pad: 450 },
  { id: "03", say: "Two bags of rice. Forty-eight thousand each.", act: "sale", pad: 800 },
  { id: "04", say: "That's the invoice. The total was checked.", act: "idle", pad: 350 },
  { id: "05", say: "Mark it paid.", act: "paid", pad: 800 },
  { id: "06", say: "What if I take less?", act: "sim", pad: 650 },
  { id: "07", say: "The fee moves with the amount.", act: "slider", pad: 450 },
  { id: "08", say: "Send twelve.", act: "request", pad: 750 },
  { id: "09", say: "The digits match. Prepare it.", act: "prepare", pad: 550 },
  { id: "10", say: "Nothing was sent until that click.", act: "idle", pad: 500 },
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
    process.env.DEMO_VOICE || "en-US-AndrewNeural",
    "--rate=-8%",
    "--pitch=-2Hz",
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
      "-af",
      "highpass=f=80,loudnorm=I=-16:TP=-1.5:LRA=11",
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
const gap = path.join(voDir, "gap.mp3");
await run(FFMPEG, [
  "-y",
  "-f",
  "lavfi",
  "-i",
  "anullsrc=r=44100:cl=stereo",
  "-t",
  "0.32",
  "-c:a",
  "libmp3lame",
  "-b:a",
  "192k",
  gap,
]);
const listFile = path.join(voDir, "concat.txt");
const voLines = [];
for (const b of BEATS) {
  voLines.push(`file '${path.join(voDir, `${b.id}.mp3`).replace(/\\/g, "/")}'`);
  voLines.push(`file '${gap.replace(/\\/g, "/")}'`);
}
fs.writeFileSync(listFile, voLines.join("\n") + "\n");
const voAll = path.join(workDir, "vo-all.mp3");
await run(FFMPEG, [
  "-y",
  "-f",
  "concat",
  "-safe",
  "0",
  "-i",
  listFile,
  "-c:a",
  "libmp3lame",
  "-b:a",
  "192k",
  "-ar",
  "44100",
  "-ac",
  "2",
  voAll,
]);

console.log("2/3 Product…");
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  deviceScaleFactor: 1,
  recordVideo: { dir: workDir, size: { width: 1280, height: 720 } },
});
const page = await context.newPage();
const recStart = Date.now();
let leadMs = 0;

async function wait(ms) {
  await page.waitForTimeout(ms);
}

async function quietChrome() {
  await page.addStyleTag({
    content: `
      .oja-dock, .oja-guide, .oja-menu, .oja-steps { display: none !important; }
      .oja-app { padding-top: 18px; }
      button[aria-label="Open OpenUI Inspect"],
      nextjs-portal { display: none !important; }
    `,
  });
}

async function setSlider(value) {
  const slider = page.locator('input[type="range"]').first();
  await slider.evaluate((el, next) => {
    const proto = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value");
    proto.set.call(el, String(next));
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }, value);
}

async function clickChip(label) {
  await page.waitForFunction(
    (name) =>
      [...document.querySelectorAll("button")].some((b) =>
        (b.getAttribute("aria-label") || b.textContent || "").includes(name),
      ),
    label,
    { timeout: 15000 },
  );
  await page.evaluate((name) => {
    const btn = [...document.querySelectorAll("button")].find((b) =>
      (b.getAttribute("aria-label") || b.textContent || "").includes(name),
    );
    btn?.click();
  }, label);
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
await page.getByRole("heading", { level: 1 }).waitFor({ timeout: 20000 });
await quietChrome();
await wait(400);
leadMs = Date.now() - recStart;

for (let i = 0; i < BEATS.length; i++) {
  const beat = BEATS[i];
  const hold = Math.ceil(durations[i] * 1000) + beat.pad + 320;

  switch (beat.act) {
    case "shop":
      await page.getByRole("heading", { level: 1 }).waitFor({ timeout: 15000 });
      break;
    case "sale":
      await clickChip("Record a sale");
      break;
    case "paid": {
      const markPaid = page.getByRole("button", { name: "Mark paid" });
      await markPaid.waitFor({ state: "visible", timeout: 12000 });
      await markPaid.click();
      break;
    }
    case "sim":
      await clickChip("Simulate advance");
      break;
    case "slider": {
      await page.locator('input[type="range"]').first().waitFor({ state: "visible", timeout: 12000 });
      for (const value of [20, 16, 12]) {
        await setSlider(value);
        await wait(380);
      }
      break;
    }
    case "request": {
      const requestBtn = page.getByRole("button", { name: "Request 12 USDC" });
      await requestBtn.waitFor({ state: "visible", timeout: 8000 });
      await requestBtn.click();
      break;
    }
    case "prepare": {
      const prepare = page.getByRole("button", { name: "Prepare advance" });
      await prepare.waitFor({ state: "visible", timeout: 12000 });
      await prepare.click();
      break;
    }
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
  `[0:v]fps=30,scale=1280:720:flags=lanczos,format=yuv420p[v];[1:a]aformat=sample_rates=44100:channel_layouts=stereo,adelay=${leadMs}|${leadMs},apad[a]`,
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

console.log("3/3 Master…");
const outMp4 = path.join(demoDir, "ojadesk-demo.mp4");
await run(FFMPEG, [
  "-y",
  "-i",
  walkMp4,
  "-c:v",
  "libx264",
  "-preset",
  "slow",
  "-crf",
  "17",
  "-r",
  "30",
  "-pix_fmt",
  "yuv420p",
  "-af",
  "loudnorm=I=-16:TP=-1.5:LRA=11",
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
