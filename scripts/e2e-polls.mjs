#!/usr/bin/env node
/**
 * Browser-level poll QA:
 * - creates a published post with single- and multi-choice poll blocks
 * - anonymous article: login gates, no tallies
 * - dev member votes, changes the single vote, submits a multi vote
 * - admin editor: poll manager is present and the composer can insert a poll
 * - cleans the temporary post up through the API
 *
 *   ALLOW_DEV_LOGIN=1 server; node scripts/e2e-polls.mjs http://127.0.0.1:8788
 */
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { spawn } from "node:child_process";
import { resolveChromePath } from "./lib/chrome.mjs";

const root = path.resolve(import.meta.dirname, "..");
const baseUrl = process.argv[2] ?? "http://127.0.0.1:8788";
const outDir = path.join(root, ".artifacts", "polls");
const port = Number(process.env.CHROME_DEBUG_PORT ?? 9337);
const profile = mkdtempSync(path.join(tmpdir(), "malsa-polls-"));
const chromePath = resolveChromePath();
mkdirSync(outDir, { recursive: true });

const stamp = Date.now().toString(36).slice(-6);
const singleKey = `p_e2e${stamp}`;
const multiKey = `p_e2emulti${stamp}`;
const title = `E2E 投票文章 ${stamp}`;
const single = {
  key: singleKey,
  question: "E2E：你更喜欢哪种阅读节奏？",
  allowMultiple: false,
  options: [
    { key: `o_slow${stamp}`, label: "慢慢读" },
    { key: `o_fast${stamp}`, label: "快速浏览" },
  ],
};
const multi = {
  key: multiKey,
  question: "E2E：你会在哪些场景阅读？",
  allowMultiple: true,
  options: [
    { key: `o_morning${stamp}`, label: "早上" },
    { key: `o_evening${stamp}`, label: "晚上" },
    { key: `o_weekend${stamp}`, label: "周末" },
  ],
};

function block(definition) {
  return ["```poll", JSON.stringify(definition, null, 2), "```"].join("\n");
}

const markdown = [
  "## E2E 阅读投票",
  "",
  "这是自动测试创建的投票文章。",
  "",
  block(single),
  "",
  block(multi),
].join("\n");

const chrome = spawn(
  chromePath,
  [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--hide-scrollbars",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    "about:blank",
  ],
  { stdio: "ignore" },
);

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function devLogin(role) {
  const response = await fetch(`${baseUrl}/api/auth/dev-login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ role }),
  });
  if (!response.ok) throw new Error(`dev login failed: ${response.status}`);
  return (response.headers.get("set-cookie") ?? "").split(";")[0];
}

async function api(pathname, init = {}) {
  const response = await fetch(`${baseUrl}${pathname}`, init);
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

async function connect(wsUrl) {
  const socket = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  let id = 0;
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
      id += 1;
      pending.set(id, resolve);
      socket.send(JSON.stringify({ id, method, params }));
    });
  return { socket, send, issues };
}

let postId = null;
let page = null;
const failures = [];

try {
  const adminCookie = await devLogin("admin");
  const memberCookie = await devLogin("member");
  const created = await api("/api/admin/posts", {
    method: "POST",
    headers: { "content-type": "application/json", cookie: adminCookie },
    body: JSON.stringify({ title, content: markdown, status: "published" }),
  });
  if (created.response.status !== 201) {
    throw new Error(`could not create poll post: ${created.response.status}`);
  }
  postId = created.body.data.id;
  const slug = created.body.data.slug;
  const articleUrl = `${baseUrl}/posts/${encodeURIComponent(slug)}?theme=dark&intro=0`;

  await waitForChrome();
  const target = await (
    await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })
  ).json();
  const { socket, send, issues } = await connect(target.webSocketDebuggerUrl);
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1280,
    height: 1200,
    deviceScaleFactor: 1,
    mobile: false,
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
  const clickText = (selector, text) =>
    evaluate(`(() => {
      const root = document.querySelector(${JSON.stringify(selector)});
      if (!root) return false;
      const target = [...root.querySelectorAll('button')].find((node) =>
        node.textContent.includes(${JSON.stringify(text)}),
      );
      if (!target) return false;
      target.click();
      return true;
    })()`);

  await send("Page.navigate", { url: articleUrl });
  await wait(2800);
  const anon = await evaluate(
    "JSON.stringify({ polls: document.querySelectorAll('.poll-embed').length, gates: document.querySelectorAll('.poll-embed__gate').length, counts: document.querySelectorAll('.poll-embed__option-count').length })",
  );
  console.log("anonymous:", anon);
  if (!String(anon).includes('"polls":2')) failures.push("anonymous article did not render two polls");
  if (!String(anon).includes('"gates":2')) failures.push("anonymous poll did not show login gates");
  if (!String(anon).includes('"counts":0')) failures.push("anonymous poll exposed tallies");
  await shot("poll-anonymous");

  // Member session, then reload the article.
  await evaluate(
    "fetch('/api/auth/dev-login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ role: 'member' }) }).then((response) => response.status)",
  );
  await send("Page.reload");
  await wait(2600);

  const singlePoll = "document.querySelectorAll('.poll-embed')[0]";
  const multiPoll = "document.querySelectorAll('.poll-embed')[1]";
  await evaluate(`(() => {
    const poll = ${singlePoll};
    poll.querySelector('input').click();
    const button = [...poll.querySelectorAll('button')].find((node) => node.textContent.includes('投一票'));
    button?.click();
    return true;
  })()`);
  await wait(1500);
  const firstVote = await evaluate(`JSON.stringify({
    counts: [...${singlePoll}.querySelectorAll('.poll-embed__option-count')].map((node) => node.textContent),
    update: [...${singlePoll}.querySelectorAll('button')].some((node) => node.textContent.includes('更新投票')),
  })`);
  console.log("single vote:", firstVote);
  if (!String(firstVote).includes('"update":true')) failures.push("single vote did not reveal results");
  await shot("poll-voted");

  await evaluate(`(() => {
    const poll = ${singlePoll};
    const inputs = [...poll.querySelectorAll('input')];
    inputs[1].click();
    const button = [...poll.querySelectorAll('button')].find((node) => node.textContent.includes('更新投票'));
    button?.click();
    return true;
  })()`);
  await wait(1400);
  const changed = await evaluate(
    `JSON.stringify([...${singlePoll}.querySelectorAll('.poll-embed__option-count')].map((node) => node.textContent))`,
  );
  console.log("single change:", changed);
  if (!String(changed).includes("0 票")) failures.push("single vote change did not replace the old vote");

  await evaluate(`(() => {
    const poll = ${multiPoll};
    const inputs = [...poll.querySelectorAll('input')];
    inputs[0].click();
    inputs[2].click();
    const button = [...poll.querySelectorAll('button')].find((node) => node.textContent.includes('投一票'));
    button?.click();
    return true;
  })()`);
  await wait(1500);
  const multiVote = await evaluate(
    `JSON.stringify({ counts: [...${multiPoll}.querySelectorAll('.poll-embed__option-count')].map((node) => node.textContent) })`,
  );
  console.log("multi vote:", multiVote);
  if (!/"counts":\["[^"]*票/.test(String(multiVote))) {
    failures.push("multi-choice poll did not render results");
  }
  await shot("poll-multi");

  // Editor: admin session, manager present, composer opens.
  await send("Network.setCookie", {
    name: "malsa_session",
    value: adminCookie.split("=").slice(1).join("="),
    domain: "127.0.0.1",
    path: "/",
    httpOnly: true,
    sameSite: "Lax",
  });
  await send("Page.navigate", { url: `${baseUrl}/admin/posts/${postId}/edit?theme=dark&intro=0` });
  await wait(2800);
  const editor = await evaluate(
    "JSON.stringify({ manager: !!document.querySelector('.poll-manager'), items: document.querySelectorAll('.poll-manager__item').length, button: !!document.querySelector('.editor-toolbar__button--poll') })",
  );
  console.log("editor:", editor);
  if (!String(editor).includes('"manager":true')) failures.push("editor poll manager missing");
  await evaluate("document.querySelector('.poll-manager')?.scrollIntoView({ block: 'center' })");
  await wait(400);
  await shot("poll-editor-manager");
  await evaluate("document.querySelector('.editor-toolbar__button--poll')?.click()");
  await wait(600);
  const dialog = await evaluate(
    "JSON.stringify({ open: !!document.querySelector('.poll-dialog'), rows: document.querySelectorAll('.poll-dialog__option-row').length })",
  );
  console.log("composer:", dialog);
  if (!String(dialog).includes('"open":true')) failures.push("poll composer did not open");
  await shot("poll-composer");

  // Fill and insert a third poll through the real composer, then save the post.
  const filled = await evaluate(`(() => {
    const root = document.querySelector('.poll-dialog');
    if (!root) return false;
    const inputs = [...root.querySelectorAll('input.dl-input__control')];
    const values = ['E2E：第三个投票', '选项甲', '选项乙'];
    inputs.forEach((input, index) => {
      if (index >= values.length) return;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, values[index]);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    return inputs.length >= 3;
  })()`);
  await wait(300);
  await evaluate(`(() => {
    const root = document.querySelector('.poll-dialog');
    const button = [...root.querySelectorAll('button')].find((node) => node.textContent.trim() === '插入投票');
    button?.click();
    return !!button;
  })()`);
  await wait(700);
  const inserted = await evaluate(
    "JSON.stringify({ blocks: (document.querySelector('.editor-textarea')?.value.match(/```poll/g) || []).length, dialog: !!document.querySelector('.poll-dialog') })",
  );
  console.log("inserted:", filled, inserted);
  if (!String(inserted).includes('"blocks":3')) failures.push("composer did not insert a third poll block");
  await evaluate(`(() => {
    const button = [...document.querySelectorAll('.editor-savebar button')].find((node) =>
      node.textContent.includes('保存并发布'),
    );
    button?.click();
    return !!button;
  })()`);
  await wait(2400);
  const savedPost = await api(`/api/admin/posts/${postId}`, {
    headers: { cookie: adminCookie },
  });
  const pollBlocks = (savedPost.body?.data?.content?.match(/```poll/g) ?? []).length;
  console.log("saved poll blocks:", pollBlocks);
  if (pollBlocks !== 3) failures.push("saved post does not contain three poll blocks");

  if (issues.length > 0) failures.push(...issues.slice(0, 5));

  console.log("polls QA passed");
  socket.close();
  await fetch(`http://127.0.0.1:${port}/json/close/${target.id}`).catch(() => undefined);
} catch (error) {
  failures.push(error instanceof Error ? error.message : String(error));
} finally {
  chrome.kill();
  if (postId !== null) {
    try {
      const adminCookie = await devLogin("admin");
      await fetch(`${baseUrl}/api/admin/posts/${postId}`, {
        method: "DELETE",
        headers: { cookie: adminCookie },
      });
    } catch {
      /* best effort cleanup */
    }
  }
  if (page) page.close();
}

if (failures.length > 0) {
  console.error("Poll QA failed:");
  for (const failure of failures) console.error(" -", failure);
  process.exitCode = 1;
} else {
  console.log(`Poll QA passed; screenshots in ${path.relative(root, outDir)}`);
}
