import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export type Db = DatabaseSync;

interface Migration {
  version: number;
  sql: string;
}

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    sql: `
      CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE sessions (
        token_hash TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );
      CREATE INDEX sessions_expires ON sessions(expires_at);

      CREATE TABLE posts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slug TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        summary TEXT NOT NULL DEFAULT '',
        content TEXT NOT NULL DEFAULT '',
        cover_url TEXT NOT NULL DEFAULT '',
        cover_tone TEXT NOT NULL DEFAULT 'aurora',
        status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
        featured INTEGER NOT NULL DEFAULT 0,
        word_count INTEGER NOT NULL DEFAULT 0,
        views INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        published_at TEXT
      );
      CREATE INDEX posts_status_published ON posts(status, published_at DESC);
      CREATE INDEX posts_featured ON posts(featured);

      CREATE TABLE tags (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        slug TEXT NOT NULL UNIQUE
      );

      CREATE TABLE post_tags (
        post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
        tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
        PRIMARY KEY (post_id, tag_id)
      );
      CREATE INDEX post_tags_tag ON post_tags(tag_id);

      CREATE TABLE comments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
        author TEXT NOT NULL,
        email TEXT,
        website TEXT,
        content TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
        ip_hash TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX comments_post_status ON comments(post_id, status, created_at);
      CREATE INDEX comments_status ON comments(status);

      CREATE TABLE likes (
        post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
        visitor_hash TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (post_id, visitor_hash)
      );

      CREATE TABLE view_events (
        post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
        visitor_hash TEXT NOT NULL,
        day TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (post_id, visitor_hash, day)
      );
      CREATE INDEX view_events_day ON view_events(day);

      CREATE TABLE settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `,
  },
  {
    version: 2,
    sql: `
      /* ── external accounts (OAuth only) ─────────────────────────────── */
      CREATE TABLE accounts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        display_name TEXT NOT NULL,
        avatar_url TEXT NOT NULL DEFAULT '',
        bio TEXT NOT NULL DEFAULT '',
        role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
        disabled INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE oauth_accounts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        provider TEXT NOT NULL,
        provider_subject TEXT NOT NULL,
        email TEXT,
        email_verified INTEGER NOT NULL DEFAULT 0,
        username TEXT,
        avatar_url TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        UNIQUE (provider, provider_subject)
      );
      CREATE INDEX oauth_accounts_account ON oauth_accounts(account_id);
      CREATE INDEX oauth_accounts_email ON oauth_accounts(email);

      CREATE TABLE auth_providers (
        provider TEXT PRIMARY KEY,
        enabled INTEGER NOT NULL DEFAULT 0,
        client_id TEXT NOT NULL DEFAULT '',
        client_secret_encrypted TEXT,
        extra_encrypted TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      /* ── rebuild auth sessions around accounts ──────────────────────── */
      DROP TABLE sessions;

      CREATE TABLE sessions (
        token_hash TEXT PRIMARY KEY,
        account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );
      CREATE INDEX sessions_expires ON sessions(expires_at);

      DROP TABLE users;

      /* ── unified comments (article comments + guestbook) ────────────── */
      ALTER TABLE comments RENAME TO comments_legacy;

      CREATE TABLE comments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        target_type TEXT NOT NULL CHECK (target_type IN ('post', 'guestbook')),
        target_id INTEGER NOT NULL,
        parent_id INTEGER REFERENCES comments(id) ON DELETE CASCADE,
        account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
        author_name TEXT NOT NULL DEFAULT '',
        content TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
        ip_hash TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      INSERT INTO comments
        (id, target_type, target_id, parent_id, account_id, author_name, content, status, ip_hash, created_at, updated_at)
      SELECT
        id, 'post', post_id, NULL, NULL, author, content, status, ip_hash, created_at, created_at
      FROM comments_legacy;

      DROP TABLE comments_legacy;

      CREATE INDEX comments_target_status ON comments(target_type, target_id, status, created_at);
      CREATE INDEX comments_status ON comments(status);
      CREATE INDEX comments_parent ON comments(parent_id);

      CREATE TABLE comment_likes (
        comment_id INTEGER NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
        account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        PRIMARY KEY (comment_id, account_id)
      );
    `,
  },
  {
    version: 3,
    sql: `
      /* OAuth users are same-site accounts, so direct posting replaces the old
         anonymous pre-moderation default. Admins can flip the setting in the UI. */
      UPDATE settings SET value = 'true' WHERE key = 'commentAutoApprove' AND value = 'false';
    `,
  },
  {
    version: 4,
    sql: `
      CREATE TABLE polls (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        poll_key TEXT NOT NULL UNIQUE,
        post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
        question TEXT NOT NULL,
        allow_multiple INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX polls_post ON polls(post_id);

      CREATE TABLE poll_options (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        poll_id INTEGER NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
        option_key TEXT NOT NULL,
        label TEXT NOT NULL,
        position INTEGER NOT NULL,
        UNIQUE (poll_id, option_key)
      );
      CREATE INDEX poll_options_poll ON poll_options(poll_id);

      CREATE TABLE poll_votes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        poll_id INTEGER NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
        option_id INTEGER NOT NULL REFERENCES poll_options(id) ON DELETE CASCADE,
        account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        UNIQUE (poll_id, option_id, account_id)
      );
      CREATE INDEX poll_votes_poll ON poll_votes(poll_id);
      CREATE INDEX poll_votes_account ON poll_votes(account_id);
    `,
  },
];

export function openDatabase(dbPath: string): Db {
  if (dbPath !== ":memory:") {
    mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA foreign_keys = ON");
  if (dbPath !== ":memory:") db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA synchronous = NORMAL");
  db.exec("PRAGMA busy_timeout = 5000");
  migrate(db);
  return db;
}

function migrate(db: Db): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS _migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    )
  `);
  const rows = db.prepare("SELECT version FROM _migrations").all() as { version: number }[];
  let current = 0;
  for (const row of rows) current = Math.max(current, Number(row.version));

  for (const migration of MIGRATIONS) {
    if (migration.version <= current) continue;
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(migration.sql);
      db.prepare("INSERT INTO _migrations (version, applied_at) VALUES (?, ?)").run(
        migration.version,
        new Date().toISOString(),
      );
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
}

export function transaction<T>(db: Db, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

/** Convert a possibly-bigint rowid to a number. */
export function rowId(value: number | bigint | undefined): number {
  return Number(value ?? 0);
}
