#!/usr/bin/env node
/**
 * Production smoke test: start the built API (serving the built SPA), hit the
 * public surface plus a login-protected endpoint, then shut everything down.
 *
 *   node scripts/smoke-api.mjs
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { spawn } from "node:child_process";

const root = path.resolve(import.meta.dirname, "..");
const dir = mkdtempSync(path.join(tmpdir(), "malsa-smoke-"));
const port = 8791;
const base = `http://127.0.0.1:${port}`;
const checks = [];

function check(name, condition, detail = "") {
  if (condition) {
    checks.push(`  ✓ ${name}`);
    return;
  }
  checks.push(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`);
  throw new Error(`Smoke check failed: ${name}${detail ? ` (${detail})` : ""}`);
}

async function waitForServer(deadlineMs = 25_000) {
  const started = Date.now();
  while (Date.now() - started < deadlineMs) {
    try {
      const response = await fetch(`${base}/api/health`);
      if (response.ok) return;
    } catch {
      /* not ready yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("API did not become ready in time");
}

const env = {
  ...process.env,
  HOST: "127.0.0.1",
  PORT: String(port),
  DATABASE_PATH: path.join(dir, "blog.db"),
  UPLOAD_DIR: path.join(dir, "uploads"),
  SEED_MODE: "demo",
  SEED_ON_EMPTY: "1",
  AUTH_SECRET: "smoke-auth-secret",
  SETUP_TOKEN: "smoke-setup-token",
  ALLOW_DEV_LOGIN: "1",
  PUBLIC_ORIGIN: base,
  WEB_ORIGIN: "",
  SITE_URL: "",
  SERVE_WEB: "1",
  WEB_DIST: path.join(root, "apps", "web", "dist"),
  NODE_ENV: "production",
  LOG_LEVEL: "silent",
};

const server = spawn(process.execPath, [path.join(root, "apps", "api", "dist", "server.js")], {
  cwd: root,
  env,
  stdio: ["ignore", "pipe", "pipe"],
});
let stderr = "";
server.stderr.on("data", (chunk) => {
  stderr += String(chunk);
});

try {
  await waitForServer();

  const health = await fetch(`${base}/api/health`);
  const healthBody = await health.json();
  check("GET /api/health", health.status === 200 && healthBody.data?.ok === true);

  const site = await fetch(`${base}/api/site`);
  const siteBody = await site.json();
  check("GET /api/site", site.status === 200 && siteBody.data.settings.siteTitle.includes("Malsa"));

  const posts = await fetch(`${base}/api/posts?pageSize=3`);
  const postsBody = await posts.json();
  check(
    "GET /api/posts",
    posts.status === 200 && postsBody.data.length === 3 && postsBody.meta.total >= 3,
  );

  const rss = await fetch(`${base}/rss.xml`);
  const rssText = await rss.text();
  check(
    "GET /rss.xml",
    rss.status === 200 && rss.headers.get("content-type")?.includes("application/rss+xml") && rssText.includes("<rss"),
  );

  const sitemap = await fetch(`${base}/sitemap.xml`);
  check("GET /sitemap.xml", sitemap.status === 200 && (await sitemap.text()).includes("<urlset"));

  const home = await fetch(`${base}/`);
  const homeHtml = await home.text();
  check(
    "GET / (built SPA)",
    home.status === 200 &&
      home.headers.get("content-type")?.includes("text/html") &&
      homeHtml.includes("Malsa") &&
      !homeHtml.includes("__SITE_"),
  );

  const deepLink = await fetch(`${base}/posts/designing-a-motion-language-for-components`, {
    headers: { accept: "text/html" },
  });
  check("SPA deep link fallback", deepLink.status === 200 && (await deepLink.text()).includes('<div id="root">'));

  const authStatus = await fetch(`${base}/api/auth/status`);
  const authBody = await authStatus.json();
  check(
    "GET /api/auth/status (needs setup)",
    authStatus.status === 200 &&
      authBody.data.needsSetup === true &&
      authBody.data.providers.length === 5,
  );

  const setup = await fetch(`${base}/api/setup`);
  const setupBody = await setup.json();
  check(
    "GET /api/setup returns provider definitions",
    setup.status === 200 && setupBody.data.definitions.length === 5,
  );

  const devLogin = await fetch(`${base}/api/auth/dev-login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ role: "admin" }),
  });
  const cookie = devLogin.headers.get("set-cookie")?.split(";")[0] ?? "";
  check(
    "POST /api/auth/dev-login (QA only)",
    devLogin.status === 200 && cookie.startsWith("malsa_session="),
  );

  const stats = await fetch(`${base}/api/admin/stats`, { headers: { cookie } });
  const statsBody = await stats.json();
  check("GET /api/admin/stats", stats.status === 200 && statsBody.data.totals.posts >= 6);

  const unauthorized = await fetch(`${base}/api/admin/stats`);
  check("admin API rejects anonymous access", unauthorized.status === 401);

  const settingsResponse = await fetch(`${base}/api/admin/settings`, {
    headers: { cookie },
  });
  const settingsBody = await settingsResponse.json();
  const nextSettings = { ...settingsBody.data, siteTitle: "Smoke Title Test" };
  const saveSettings = await fetch(`${base}/api/admin/settings`, {
    method: "PUT",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify(nextSettings),
  });
  check("PUT /api/admin/settings", saveSettings.status === 200);

  const injectedHome = await fetch(`${base}/`);
  const injectedHtml = await injectedHome.text();
  const bootJson = /<script id="malsa-boot-data" type="application\/json">(.*?)<\/script>/.exec(
    injectedHtml,
  )?.[1];
  let bootIdentity = null;
  try {
    bootIdentity = bootJson ? JSON.parse(bootJson) : null;
  } catch {
    bootIdentity = null;
  }
  check(
    "server-rendered title and boot identity reflect admin settings",
    injectedHtml.includes("<title>Smoke Title Test</title>") &&
      injectedHtml.includes('content="Smoke Title Test"') &&
      bootIdentity?.siteTitle === "Smoke Title Test" &&
      !injectedHtml.includes("__SITE_"),
  );

  const guestbook = await fetch(`${base}/api/guestbook`);
  const guestbookBody = await guestbook.json();
  check(
    "GET /api/guestbook",
    guestbook.status === 200 && guestbookBody.data.length >= 3,
  );

  console.log("Smoke test passed:\n" + checks.join("\n"));
} catch (error) {
  console.error("Smoke test failed:", error instanceof Error ? error.message : error);
  if (stderr) console.error("--- server stderr ---\n" + stderr);
  process.exitCode = 1;
} finally {
  server.kill();
  await new Promise((resolve) => setTimeout(resolve, 300));
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    /* best effort */
  }
}
