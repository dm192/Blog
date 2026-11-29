#!/usr/bin/env node
/**
 * Headless Chrome visual QA helper (DevTools protocol, no extra dependencies).
 *
 *   node scripts/screenshot.mjs http://127.0.0.1:8787/
 *   node scripts/screenshot.mjs http://127.0.0.1:8787/ --out .artifacts/screenshots
 *
 * Captures desktop + mobile screenshots for a list of pages (including the
 * login-protected admin pages) and prints any console errors or uncaught
 * exceptions it observes. Requires a running server (dev or production).
 */
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { spawn } from "node:child_process";
import { resolveChromePath } from "./lib/chrome.mjs";

const root = path.resolve(import.meta.dirname, "..");
const baseUrl = process.argv[2] ?? "http://127.0.0.1:8787";
const outIndex = process.argv.indexOf("--out");
const outDir = path.resolve(
  root,
  outIndex > 0 ? process.argv[outIndex + 1] : ".artifacts/screenshots",
);
const chromePath = resolveChromePath();
const debugPort = Number(process.env.CHROME_DEBUG_PORT ?? 9333);
const profileDir = mkdtempSync(path.join(tmpdir(), "malsa-chrome-"));

mkdirSync(outDir, { recursive: true });

const pages = [
  { name: "home-dark", path: "/?theme=dark", viewport: { width: 1440, height: 1000 } },
  { name: "home-tall", path: "/?theme=dark", viewport: { width: 1440, height: 5200 } },
  { name: "home-light", path: "/?theme=light", viewport: { width: 1440, height: 1000 } },
  {
    name: "search-palette",
    path: "/?theme=dark",
    viewport: { width: 1440, height: 1000 },
    action: "search",
  },
  { name: "posts-dark", path: "/posts?theme=dark", viewport: { width: 1440, height: 1000 } },
  { name: "archive-dark", path: "/archive?theme=dark", viewport: { width: 1440, height: 1000 } },
  { name: "tags-dark", path: "/tags?theme=dark", viewport: { width: 1440, height: 1000 } },
  { name: "about-dark", path: "/about?theme=dark", viewport: { width: 1440, height: 1000 } },
  {
    name: "post-detail",
    path: "/posts/designing-a-motion-language-for-components?theme=dark",
    viewport: { width: 1440, height: 1000 },
  },
  {
    name: "post-tall",
    path: "/posts/designing-a-motion-language-for-components?theme=dark",
    viewport: { width: 1440, height: 4200 },
  },
  {
    name: "post-mobile",
    path: "/posts/designing-a-motion-language-for-components?theme=dark",
    viewport: { width: 390, height: 844 },
    mobile: true,
  },
  { name: "login-dark", path: "/login?theme=dark", viewport: { width: 1440, height: 1000 } },
  { name: "guestbook", path: "/guestbook?theme=dark", viewport: { width: 1440, height: 1200 } },
  {
    name: "guestbook-mobile",
    path: "/guestbook?theme=dark",
    viewport: { width: 390, height: 844 },
    mobile: true,
  },
  {
    name: "admin-dashboard",
    path: "/admin?theme=dark",
    viewport: { width: 1440, height: 1200 },
    auth: true,
  },
  {
    name: "admin-posts",
    path: "/admin/posts?theme=dark",
    viewport: { width: 1440, height: 1000 },
    auth: true,
  },
  {
    name: "admin-editor",
    path: "/admin/posts/new?theme=dark",
    viewport: { width: 1440, height: 1400 },
    auth: true,
  },
  {
    name: "admin-comments",
    path: "/admin/comments?theme=dark",
    viewport: { width: 1440, height: 1000 },
    auth: true,
  },
  {
    name: "admin-settings",
    path: "/admin/settings/site?theme=dark",
    viewport: { width: 1440, height: 1600 },
    auth: true,
  },
  {
    name: "admin-guestbook",
    path: "/admin/guestbook?theme=dark",
    viewport: { width: 1440, height: 1100 },
    auth: true,
  },
  {
    name: "account",
    path: "/account?theme=dark",
    viewport: { width: 1440, height: 1100 },
    auth: true,
  },
  { name: "home-mobile", path: "/?theme=dark", viewport: { width: 390, height: 844 }, mobile: true },
  {
    name: "mobile-menu",
    path: "/?theme=dark",
    viewport: { width: 390, height: 844 },
    mobile: true,
    action: "menu",
  },
];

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
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profileDir}`,
    "about:blank",
  ],
  { stdio: "ignore" },
);

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function httpJson(url, init) {
  const response = await fetch(url, init);
  return response.json();
}

async function connectWs(url) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  let id = 0;
  const pending = new Map();
  const events = [];
  socket.addEventListener("message", (event) => {
    const payload = JSON.parse(event.data);
    if (payload.id && pending.has(payload.id)) {
      const { resolve, reject } = pending.get(payload.id);
      pending.delete(payload.id);
      if (payload.error) reject(new Error(payload.error.message));
      else resolve(payload.result);
    } else if (payload.method) {
      events.push(payload);
    }
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      id += 1;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  return { socket, send, events };
}

// Dev login (QA server must run with ALLOW_DEV_LOGIN=1 and be local).
const devLoginResponse = await fetch(`${baseUrl}/api/auth/dev-login`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ role: "admin" }),
});
const sessionCookie = (devLoginResponse.headers.get("set-cookie") ?? "")
  .split(";")[0]
  ?.split("=")
  .slice(1)
  .join("=") ?? "";
if (!devLoginResponse.ok || !sessionCookie) {
  console.warn("[screenshot] dev login failed; admin screenshots may redirect");
}

let browserVersion;
for (let attempt = 0; attempt < 60; attempt += 1) {
  try {
    browserVersion = await httpJson(`http://127.0.0.1:${debugPort}/json/version`);
    break;
  } catch {
    await wait(250);
  }
}
if (!browserVersion) {
  chrome.kill();
  throw new Error("Chrome DevTools endpoint did not start");
}

const consoleIssues = [];
let failures = 0;

try {
  for (const page of pages) {
    const target = await httpJson(`http://127.0.0.1:${debugPort}/json/new?about:blank`, {
      method: "PUT",
    });
    const { socket, send, events } = await connectWs(target.webSocketDebuggerUrl);
    await send("Page.enable");
    await send("Runtime.enable");
    await send("Log.enable");
    if (page.auth && sessionCookie) {
      await send("Network.enable");
      await send("Network.setCookie", {
        name: "malsa_session",
        value: sessionCookie,
        domain: "127.0.0.1",
        path: "/",
        httpOnly: true,
        sameSite: "Lax",
      });
    }
    await send("Emulation.setDeviceMetricsOverride", {
      width: page.viewport.width,
      height: page.viewport.height,
      deviceScaleFactor: 1,
      mobile: Boolean(page.mobile),
    });
    // Intro is disabled for layout screenshots; the dedicated intro script
    // captures the opening sequence with ?intro=1.
    const targetUrl = new URL(page.path, baseUrl);
    targetUrl.searchParams.set("intro", "0");
    await send("Page.navigate", { url: targetUrl.toString() });
    await wait(page.name.includes("tall") ? 4800 : 3200);
    if (page.action === "search") {
      await send("Runtime.evaluate", {
        expression:
          "window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))",
      });
      await wait(900);
    }
    if (page.action === "menu") {
      await send("Runtime.evaluate", {
        expression: "document.querySelector('.header-menu')?.click()",
      });
      await wait(900);
    }
    const theme = await send("Runtime.evaluate", {
      expression: "document.documentElement.getAttribute('data-dl-theme')",
      returnByValue: true,
    });
    const bodyText = await send("Runtime.evaluate", {
      expression: "document.body.innerText.slice(0, 240)",
      returnByValue: true,
    });
    const pathResult = await send("Runtime.evaluate", {
      expression: "location.pathname",
      returnByValue: true,
    });
    const shot = await send("Page.captureScreenshot", { format: "png" });
    const file = path.join(outDir, `${page.name}.png`);
    writeFileSync(file, Buffer.from(shot.data, "base64"));

    for (const event of events) {
      if (event.method === "Runtime.exceptionThrown") {
        consoleIssues.push(`[${page.name}] ${event.params.exceptionDetails.text}`);
      }
      if (event.method === "Runtime.consoleAPICalled" && event.params.type === "error") {
        consoleIssues.push(
          `[${page.name}] ${event.params.args
            .map((arg) => arg.value ?? arg.description ?? "")
            .join(" ")}`,
        );
      }
      if (event.method === "Log.entryAdded" && event.params.entry.level === "error") {
        consoleIssues.push(`[${page.name}] ${event.params.entry.text}`);
      }
    }

    const themeText = theme?.result?.value;
    const text = String(bodyText?.result?.value ?? "");
    console.log(
      `✓ ${page.name.padEnd(16)} ${page.viewport.width}x${page.viewport.height} theme=${themeText} ${file}`,
    );
    if (page.auth) {
      const pathname = String(pathResult?.result?.value ?? "");
      if (!pathname.startsWith("/admin") && pathname !== "/account") {
        failures += 1;
        consoleIssues.push(`[${page.name}] admin page redirected to ${pathname || "login"}`);
      }
    } else if (page.name !== "login-dark" && !text.includes("Malsa")) {
      failures += 1;
      consoleIssues.push(`[${page.name}] page body does not look rendered: ${text.slice(0, 80)}`);
    }
    socket.close();
    await fetch(`http://127.0.0.1:${debugPort}/json/close/${target.id}`).catch(() => undefined);
    await wait(250);
  }
} finally {
  chrome.kill();
}

if (consoleIssues.length > 0) {
  console.log("\nConsole / page issues:");
  for (const issue of [...new Set(consoleIssues)].slice(0, 30)) console.log("  -", issue);
}
if (failures > 0) {
  console.error(`\n${failures} page(s) looked broken.`);
  process.exitCode = 1;
} else {
  console.log(`\nScreenshots written to ${outDir}`);
}
