import { existsSync, rmSync } from "node:fs";
import process from "node:process";
import { loadConfig } from "../config.js";
import { openDatabase } from "../db.js";
import { setupTokenPath } from "../oauth/security.js";

const config = loadConfig();
const db = openDatabase(config.dbPath);

db.exec(`
  DELETE FROM comment_likes;
  DELETE FROM sessions;
  DELETE FROM oauth_accounts;
  DELETE FROM accounts;
  DELETE FROM auth_providers;
  DELETE FROM meta WHERE key = 'auth_initialized';
`);

const tokenPath = setupTokenPath(config);
if (existsSync(tokenPath)) rmSync(tokenPath, { force: true });
db.close();

console.log("[auth:reset] accounts, OAuth links, sessions and provider configs removed.");
console.log("[auth:reset] posts, comments and guestbook messages are preserved.");
console.log("[auth:reset] restart the API and open /setup to create the first admin again.");
process.exit(0);
