#!/usr/bin/env node
/**
 * Verify the route transition system:
 * - card → article cover morph with native View Transitions
 * - fallback shutter when `document.startViewTransition` is unavailable
 * - reduced-motion navigation never starts a view transition or shutter
 *
 *   node scripts/transition-frames.mjs http://127.0.0.1:8787
 */
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { spawn } from "node:child_process";
import { resolveChromePath } from "./lib/chrome.mjs";

const root = path.resolve(import.meta.dirname, "..");
const baseUrl = process.argv[2] ?? "http://127.0.0.1:8787";
const outDir = path.join(root, ".artifacts", "transitions");
const chromePath = resolveChromePath();
const port = Number(process.env.CHROME_DEBUG_PORT ?? 9335);
const profile = mkdtempSync(path.join(tmpdir(), "malsa-transition-"));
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

async function openPage({ disableViewTransition = false, reducedMotion = false } = {}) {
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
  if (reducedMotion) {
    await send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
  }
  if (disableViewTransition) {
    await send("Page.addScriptToEvaluateOnNewDocument", {
      source: "delete Document.prototype.startViewTransition;",
    });
  }
  const evaluate = async (expression) => {
    const result = await send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    return result.result?.value;
  };
  const shot = async (name) => {
    const result = await send("Page.captureScreenshot", { format: "jpeg", quality: 88 });
    const file = path.join(outDir, `${name}.jpg`);
    writeFileSync(file, Buffer.from(result.data, "base64"));
    console.log(`✓ ${file}`);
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

const failures = [];

try {
  await waitForChrome();

  // 1. Native View Transition path.
  let page = await openPage();
  await page.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `window.__vtCalls = 0;
      const original = Document.prototype.startViewTransition;
      if (typeof original === "function") {
        Document.prototype.startViewTransition = function (...args) {
          window.__vtCalls += 1;
          return original.apply(this, args);
        };
      }`,
  });
  await page.send("Page.navigate", { url: `${baseUrl}/?intro=0&theme=dark&motion=theatrical` });
  await wait(3000);
  const info = await page.evaluate(`(() => {
    const card = document.querySelector('.post-card');
    const cover = card && card.querySelector('.cover');
    return JSON.stringify({
      supported: typeof document.startViewTransition === 'function',
      coverName: cover ? getComputedStyle(cover).viewTransitionName : null,
      href: card ? card.getAttribute('href') : null,
    });
  })()`);
  console.log("home:", info);
  if (!String(info).includes('"supported":true')) failures.push("View Transitions not supported in test browser");
  if (String(info).includes('"coverName":"none"')) failures.push("post card cover has no view-transition-name");

  await page.evaluate("document.querySelector('.post-card').click()");
  await wait(120);
  await page.shot("transition-01-card-morph");
  await wait(320);
  const transitionState = await page.evaluate(`JSON.stringify({
    calls: window.__vtCalls,
    animations: document.getAnimations().map((animation) => animation.animationName).filter(Boolean).slice(0, 12),
    path: location.pathname,
  })`);
  console.log("transition state:", transitionState);
  if (Number(JSON.parse(transitionState).calls) < 1) {
    failures.push("card click did not start a native view transition");
  }
  await page.shot("transition-02-article-arrive");
  await wait(1200);
  const article = await page.evaluate(`JSON.stringify({
    path: location.pathname,
    title: document.querySelector('.article__title')?.textContent?.slice(0, 20),
    coverName: (() => { const cover = document.querySelector('.article__cover'); return cover ? getComputedStyle(cover).viewTransitionName : null; })(),
  })`);
  console.log("article:", article);
  await page.shot("transition-03-article-final");
  if (!String(article).includes('"path":"/posts/')) failures.push("card click did not navigate to an article");
  await page.close();

  // 2. Fallback shutter path.
  page = await openPage({ disableViewTransition: true });
  await page.send("Page.navigate", { url: `${baseUrl}/?intro=0&theme=dark&motion=theatrical` });
  await wait(2600);
  const fallbackInfo = await page.evaluate(
    "JSON.stringify({ supported: typeof document.startViewTransition === 'function' })",
  );
  console.log("fallback:", fallbackInfo);
  await page.evaluate("document.querySelector('.post-card').click()");
  await wait(260);
  const shutterShown = await page.evaluate(
    "JSON.stringify({ shutter: !!document.querySelector('.scene-shutter'), badge: !!document.querySelector('.scene-badge') })",
  );
  console.log("fallback shutter:", shutterShown);
  await page.shot("transition-04-fallback-shutter");
  await wait(1100);
  const fallbackFinal = await page.evaluate(
    "JSON.stringify({ path: location.pathname, shutter: !!document.querySelector('.scene-shutter') })",
  );
  console.log("fallback final:", fallbackFinal);
  if (!String(fallbackFinal).includes('"path":"/posts/')) failures.push("fallback navigation failed");
  await page.close();

  // 3. Reduced motion: no transition machinery.
  page = await openPage({ disableViewTransition: true, reducedMotion: true });
  await page.send("Page.navigate", { url: `${baseUrl}/?intro=0&theme=dark` });
  await wait(2600);
  await page.evaluate("document.querySelector('.post-card').click()");
  await wait(200);
  const reduced = await page.evaluate(
    "JSON.stringify({ shutter: !!document.querySelector('.scene-shutter'), path: location.pathname })",
  );
  console.log("reduced:", reduced);
  if (String(reduced).includes('"shutter":true')) failures.push("reduced motion showed the shutter");
  await page.close();
} catch (error) {
  failures.push(error instanceof Error ? error.message : String(error));
} finally {
  chrome.kill();
}

if (failures.length > 0) {
  console.error("Transition checks failed:");
  for (const failure of failures) console.error(" -", failure);
  process.exitCode = 1;
} else {
  console.log(`Transition frames written to ${path.relative(root, outDir)}`);
}
