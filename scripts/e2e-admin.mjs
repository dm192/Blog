#!/usr/bin/env node
/**
 * Minimal browser-level check of the admin flow: authenticate with the local
 * dev login (ALLOW_DEV_LOGIN=1), open "new post", fill the editor and save a
 * draft, then verify it in the admin list and delete it again through the API.
 *
 *   node scripts/e2e-admin.mjs [baseUrl]
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { spawn } from "node:child_process";
import { resolveChromePath } from "./lib/chrome.mjs";

const baseUrl = process.argv[2] ?? "http://127.0.0.1:8787";
const chromePath = resolveChromePath();
const port = 9445;
const profile = mkdtempSync(path.join(tmpdir(), "malsa-e2e-"));
const title = `E2E 自动测试文章 ${new Date().toISOString().slice(11, 19)}`;

const chrome = spawn(
  chromePath,
  [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    "about:blank",
  ],
  { stdio: "ignore" },
);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function connect(wsUrl) {
  const socket = new WebSocket(wsUrl);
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

let target;
for (let attempt = 0; attempt < 60; attempt += 1) {
  try {
    target = await (
      await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })
    ).json();
    break;
  } catch {
    await wait(250);
  }
}
if (!target) {
  chrome.kill();
  throw new Error("Chrome did not start");
}

const { socket, send } = await connect(target.webSocketDebuggerUrl);
await send("Page.enable");
await send("Runtime.enable");
await send("Page.navigate", { url: `${baseUrl}/login?theme=dark&intro=0` });
await wait(1800);

const evaluate = async (expression) => {
  const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result?.value;
};

const fill = (selector, value) =>
  evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    setter.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);

const clickText = (text) =>
  evaluate(`(() => {
    const el = [...document.querySelectorAll('button, a')].find((node) => node.textContent.trim() === ${JSON.stringify(text)});
    if (!el) return false;
    el.click();
    return true;
  })()`);

try {
  const devStatus = await fetch(`${baseUrl}/api/auth/dev-login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ role: "admin" }),
  });
  if (!devStatus.ok) {
    throw new Error("dev login is disabled; start the server with ALLOW_DEV_LOGIN=1");
  }
  const devCookie = (devStatus.headers.get("set-cookie") ?? "").split(";")[0];
  await send("Network.enable");
  await send("Network.setCookie", {
    name: "malsa_session",
    value: devCookie.split("=").slice(1).join("="),
    domain: new URL(baseUrl).hostname,
    path: "/",
    httpOnly: true,
    sameSite: "Lax",
  });
  await send("Page.navigate", { url: `${baseUrl}/admin?theme=dark&intro=0` });
  await wait(2800);
  const afterLogin = await evaluate("location.pathname + '|' + document.body.innerText.slice(0, 60)");
  console.log("dev login →", afterLogin);
  if (!afterLogin.startsWith("/admin")) {
    throw new Error("dev login did not reach the dashboard");
  }

  await send("Page.navigate", { url: `${baseUrl}/admin/posts/new?theme=dark` });
  await wait(2600);
  await fill(".editor-title", title);
  await fill(".editor-textarea", "## E2E 小节\n\n这是浏览器自动测试写入的草稿内容。");
  await wait(400);
  const beforeSave = await evaluate("document.querySelector('.editor-title')?.value ?? ''");
  if (beforeSave !== title) throw new Error("title input did not update");

  await clickText("存为草稿");
  await wait(2600);
  const afterSave = await evaluate(
    "JSON.stringify({ path: location.pathname, body: document.body.innerText.slice(0, 400) })",
  );
  console.log("save →", afterSave.slice(0, 220));
  const saved = JSON.parse(afterSave);
  if (!/\/admin\/posts\/\d+\/edit/.test(saved.path)) {
    throw new Error(`save did not navigate to the edit page (${saved.path})`);
  }

  // Verify through the API, then clean up.
  const loginResponse = await fetch(`${baseUrl}/api/auth/dev-login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ role: "admin" }),
  });
  const cookie = (loginResponse.headers.get("set-cookie") ?? "").split(";")[0];
  const list = await (
    await fetch(`${baseUrl}/api/admin/posts?pageSize=50`, { headers: { cookie } })
  ).json();
  const found = list.data.find((post) => post.title === title);
  if (!found) throw new Error("created draft was not found through the admin API");
  const removed = await fetch(`${baseUrl}/api/admin/posts/${found.id}`, {
    method: "DELETE",
    headers: { cookie },
  });
  if (!removed.ok) throw new Error("cleanup failed");
  console.log(`created draft id=${found.id} via the browser, deleted it again ✓`);
  console.log("Admin browser flow passed.");
} catch (error) {
  console.error("Admin browser flow failed:", error.message);
  process.exitCode = 1;
} finally {
  socket.close();
  chrome.kill();
}
