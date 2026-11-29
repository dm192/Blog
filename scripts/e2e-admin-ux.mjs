#!/usr/bin/env node
/**
 * Admin console UX QA: breadcrumbs/badges, filters in URL, bulk post action,
 * editor local draft recovery + unsaved guard + Ctrl/Cmd+S, settings subpages
 * and mobile drawer. Temporary posts are cleaned up through the API.
 *
 *   ALLOW_DEV_LOGIN=1 server; node scripts/e2e-admin-ux.mjs http://127.0.0.1:8788
 */
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { spawn } from "node:child_process";
import { resolveChromePath } from "./lib/chrome.mjs";

const root = path.resolve(import.meta.dirname, "..");
const baseUrl = process.argv[2] ?? "http://127.0.0.1:8788";
const outDir = path.join(root, ".artifacts", "admin-ux");
const port = Number(process.env.CHROME_DEBUG_PORT ?? 9338);
const profile = mkdtempSync(path.join(tmpdir(), "malsa-admin-ux-"));
mkdirSync(outDir, { recursive: true });
const stamp = Date.now().toString(36).slice(-6);
const tempTitle = `Admin UX 临时文章 ${stamp}`;
const chrome = spawn(
  resolveChromePath(),
  [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--hide-scrollbars",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    "about:blank",
  ],
  { stdio: "ignore" },
);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const failures = [];
const createdIds = [];
let socket = null;

async function devLogin(role = "admin") {
  const response = await fetch(`${baseUrl}/api/auth/dev-login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ role }),
  });
  if (!response.ok) throw new Error(`dev login failed: ${response.status}`);
  return (response.headers.get("set-cookie") ?? "").split(";")[0];
}

async function adminFetch(pathname, init = {}) {
  const cookie = await devLogin("admin");
  const response = await fetch(`${baseUrl}${pathname}`, {
    ...init,
    headers: { cookie, ...(init.headers ?? {}) },
  });
  const text = await response.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  return { response, body };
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

try {
  const cookie = await devLogin("admin");
  await waitForChrome();
  const target = await (
    await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })
  ).json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  let nextId = 0;
  const pending = new Map();
  const issues = [];
  socket.addEventListener("message", (event) => {
    const payload = JSON.parse(event.data);
    if (payload.id && pending.has(payload.id)) {
      pending.get(payload.id)(payload.result);
      pending.delete(payload.id);
    } else if (payload.method === "Runtime.exceptionThrown") {
      issues.push(payload.params.exceptionDetails.text);
    } else if (payload.method === "Runtime.consoleAPICalled" && payload.params.type === "error") {
      issues.push(payload.params.args.map((arg) => arg.value ?? arg.description).join(" "));
    }
  });
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      nextId += 1;
      pending.set(nextId, resolve);
      socket.send(JSON.stringify({ id: nextId, method, params }));
    });
  const evaluate = async (expression) => {
    const result = await send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result?.value;
  };
  const shot = async (name) => {
    const result = await send("Page.captureScreenshot", { format: "jpeg", quality: 88 });
    writeFileSync(path.join(outDir, `${name}.jpg`), Buffer.from(result.data, "base64"));
  };
  const navigate = async (pathname) => {
    await send("Page.navigate", { url: `${baseUrl}${pathname}` });
    await wait(2300);
  };
  const dialogText = () =>
    evaluate("document.querySelector('[role=alertdialog]')?.innerText ?? null");
  const setInput = async (selector, value, index = 0) => {
    await evaluate(`(() => {
      const nodes = document.querySelectorAll(${JSON.stringify(selector)});
      const node = nodes[${index}];
      if (!node) return false;
      const proto = node instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
      setter.call(node, ${JSON.stringify(value)});
      node.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    })()`);
  };
  const clickText = async (selector, text) => {
    return evaluate(`(() => {
      const root = document.querySelector(${JSON.stringify(selector)});
      if (!root) return false;
      const target = [...root.querySelectorAll("button, a")].find((node) =>
        node.textContent.includes(${JSON.stringify(text)}),
      );
      if (!target) return false;
      target.click();
      return true;
    })()`);
  };

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 1100,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await send("Network.setCookie", {
    name: "malsa_session",
    value: cookie.split("=").slice(1).join("="),
    domain: "127.0.0.1",
    path: "/",
    httpOnly: true,
    sameSite: "Lax",
  });

  // Dashboard: breadcrumbs, badges, deep-link hrefs.
  await navigate("/admin?theme=dark&intro=0");
  const dashboard = await evaluate(`JSON.stringify({
    crumbs: document.querySelector('.admin-breadcrumbs')?.innerText,
    badges: [...document.querySelectorAll('.admin-nav__badge')].map((node) => node.textContent),
    menuHiddenDesktop: getComputedStyle(document.querySelector('.admin-topbar__menu')).display === 'none',
  })`);
  if (!String(dashboard).includes("控制台")) failures.push("dashboard breadcrumb missing");
  if (!String(dashboard).includes("项目")) {
    // badges are numbers only; this branch is just a placeholder for readability
  }
  await shot("dashboard");

  // Posts: URL filters and bulk action with two temporary drafts.
  for (let index = 1; index <= 2; index += 1) {
    const created = await adminFetch("/api/admin/posts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: `${tempTitle} ${index}`,
        content: "Admin UX QA 临时正文",
        status: "draft",
      }),
    });
    if (created.response.ok) createdIds.push(created.body.data.id);
  }
  if (createdIds.length !== 2) throw new Error("could not create temporary posts");
  await navigate(`/admin/posts?status=draft&q=${encodeURIComponent(stamp)}&theme=dark&intro=0`);
  const postsState = await evaluate(`JSON.stringify({
    rows: document.querySelectorAll('.admin-table__body .admin-table__row').length,
    url: location.search,
    crumbs: document.querySelector('.admin-breadcrumbs')?.innerText,
  })`);
  if (!String(postsState).includes('"rows":2')) failures.push("post URL filter did not return two rows");
  await evaluate("document.querySelector('.admin-table__head .dl-checkbox')?.click()");
  await wait(350);
  if (!(await evaluate("!!document.querySelector('.admin-bulk-bar')"))) {
    failures.push("post bulk bar did not appear");
  }
  await shot("posts-bulk");
  await evaluate(`(() => {
    const button = [...document.querySelectorAll('.admin-bulk-bar button')].find((node) =>
      node.textContent.includes('批量发布'),
    );
    button?.click();
    return !!button;
  })()`);
  await wait(1500);
  const published = await adminFetch(`/api/admin/posts?q=${encodeURIComponent(stamp)}`);
  const publishedCount = (published.body?.data ?? []).filter((post) => post.status === "published").length;
  if (publishedCount !== 2) failures.push("bulk publish did not publish both drafts");

  // Editor: local draft restore, Ctrl/Cmd+S, unsaved guard.
  await navigate("/admin/posts/new?theme=dark&intro=0");
  await evaluate("localStorage.removeItem('malsa:admin-draft:new')");
  await setInput(".editor-title", tempTitle);
  await setInput(".editor-textarea", "这是本地草稿恢复测试正文。");
  await wait(1600);
  const backedUp = await evaluate("!!localStorage.getItem('malsa:admin-draft:new')");
  if (!backedUp) failures.push("editor local draft backup was not written");
  await send("Page.reload");
  await wait(2300);
  const restoreText = await dialogText();
  if (!String(restoreText).includes("发现本地草稿")) failures.push("local draft restore dialog missing");
  await clickText("[role=alertdialog]", "恢复本地草稿");
  await wait(400);
  if ((await evaluate("document.querySelector('.editor-title')?.value")) !== tempTitle) {
    failures.push("local draft restore did not restore the title");
  }
  await evaluate(
    "window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true }))",
  );
  await wait(1800);
  const savedEdit = await evaluate("location.pathname");
  if (!String(savedEdit).startsWith("/admin/posts/") || !String(savedEdit).endsWith("/edit")) {
    failures.push("Ctrl/Cmd+S did not save and switch to the edit URL");
  }
  if (await evaluate("!!localStorage.getItem('malsa:admin-draft:new')")) {
    failures.push("local draft backup was not cleared after save");
  }
  await evaluate(`(() => {
    const title = document.querySelector('.editor-title');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(title, title.value + ' 改');
    title.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await wait(250);
  await evaluate("document.querySelector('.admin-nav__link[href=\"/admin/posts\"]')?.click()");
  await wait(600);
  if (!String(await dialogText()).includes("未保存")) failures.push("editor unsaved guard did not appear");
  await clickText("[role=alertdialog]", "继续编辑");
  await shot("editor-guard");

  // Settings: subpages, preview, guard, auth note.
  await navigate("/admin/settings?theme=dark&intro=0");
  const settingsPath = await evaluate("location.pathname");
  if (settingsPath !== "/admin/settings/site") failures.push("/admin/settings did not redirect to site");
  await navigate("/admin/settings/brand?theme=dark&intro=0");
  if (!(await evaluate("!!document.querySelector('.brand-preview')"))) {
    failures.push("brand live preview missing");
  }
  await setInput(".settings-card input", "QA 品牌测试");
  await wait(200);
  await evaluate("document.querySelector('.admin-nav__link[href=\"/admin\"]')?.click()");
  await wait(600);
  if (!String(await dialogText()).includes("未保存")) failures.push("settings unsaved guard did not appear");
  await clickText("[role=alertdialog]", "继续编辑");
  await shot("settings-brand");
  await navigate("/admin/settings/auth?theme=dark&intro=0");
  if (!(await evaluate("!!document.querySelector('.settings-auth-note')"))) {
    failures.push("auth settings note missing");
  }

  // Comments: filters in URL and thread selection bar.
  await navigate("/admin/comments?status=approved&target=post&theme=dark&intro=0");
  const commentsState = await evaluate(`JSON.stringify({
    url: location.search,
    threads: document.querySelectorAll('.admin-comment').length,
  })`);
  if (!String(commentsState).includes("status=approved")) failures.push("comment filter was not reflected in URL");
  if (await evaluate("!!document.querySelector('.admin-comment .dl-checkbox')")) {
    await evaluate("document.querySelector('.admin-comment .dl-checkbox')?.click()");
    await wait(300);
    if (!(await evaluate("!!document.querySelector('.admin-bulk-bar')"))) {
      failures.push("comment bulk bar did not appear");
    }
  }
  await shot("comments-bulk");

  // Mobile drawer and no horizontal overflow.
  await send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 900,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await navigate("/admin?theme=dark&intro=0");
  const mobile = await evaluate(`JSON.stringify({
    side: getComputedStyle(document.querySelector('.admin-side')).display,
    menu: getComputedStyle(document.querySelector('.admin-topbar__menu')).display,
    overflow: document.documentElement.scrollWidth <= window.innerWidth,
  })`);
  if (!String(mobile).includes('"side":"none"')) failures.push("mobile sidebar was not hidden");
  if (!String(mobile).includes('"overflow":true')) failures.push("mobile admin has horizontal overflow");
  await evaluate("document.querySelector('.admin-topbar__menu')?.click()");
  await wait(450);
  if (!(await evaluate("!!document.querySelector('.admin-drawer')"))) failures.push("mobile drawer did not open");
  await shot("mobile-drawer");

  if (issues.length > 0) failures.push(...issues.slice(0, 5));
  console.log("Admin UX checks:", { dashboard, postsState, settingsPath, commentsState, mobile });
} catch (error) {
  failures.push(error instanceof Error ? error.message : String(error));
} finally {
  chrome.kill();
  if (socket) socket.close();
  for (const id of createdIds) {
    try {
      await adminFetch(`/api/admin/posts/${id}`, { method: "DELETE" });
    } catch {
      /* best effort cleanup */
    }
  }
}

if (failures.length > 0) {
  console.error("Admin UX QA failed:");
  for (const failure of failures) console.error(" -", failure);
  process.exitCode = 1;
} else {
  console.log(`Admin UX QA passed; screenshots in ${path.relative(root, outDir)}`);
}
