import { chromium } from "playwright";
import { fileURLToPath } from "url";
import path from "path";
import fs from "fs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const PDF_PATH = process.argv[2];
const URL = process.env.DEMO_URL || "http://localhost:8000";

if (!PDF_PATH) {
  console.error("Usage: node demo.mjs <path-to-pdf>");
  console.error("  Example: node demo.mjs ./sample.pdf");
  process.exit(1);
}
const PROFILE_DIR = path.join(__dirname, ".demo-profile");
const VIDEO_DIR = path.join(__dirname, "demo-videos");
const SHOTS_DIR = path.join(__dirname, "demo-screenshots");
const CACHE_MARKER = path.join(PROFILE_DIR, ".model-cached");

const QUESTIONS = (
  process.env.DEMO_QUESTIONS ||
    "Summarize this document in 3 bullet points.|What are the most important obligations described here?"
).split("|").map((s) => s.trim()).filter(Boolean);

if (!fs.existsSync(PDF_PATH)) {
  console.error(`✗ PDF not found at: ${PDF_PATH}`);
  console.error(`  Pass a path:  node demo.mjs /full/path/to/file.pdf`);
  process.exit(1);
}

fs.mkdirSync(VIDEO_DIR, { recursive: true });
fs.mkdirSync(SHOTS_DIR, { recursive: true });

const BROWSER_ARGS = ["--enable-unsafe-webgpu", "--enable-features=Vulkan"];
const VIEWPORT = { width: 1400, height: 900 };

async function launch({ record }) {
  return chromium.launchPersistentContext(PROFILE_DIR, {
    headless: false,
    viewport: VIEWPORT,
    args: BROWSER_ARGS,
    ...(record
      ? { recordVideo: { dir: VIDEO_DIR, size: VIEWPORT } }
      : {}),
  });
}

async function warmup() {
  console.log(
    "→ Warmup pass (no video): downloading and caching the model.",
  );
  console.log(
    "  This takes a few minutes the first time. Skipped on subsequent runs.",
  );
  const context = await launch({ record: false });
  const page = context.pages()[0] || (await context.newPage());
  try {
    await page.goto(URL, { waitUntil: "domcontentloaded" });
    await page.click("#load-model");
    // PDF input gets enabled only when model+PDF are both ready, so we wait
    // on the model status text changing to the "Model: ..." emerald label.
    await page.waitForFunction(
      () => {
        const btn = document.getElementById("load-model");
        return btn && btn.textContent.trim().startsWith("Loaded");
      },
      { timeout: 20 * 60_000 },
    );
    console.log("✓ Model cached");
    fs.writeFileSync(CACHE_MARKER, new Date().toISOString());
  } finally {
    await context.close();
  }
}

async function record() {
  console.log("→ Recording pass: video on, model loads from cache.");
  const context = await launch({ record: true });
  const page = context.pages()[0] || (await context.newPage());
  const shot = (name) =>
    page.screenshot({
      path: path.join(SHOTS_DIR, `${name}.png`),
      fullPage: false,
    });

  try {
    await page.goto(URL, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(800);
    await shot("01-landing");

    console.log(`→ Dropping PDF: ${path.basename(PDF_PATH)}`);
    await page.setInputFiles("#file-input", PDF_PATH);
    await page.waitForFunction(
      () =>
        document
          .getElementById("file-stats")
          ?.textContent?.includes("chars"),
      { timeout: 30_000 },
    );
    await page.waitForTimeout(600);
    await shot("02-pdf-loaded");

    console.log(`→ Loading model from cache`);
    await page.click("#load-model");
    await page.waitForSelector("#chat-input:not([disabled])", {
      timeout: 2 * 60_000,
    });
    console.log("✓ Model ready");
    await page.waitForTimeout(800);
    await shot("03-model-ready");

    for (let i = 0; i < QUESTIONS.length; i++) {
      const q = QUESTIONS[i];
      console.log(`→ Q${i + 1}: ${q}`);
      await page.fill("#chat-input", q);
      await page.waitForTimeout(400);
      await page.click("#chat-send");

      await page.waitForSelector("#chat-send[disabled]", {
        timeout: 10_000,
      });
      await page.waitForSelector("#chat-send:not([disabled])", {
        timeout: 3 * 60_000,
      });
      console.log(`✓ Q${i + 1} answered`);
      await page.waitForTimeout(1800);
      await shot(`04-answer-${i + 1}`);
    }

    await page.waitForTimeout(2500);
    await shot("05-final");
    console.log(`✓ Demo complete`);
  } catch (err) {
    console.error(`✗ Failed: ${err.message}`);
    await shot("99-error").catch(() => {});
    process.exitCode = 1;
  } finally {
    await context.close();
    const videos = fs
      .readdirSync(VIDEO_DIR)
      .filter((f) => f.endsWith(".webm"));
    const latest = videos
      .map((f) => ({
        f,
        t: fs.statSync(path.join(VIDEO_DIR, f)).mtimeMs,
      }))
      .sort((a, b) => b.t - a.t)[0];
    if (latest) {
      const full = path.join(VIDEO_DIR, latest.f);
      console.log(`\n🎥 Video: ${full}`);
      console.log(`🖼  Screenshots: ${SHOTS_DIR}/`);
      console.log(`\n   To convert to mp4 for LinkedIn:`);
      console.log(
        `   ffmpeg -i "${full}" -c:v libx264 -pix_fmt yuv420p demo.mp4`,
      );
    }
  }
}

if (!fs.existsSync(CACHE_MARKER)) {
  await warmup();
}
await record();
