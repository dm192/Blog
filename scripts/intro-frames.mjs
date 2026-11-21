#!/usr/bin/env node
/**
 * Capture the cinematic intro storyboard, skip behaviour and reduced-motion
 * fallback with headless Chrome (DevTools protocol, no extra dependencies).
 *
 *   node scripts/intro-frames.mjs http://127.0.0.1:8787
 */
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { spawn } from "node:child_process";
import { resolveChromePath } from "./lib/chrome.mjs";

const root = path.resolve(import.meta.dirname, "..");
const baseUrl = process.argv[2] ?? "http://127.0.0.1:8787";
const outDir = path.join(root, ".artifacts", "cinematic");
const chromePath = resolveChromePath();
const port = Number(process.env.CHROME_DEBUG_PORT ?? 9334);
const profile = mkdtempSync(path.join(tmpdir(), "malsa-intro-"));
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
    "--force-device-scale-factor=1",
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
      const { resolve } = pending.get(payload.id);
      pending.delete(payload.id);
      resolve(payload.result);
    }
  });
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      id += 1;
      pending.set(id, { resolve });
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
    const result = await send("Page.captureScreenshot", { format: "png" });
    const file = path.join(outDir, `${name}.png`);
    writeFileSync(file, Buffer.from(result.data, "base64"));
    console.log(`✓ ${file}`);
  };
  const close = async () => {
    socket.close();
    await fetch(`http://127.0.0.1:${port}/json/close/${target.id}`).catch(() => undefined);
  };
  const waitIntroElapsed = async (targetMs) => {
    await evaluate(`(async () => {
      const deadline = performance.now() + 8000;
      while (performance.now() < deadline) {
        const start = Number(document.documentElement.dataset.cinemaStart || 0);
        if (start > 0 && performance.now() - start >= ${targetMs}) return true;
        await new Promise((resolve) => setTimeout(resolve, 40));
      }
      return false;
    })()`);
  };
  return { send, evaluate, shot, close, waitIntroElapsed };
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

const failures = [];

try {
  await waitForChrome();

  // 1. Storyboard frames, timed from the intro's own start timestamp.
  let page = await openPage();
  await page.send("Page.navigate", { url: `${baseUrl}/?intro=1&theme=dark&motion=theatrical` });
  await wait(700);
  await page.waitIntroElapsed(400);
  await page.shot("intro-01-boot");
  const early = await page.evaluate(
    "JSON.stringify({ intro: !!document.querySelector('.cine-intro'), phase: document.querySelector('.cine-intro')?.getAttribute('data-phase'), pct: document.querySelector('.cine-hud__pct')?.textContent })",
  );
  console.log("early:", early);
  await page.waitIntroElapsed(1450);
  await page.shot("intro-02-schematic");
  await page.waitIntroElapsed(2650);
  await page.shot("intro-03-wordmark");
  await page.waitIntroElapsed(3350);
  await page.shot("intro-04-ready");
  await page.waitIntroElapsed(3720);
  await page.shot("intro-05-shutters");
  await page.waitIntroElapsed(4180);
  await page.shot("intro-06-hero-entrance");
  await page.waitIntroElapsed(5400);
  await page.shot("intro-07-home");
  const after = await page.evaluate(
    "JSON.stringify({ intro: !!document.querySelector('.cine-intro'), cinema: document.documentElement.dataset.cinema, header: !!document.querySelector('.site-header') })",
  );
  console.log("after:", after);
  if (!String(after).includes('"intro":false')) failures.push("intro overlay did not unmount");
  if (!String(after).includes('"header":true')) failures.push("hero/header missing after intro");
  await page.close();

  // 2. Skip behaviour.
  page = await openPage();
  await page.send("Page.navigate", { url: `${baseUrl}/?intro=1&theme=dark&motion=theatrical` });
  await wait(1500);
  const clicked = await page.evaluate(
    "(() => { const button = document.querySelector('.cine-skip'); if (!button) return false; button.click(); return true; })()",
  );
  await wait(500);
  const afterSkip = await page.evaluate(
    "JSON.stringify({ intro: !!document.querySelector('.cine-intro'), cinema: document.documentElement.dataset.cinema })",
  );
  console.log("skip:", clicked, afterSkip);
  await page.shot("intro-08-after-skip");
  if (!clicked) failures.push("skip button missing");
  if (!String(afterSkip).includes('"intro":false')) failures.push("skip did not remove the intro");
  await page.close();

  // 2b. Escape must also cut the intro.
  page = await openPage();
  await page.send("Page.navigate", { url: `${baseUrl}/?intro=1&theme=dark&motion=theatrical` });
  await wait(1500);
  await page.evaluate(
    "window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))",
  );
  await wait(500);
  const afterEscape = await page.evaluate(
    "JSON.stringify({ intro: !!document.querySelector('.cine-intro') })",
  );
  console.log("escape:", afterEscape);
  if (String(afterEscape).includes('"intro":true')) failures.push("Escape did not skip the intro");
  await page.close();

  // 3. Reduced motion must skip the intro entirely.
  page = await openPage();
  await page.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
  await page.send("Page.navigate", { url: `${baseUrl}/?intro=1&theme=dark` });
  await wait(1800);
  const reduced = await page.evaluate(
    "JSON.stringify({ intro: !!document.querySelector('.cine-intro'), cinema: document.documentElement.dataset.cinema, body: document.body.innerText.slice(0, 40) })",
  );
  console.log("reduced:", reduced);
  await page.shot("intro-09-reduced-motion");
  if (String(reduced).includes('"intro":true')) failures.push("reduced motion still played intro");
  await page.close();
} catch (error) {
  failures.push(error instanceof Error ? error.message : String(error));
} finally {
  chrome.kill();
}

if (failures.length > 0) {
  console.error("Cinematic intro checks failed:");
  for (const failure of failures) console.error(" -", failure);
  process.exitCode = 1;
} else {
  console.log(`Intro frames written to ${path.relative(root, outDir)}`);
}
