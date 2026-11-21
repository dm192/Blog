import { existsSync, rmSync } from "node:fs";
import process from "node:process";
import { loadConfig } from "../config.js";
import { openDatabase } from "../db.js";
import { seedDatabase } from "../seed.js";
import { createStore } from "../store.js";

const config = loadConfig();

for (const suffix of ["", "-wal", "-shm"]) {
  const file = `${config.dbPath}${suffix}`;
  if (existsSync(file)) rmSync(file, { force: true });
}

const db = openDatabase(config.dbPath);
const store = createStore(db);
seedDatabase(store, config);
db.close();

console.log(`[seed:reset] database recreated: ${config.dbPath}`);
console.log(`[seed:reset] seed mode: ${config.seedMode}`);
console.log("[seed:reset] no account is pre-created: open /setup to claim the first admin via OAuth.");
console.log("[seed:reset] done. Start the site again with npm run dev.");
process.exit(0);
