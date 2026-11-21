import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ListResponse } from "@malsa/shared";
import { createApp, type BuiltApp } from "../src/app.js";

/**
 * Schema of migration v1 exactly as it shipped before the OAuth/accounts
 * migration. The fixture writes it by hand (plus a `_migrations` row) so
 * `openDatabase` is forced to run the v2 rebuild on real legacy data.
 */
const V1_SCHEMA = `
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
`;

const LEGACY_TIME = "2021-01-01T00:00:00.000Z";

function createLegacyDatabase(dbPath: string): void {
  const db = new DatabaseSync(dbPath);
  db.exec(V1_SCHEMA);
  db.exec("CREATE TABLE _migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)");
  db.prepare("INSERT INTO _migrations (version, applied_at) VALUES (1, ?)").run(LEGACY_TIME);

  db.prepare(
    `INSERT INTO posts
       (slug, title, summary, content, cover_url, cover_tone, status, featured,
        word_count, views, created_at, updated_at, published_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    "legacy-post",
    "旧文章",
    "旧摘要",
    "旧正文内容",
    "",
    "iris",
    "published",
    1,
    42,
    7,
    LEGACY_TIME,
    LEGACY_TIME,
    LEGACY_TIME,
  );
  db.prepare(
    `INSERT INTO posts
       (slug, title, summary, content, status, featured, word_count, views, created_at, updated_at, published_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    "legacy-draft",
    "旧草稿",
    "",
    "草稿正文",
    "draft",
    0,
    4,
    0,
    LEGACY_TIME,
    LEGACY_TIME,
    null,
  );

  db.prepare("INSERT INTO tags (name, slug) VALUES (?, ?)").run("旧标签", "legacy-tag");
  db.prepare("INSERT INTO post_tags (post_id, tag_id) VALUES (1, 1)").run();
  db.prepare("INSERT INTO likes (post_id, visitor_hash, created_at) VALUES (1, ?, ?)").run(
    "legacy-visitor",
    LEGACY_TIME,
  );

  // One approved and one pending legacy comment, both by guests.
  db.prepare(
    `INSERT INTO comments (post_id, author, email, website, content, status, ip_hash, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    1,
    "老访客",
    "old@example.com",
    "https://old.example",
    "旧评论内容",
    "approved",
    "legacy-ip-hash",
    LEGACY_TIME,
  );
  db.prepare(
    `INSERT INTO comments (post_id, author, email, website, content, status, ip_hash, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(1, "等待审核的访客", null, null, "待审核旧评论", "pending", null, LEGACY_TIME);

  // Legacy settings (stored as JSON values). v3 upgrades the old pre-moderation
  // default to the same-site auto-approve default used today.
  db.prepare("INSERT INTO settings (key, value) VALUES (?, ?)").run(
    "commentAutoApprove",
    "false",
  );
  db.prepare("INSERT INTO settings (key, value) VALUES (?, ?)").run(
    "siteTitle",
    '"Legacy Title"',
  );

  // Legacy username/password auth rows must be dropped by the migration.
  db.prepare("INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)").run(
    "admin",
    "scrypt:deadbeef:deadbeef",
    LEGACY_TIME,
  );
  db.prepare(
    "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, 1, ?, ?)",
  ).run("legacy-token-hash", LEGACY_TIME, LEGACY_TIME);
  db.close();
}

describe("legacy v1 database migration", () => {
  let dir: string;
  let built: BuiltApp;
  let legacyDbPath: string;

  beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), "malsa-migration-test-"));
    legacyDbPath = path.join(dir, "legacy.db");
    createLegacyDatabase(legacyDbPath);
    built = await createApp({
      logger: false,
      config: {
        rootDir: dir,
        dbPath: legacyDbPath,
        uploadDir: path.join(dir, "uploads"),
        authSecret: "test-secret",
        setupToken: "",
        allowDevLogin: true,
        rateLimitEnabled: false,
        seedMode: "none",
        seedOnEmpty: false,
        webOrigin: "",
        siteUrl: "",
        publicOrigin: "",
        serveWeb: false,
        production: false,
      },
    });
  });

  afterAll(async () => {
    await built.app.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it("applies migration v2 on top of v1", () => {
    const rows = built.db
      .prepare("SELECT version FROM _migrations ORDER BY version")
      .all() as { version: number }[];
    const versions = rows.map((row) => Number(row.version));
    // The fixture already claimed v1, so v2 (and any later migration) must have
    // been applied on top of the legacy schema.
    expect(versions[0]).toBe(1);
    expect(versions).toContain(2);
    expect(new Set(versions).size).toBe(versions.length);
    expect(versions).toEqual([...versions].sort((a, b) => a - b));

    const tableNames = (
      built.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as {
        name: string;
      }[]
    ).map((row) => row.name);
    expect(tableNames).toContain("accounts");
    expect(tableNames).toContain("oauth_accounts");
    expect(tableNames).toContain("auth_providers");
    expect(tableNames).toContain("comment_likes");
    expect(tableNames).not.toContain("users");
    expect(tableNames).not.toContain("comments_legacy");
  });

  it("preserves settings and upgrades the legacy pre-moderation default", () => {
    const settings = built.store.getSettings();
    expect(settings.siteTitle).toBe("Legacy Title");
    expect(settings.commentAutoApprove).toBe(true);
  });

  it("preserves posts, tags and engagement counters", () => {
    const post = built.store.getPostBySlug("legacy-post")!;
    expect(post.title).toBe("旧文章");
    expect(post.content).toBe("旧正文内容");
    expect(post.status).toBe("published");
    expect(post.featured).toBe(true);
    expect(post.wordCount).toBe(42);
    expect(post.views).toBe(7);
    expect(post.likes).toBe(1);
    expect(post.commentCount).toBe(1);
    expect(post.tags.map((tag) => tag.slug)).toEqual(["legacy-tag"]);

    const draft = built.store.getPostBySlug("legacy-draft")!;
    expect(draft.status).toBe("draft");
    expect(draft.publishedAt).toBeNull();
  });

  it("migrates legacy comments into the unified model", () => {
    const approved = built.store.listComments({
      targetType: "post",
      targetId: 1,
      page: 1,
      pageSize: 10,
    });
    expect(approved.total).toBe(1);
    const comment = approved.items[0]!;
    expect(comment.content).toBe("旧评论内容");
    expect(comment.parentId).toBeNull();
    expect(comment.targetType).toBe("post");
    expect(comment.author).toMatchObject({
      id: null,
      displayName: "老访客",
      role: "guest",
      isAdmin: false,
    });
    expect(comment.likeCount).toBe(0);

    const admin = built.store.listAdminComments({ page: 1, pageSize: 10 });
    expect(admin.total).toBe(2);
    const statuses = admin.items.map((item) => item.status).sort();
    expect(statuses).toEqual(["approved", "pending"]);
    expect(admin.items.every((item) => item.targetType === "post")).toBe(true);
    expect(admin.items.every((item) => item.targetId === 1)).toBe(true);
    expect(admin.items.every((item) => item.targetSlug === "legacy-post")).toBe(true);
    expect(admin.items.every((item) => item.targetLabel === "旧文章")).toBe(true);
  });

  it("leaves auth uninitialized and still requires setup", async () => {
    expect(built.store.countAccounts()).toBe(0);
    expect(built.store.countAdmins()).toBe(0);
    expect(built.store.isAuthInitialized()).toBe(false);

    const setup = await built.app.inject({ method: "GET", url: "/api/setup" });
    expect(setup.statusCode).toBe(200);
    const data = setup.json<{ data: { needsSetup: boolean; initialized: boolean } }>().data;
    expect(data.needsSetup).toBe(true);
    expect(data.initialized).toBe(false);

    const me = await built.app.inject({ method: "GET", url: "/api/auth/me" });
    expect(me.json<{ data: { user: null } }>().data.user).toBeNull();
  });

  it("serves migrated content through the public API", async () => {
    const list = await built.app.inject({ method: "GET", url: "/api/posts?pageSize=10" });
    expect(list.statusCode).toBe(200);
    const body = list.json<ListResponse<{ slug: string }>>();
    expect(body.data.map((post) => post.slug)).toEqual(["legacy-post"]);
    expect(body.meta.total).toBe(1);

    const comments = await built.app.inject({
      method: "GET",
      url: "/api/posts/legacy-post/comments",
    });
    expect(comments.statusCode).toBe(200);
    const commentsBody = comments.json<ListResponse<{ content: string }>>();
    expect(commentsBody.data.map((comment) => comment.content)).toEqual(["旧评论内容"]);

    const rss = await built.app.inject({ method: "GET", url: "/rss.xml" });
    expect(rss.statusCode).toBe(200);
    expect(rss.body).toContain("旧文章");
  });

  it("allows a fresh admin to be claimed after the migration", async () => {
    const login = await built.app.inject({
      method: "POST",
      url: "/api/auth/dev-login",
      payload: { role: "admin" },
    });
    expect(login.statusCode).toBe(200);
    expect(built.store.isAuthInitialized()).toBe(true);
  });
});
