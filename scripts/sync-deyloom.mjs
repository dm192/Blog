#!/usr/bin/env node
/**
 * Refresh the vendored DeyloomUI build from a local checkout of the upstream
 * repository (https://github.com/dm192/DeyloomUI).
 *
 *   node scripts/sync-deyloom.mjs
 *   node scripts/sync-deyloom.mjs --from D:/Projects/DynUI
 *   node scripts/sync-deyloom.mjs --from ../DynUI --build
 */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { execSync } from "node:child_process";

const root = path.resolve(import.meta.dirname, "..");
const vendorDir = path.join(root, "vendor", "deyloom-react");
const args = process.argv.slice(2);

function argValue(name) {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}

const shouldBuild = args.includes("--build");

function findSource() {
  const explicit = argValue("--from");
  const candidates = explicit
    ? [path.resolve(process.cwd(), explicit)]
    : [path.resolve(root, "..", "DynUI"), "D:/Projects/DynUI"].filter(Boolean);

  for (const candidate of candidates) {
    const packageFile = path.join(candidate, "packages", "react", "package.json");
    if (existsSync(packageFile)) {
      const meta = JSON.parse(readFileSync(packageFile, "utf8"));
      if (meta.name === "@deyloom/react") return candidate;
    }
  }
  throw new Error(
    `找不到 DeyloomUI 源码仓库。请用 --from 指定路径（例如 D:/Projects/DynUI）。已尝试：\n${candidates.join("\n")}`,
  );
}

function copyDirectory(source, destination) {
  mkdirSync(destination, { recursive: true });
  for (const entry of readdirSync(source)) {
    const sourcePath = path.join(source, entry);
    const destinationPath = path.join(destination, entry);
    if (statSync(sourcePath).isDirectory()) {
      copyDirectory(sourcePath, destinationPath);
    } else {
      cpSync(sourcePath, destinationPath);
    }
  }
}

try {
  const sourceRoot = findSource();
  console.log(`[sync:deyloom] 源码仓库：${sourceRoot}`);

  if (shouldBuild) {
    console.log("[sync:deyloom] 构建 @deyloom/react …");
    execSync("npm run build --workspace=@deyloom/react", { cwd: sourceRoot, stdio: "inherit" });
  } else {
    const dist = path.join(sourceRoot, "packages", "react", "dist");
    if (!existsSync(dist)) {
      console.log("[sync:deyloom] 未找到 dist，自动执行构建 …");
      execSync("npm run build --workspace=@deyloom/react", { cwd: sourceRoot, stdio: "inherit" });
    }
  }

  const reactPackage = path.join(sourceRoot, "packages", "react");
  const dist = path.join(reactPackage, "dist");
  if (!existsSync(dist)) throw new Error(`构建产物不存在：${dist}`);

  rmSync(vendorDir, { recursive: true, force: true });
  mkdirSync(vendorDir, { recursive: true });
  cpSync(path.join(reactPackage, "package.json"), path.join(vendorDir, "package.json"));
  for (const file of ["LICENSE", "TRADEMARK.md"]) {
    const candidate = path.join(reactPackage, file);
    const fallback = path.join(sourceRoot, file);
    if (existsSync(candidate)) cpSync(candidate, path.join(vendorDir, file));
    else if (existsSync(fallback)) cpSync(fallback, path.join(vendorDir, file));
  }
  copyDirectory(dist, path.join(vendorDir, "dist"));

  writeFileSync(
    path.join(vendorDir, "VENDOR.md"),
    `# Vendored DeyloomUI build

This directory contains the built distribution of the DeyloomUI React library,
vendored because \`@deyloom/react\` is not published to the public npm registry.

- Upstream: https://github.com/dm192/DeyloomUI (MIT)
- Synced from local checkout: \`${sourceRoot}\`
- Synced at: ${new Date().toISOString()}
- Contents: \`package.json\`, \`dist/\` (JS/CJS/types/CSS + sourcemaps), \`LICENSE\`, \`TRADEMARK.md\`

Refresh again with:

\`\`\`bash
node scripts/sync-deyloom.mjs --from ${sourceRoot}
\`\`\`

The Deyloom name, wordmark and logo assets are not part of the MIT license. This
blog credits the library textually ("Built with DeyloomUI") and ships its own
brand mark.
`,
  );

  console.log(`[sync:deyloom] 已同步到 ${vendorDir}`);
  console.log("[sync:deyloom] 提示：npm install 后需重启 dev server。");
} catch (error) {
  console.error("[sync:deyloom] 失败：", error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
