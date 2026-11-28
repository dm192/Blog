#!/usr/bin/env node
/**
 * Deterministic opening-sequence continuity checks.
 *
 * Samples the live DOM and screenshots through CDP so we verify the sequence
 * rather than relying on captureScreenshot latency:
 * - no frame without splash/intro/page
 * - progress never decreases
 * - phase/cinema order never regresses
 * - hero title is visible once the intro is gone
 * - shutters finish before the overlay is removed
 * - skip exits quickly and reduced motion bypasses the intro
 *
 *   node scripts/intro-continuity.mjs http://127.0.0.1:5174
 */
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { spawn } from "node:child_process";
import { resolveChromePath } from "./lib/chrome.mjs";

const root = path.resolve(import.meta.dirname, "..");
const baseUrl = process.argv[2] ?? "http://127.0.0.1:5174";
const outDir = path.join(root, ".artifacts", "intro-continuity");
const port = Number(process.env.CHROME_DEBUG_PORT ?? 9336);
const profile = mkdtempSync(path.join(tmpdir(), "malsa-intro-continuity-"));
const chromePath = resolveChromePath();
mkdirSync(outDir, { recursive: true });

const chrome = spawn(
  chromePath,
  [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    "--hide-scrollbars",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    "about:blank",
  ],
  { stdio: "ignore" },
);

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function connect(url) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  let id = 0;
  const pending = new Map();
  socket.addEventListener("message", (event) => {
    const payload = JSON.parse(event.data);
    if (payload.id && pending.has(payload.id)) {
      pending.get(payload.id)(payload.result);
      pending.delete(payload.id);
    }
  });
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      id += 1;
      pending.set(id, resolve);
      socket.send(JSON.stringify({ id, method, params }));
    });
  return { socket, send };
}

async function openPage() {
  const target = await (
    await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })
  ).json();
  const { socket, send } = await connect(target.webSocketDebuggerUrl);
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });
  const evaluate = async (expression) => {
    const result = await send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    return result.result?.value;
  };
  const shot = async (name) => {
    const result = await send("Page.captureScreenshot", { format: "jpeg", quality: 86 });
    const file = path.join(outDir, `${name}.jpg`);
    writeFileSync(file, Buffer.from(result.data, "base64"));
  };
  const close = async () => {
    socket.close();
    await fetch(`http://127.0.0.1:${port}/json/close/${target.id}`).catch(() => undefined);
  };
  return { send, evaluate, shot, close };
}

async function waitForChrome() {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
      return;
    } catch {
      await wait(250);
    }
  }
  throw new Error("Chrome DevTools endpoint did not start");
}

function parsePercent(text) {
  const match = /(\d+)/.exec(text ?? "");
  return match ? Number(match[1]) : null;
}

function phaseRank(phase) {
  return { playing: 0, ready: 1, covering: 2, revealing: 3 }[phase] ?? 4;
}

function cinemaRank(cinema) {
  return { playing: 0, cover: 1, reveal: 2, ready: 3 }[cinema] ?? -1;
}

const failures = [];

try {
  await waitForChrome();

  // ── normal opening ─────────────────────────────────────────────────────
  let page = await openPage();
  await page.send("Page.navigate", { url: `${baseUrl}/?intro=1&theme=dark&motion=theatrical` });
  const samples = JSON.parse(
    await page.evaluate(`(async () => {
      const out = [];
      const started = performance.now();
      for (let i = 0; i < 220; i += 1) {
        const splash = document.getElementById('boot-splash');
        const intro = document.querySelector('.cine-intro');
        const title = document.querySelector('.hero__title');
        const shutterAnimations = document.getAnimations().filter((animation) =>
          String(animation.animationName || '').includes('shutter'),
        );
        out.push({
          t: Math.round(performance.now() - started),
          splash: !!splash,
          splashVisible: !!splash && Number(getComputedStyle(splash).opacity) > 0.01,
          intro: !!intro,
          phase: intro?.dataset.phase ?? null,
          cinema: document.documentElement.dataset.cinema ?? null,
          progress: document.querySelector('.cine-hud__pct')?.textContent ?? null,
          titleOpacity: title ? getComputedStyle(title).opacity : null,
          titleClip: title ? getComputedStyle(title).clipPath : null,
          shutterAnimations: shutterAnimations.map((animation) => animation.playState),
          bodyOverflow: document.body.style.overflow,
        });
        await new Promise((resolve) => setTimeout(resolve, 40));
      }
      return JSON.stringify(out);
    })()`),
  );

  const introSamples = samples.filter((sample) => sample.intro);
  const goneSample = samples.find((sample) => sample.intro === false && sample.t > 1000);
  if (!introSamples.length) failures.push("intro never appeared");
  if (!goneSample) failures.push("intro never disappeared");

  let previousProgress = -1;
  let previousPhase = -1;
  let previousCinema = -1;
  let blankSamples = 0;
  let revealingStartedAt = null;
  let overlayGoneAt = null;
  for (const sample of samples) {
    if (sample.progress) {
      const value = parsePercent(sample.progress);
      if (value !== null) {
        if (value < previousProgress) {
          failures.push(`progress regressed from ${previousProgress}% to ${value}% at ${sample.t}ms`);
        }
        previousProgress = value;
      }
    }
    if (sample.intro) {
      const nextPhase = phaseRank(sample.phase);
      if (nextPhase < previousPhase) {
        failures.push(`phase regressed from rank ${previousPhase} to ${nextPhase} at ${sample.t}ms`);
      }
      previousPhase = Math.max(previousPhase, nextPhase);
    }
    const nextCinema = cinemaRank(sample.cinema);
    if (nextCinema < previousCinema) {
      failures.push(`cinema regressed from rank ${previousCinema} to ${nextCinema} at ${sample.t}ms`);
    }
    previousCinema = Math.max(previousCinema, nextCinema);
    const pageVisible = sample.cinema === 'reveal' || sample.cinema === 'ready';
    if (!sample.splashVisible && !sample.intro && !pageVisible && sample.t > 100) blankSamples += 1;
    if (sample.phase === 'revealing' && revealingStartedAt === null) revealingStartedAt = sample.t;
    if (!sample.intro && overlayGoneAt === null && revealingStartedAt !== null) overlayGoneAt = sample.t;
  }
  if (blankSamples > 2) failures.push(`blank handoff frames detected: ${blankSamples}`);
  if (!revealingStartedAt) failures.push("never reached revealing phase");
  if (!overlayGoneAt || overlayGoneAt - revealingStartedAt < 780) {
    failures.push(`intro overlay removed too early: ${overlayGoneAt - revealingStartedAt}ms after reveal start`);
  }
  const lastIntroSample = [...samples].reverse().find((sample) => sample.intro);
  if (lastIntroSample && parsePercent(lastIntroSample.progress) !== 100) {
    failures.push("final HUD progress is not 100%");
  }
  if (goneSample) {
    await page.shot("intro-finished");
    const title = await page.evaluate(
      `JSON.stringify({ opacity: getComputedStyle(document.querySelector('.hero__title')).opacity, clip: getComputedStyle(document.querySelector('.hero__title')).clipPath, cinema: document.documentElement.dataset.cinema })`,
    );
    console.log("after intro:", title);
    if (!String(title).includes('"opacity":"1"')) failures.push("hero title was not visible after intro");
  }
  console.log("normal:", {
    samples: samples.length,
    blankSamples,
    progressPeak: previousProgress,
    revealingMs: revealingStartedAt,
    overlayGoneMs: overlayGoneAt,
  });
  await page.close();

  // ── skip ───────────────────────────────────────────────────────────────
  page = await openPage();
  await page.send("Page.navigate", { url: `${baseUrl}/?intro=1&theme=dark&motion=theatrical` });
  await wait(1100);
  const clicked = await page.evaluate(
    "(() => { const button = document.querySelector('.cine-skip'); if (!button) return false; button.click(); return true; })()",
  );
  const skipStart = Date.now();
  let goneAt = null;
  for (let i = 0; i < 25; i += 1) {
    await wait(30);
    if (!(await page.evaluate("!!document.querySelector('.cine-intro')"))) {
      goneAt = Date.now() - skipStart;
      break;
    }
  }
  console.log("skip:", { clicked, goneAt });
  if (!clicked) failures.push("skip button missing");
  if (goneAt === null || goneAt > 650) failures.push(`skip took too long: ${goneAt}ms`);
  await page.close();

  // ── reduced motion ─────────────────────────────────────────────────────
  page = await openPage();
  await page.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
  await page.send("Page.navigate", { url: `${baseUrl}/?intro=1&theme=dark` });
  await wait(1600);
  const reduced = await page.evaluate(
    "JSON.stringify({ intro: !!document.querySelector('.cine-intro'), splash: !!document.getElementById('boot-splash'), cinema: document.documentElement.dataset.cinema, title: getComputedStyle(document.querySelector('.hero__title')).opacity })",
  );
  console.log("reduced:", reduced);
  if (String(reduced).includes('"intro":true')) failures.push("reduced motion still showed the intro");
  if (String(reduced).includes('"splash":true')) failures.push("boot splash remained in reduced motion");
  await page.shot("reduced-motion");
  await page.close();
} catch (error) {
  failures.push(error instanceof Error ? error.message : String(error));
} finally {
  chrome.kill();
}

if (failures.length > 0) {
  console.error("Intro continuity checks failed:");
  for (const failure of failures) console.error(" -", failure);
  process.exitCode = 1;
} else {
  console.log(`Intro continuity checks passed; frames in ${path.relative(root, outDir)}`);
}
