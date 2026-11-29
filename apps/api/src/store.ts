import {
  COVER_TONES,
  mergeSiteSettings,
  pickCoverTone,
  slugify,
  uniqueSlug,
  type AccountProfile,
  type AccountRole,
  type AdminComment,
  type AdminStats,
  type AdminTotals,
  type ArchivePost,
  type ArchiveYear,
  type CommentAuthor,
  type CommentItem,
  type CommentLikeResult,
  type CommentStatus,
  type CommentTargetType,
  type CoverTone,
  type LikeResult,
  type LinkedProvider,
  type OAuthProfile,
  type OAuthProvider,
  type PollDefinition,
  type PostInput,
  type PostSort,
  type PostStatus,
  type PostSummary,
  type SiteSettings,
  type SiteStats,
  type Tag,
  type TagWithCount,
  type ViewTrendPoint,
} from "@malsa/shared";
import { transaction, type Db } from "./db.js";

export interface PostWithContent extends PostSummary {
  content: string;
}

export interface ListPostsOptions {
  page: number;
  pageSize: number;
  tag?: string;
  q?: string;
  featured?: boolean;
  status?: PostStatus | "all";
  includeDrafts?: boolean;
  sort?: PostSort;
}

export interface PagedResult<T> {
  items: T[];
  total: number;
}

export interface CreatePostArgs {
  input: PostInput;
  slug: string;
  wordCount: number;
  polls?: PollDefinition[];
  createdAt?: string;
  publishedAt?: string | null;
}

export interface UpdatePostArgs {
  input: PostInput;
  slug: string;
  wordCount: number;
  polls?: PollDefinition[];
}

export interface PollRecord {
  id: number;
  pollKey: string;
  postId: number;
  postStatus: PostStatus;
  question: string;
  allowMultiple: boolean;
  createdAt: string;
  updatedAt: string;
  options: Array<{ id: number; key: string; label: string; position: number }>;
}

export interface PollTally {
  totalVoters: number;
  counts: Map<number, number>;
}

export interface CreateCommentArgs {
  targetType: CommentTargetType;
  targetId: number;
  parentId: number | null;
  accountId: number | null;
  authorName: string;
  content: string;
  status: CommentStatus;
  ipHash: string | null;
  createdAt?: string;
}

export interface StoredProviderConfig {
  provider: OAuthProvider;
  enabled: boolean;
  clientId: string;
  clientSecretEncrypted: string | null;
  extraEncrypted: string | null;
}

export interface CreateAccountArgs {
  displayName: string;
  avatarUrl?: string;
  bio?: string;
  role: AccountRole;
}

interface PostRow {
  id: number;
  slug: string;
  title: string;
  summary: string;
  content: string;
  cover_url: string;
  cover_tone: string;
  status: string;
  featured: number;
  word_count: number;
  views: number;
  created_at: string;
  updated_at: string;
  published_at: string | null;
  likes: number;
  comment_count: number;
}

interface CommentRow {
  id: number;
  parent_id: number | null;
  target_type: string;
  target_id: number;
  account_id: number | null;
  author_name: string;
  content: string;
  status: string;
  created_at: string;
  account_display_name?: string | null;
  account_avatar_url?: string | null;
  account_role?: string | null;
  account_email?: string | null;
  like_count?: number;
  liked?: number;
  target_slug?: string | null;
  target_title?: string | null;
}

interface AccountRow {
  id: number;
  display_name: string;
  avatar_url: string;
  bio: string;
  role: string;
  disabled: number;
  created_at: string;
}

type SqlValue = null | number | bigint | string | Uint8Array;

const POST_AGGREGATES = `
  (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS likes,
  (SELECT COUNT(*) FROM comments c
     WHERE c.target_type = 'post' AND c.target_id = p.id AND c.status = 'approved') AS comment_count
`;

function asStatus(value: string): PostStatus {
  return value === "published" ? "published" : "draft";
}

function asCommentStatus(value: string): CommentStatus {
  return value === "approved" ? "approved" : value === "rejected" ? "rejected" : "pending";
}

function asCoverTone(value: string, slug: string): CoverTone {
  return (COVER_TONES as readonly string[]).includes(value)
    ? (value as CoverTone)
    : pickCoverTone(slug);
}

function mapTag(row: { id: number; name: string; slug: string }): Tag {
  return { id: Number(row.id), name: row.name, slug: row.slug };
}

function mapAccount(row: AccountRow): AccountProfile {
  return {
    id: Number(row.id),
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    bio: row.bio,
    role: row.role === "admin" ? "admin" : "member",
    createdAt: row.created_at,
  };
}

function commentAuthorFromRow(row: CommentRow): CommentAuthor {
  const accountId = row.account_id === null ? null : Number(row.account_id);
  const role: AccountRole | "guest" = !accountId
    ? "guest"
    : row.account_role === "admin"
      ? "admin"
      : "member";
  return {
    id: accountId,
    displayName: row.account_display_name ?? row.author_name ?? "访客",
    avatarUrl: row.account_avatar_url ?? "",
    role,
    isAdmin: role === "admin",
  };
}

function commentTargetType(value: string): CommentTargetType {
  return value === "guestbook" ? "guestbook" : "post";
}

function mapPublicComment(row: CommentRow, replies: CommentItem[]): CommentItem {
  return {
    id: Number(row.id),
    parentId: row.parent_id === null ? null : Number(row.parent_id),
    targetType: commentTargetType(row.target_type),
    content: row.content,
    createdAt: row.created_at,
    author: commentAuthorFromRow(row),
    likeCount: Number(row.like_count ?? 0),
    liked: Boolean(row.liked),
    replies,
  };
}

function mapAdminComment(row: CommentRow, replies: CommentItem[] = []): AdminComment {
  return {
    ...mapPublicComment(row, replies),
    email: row.account_email ?? null,
    status: asCommentStatus(row.status),
    targetId: Number(row.target_id),
    targetLabel: row.target_title ?? (row.target_type === "guestbook" ? "留言板" : "文章"),
    targetSlug: row.target_slug ?? "",
  };
}

function isoNow(): string {
  return new Date().toISOString();
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export interface Store {
  // accounts & sessions
  countAccounts(): number;
  countAdmins(): number;
  getAccountById(id: number): AccountProfile | null;
  createAccount(args: CreateAccountArgs): number;
  updateAccountProfile(
    id: number,
    input: { displayName: string; bio: string; avatarUrl: string },
  ): AccountProfile | null;
  listLinkedProviders(accountId: number): LinkedProvider[];
  countLinkedProviders(accountId: number): number;
  findAccountByOAuth(provider: OAuthProvider, subject: string): AccountProfile | null;
  findAccountByVerifiedEmail(email: string): AccountProfile | null;
  findAccountByDisplayName(displayName: string): AccountProfile | null;
  linkOAuthAccount(accountId: number, profile: OAuthProfile): void;
  unlinkOAuthAccount(accountId: number, provider: OAuthProvider): boolean;
  createSession(tokenHash: string, accountId: number, expiresAt: string): void;
  findSession(tokenHash: string): AccountProfile | null;
  deleteSession(tokenHash: string): void;
  deleteSessionsForAccount(accountId: number): void;
  deleteExpiredSessions(): void;
  isAuthInitialized(): boolean;
  markAuthInitialized(): void;

  // OAuth provider configuration (secrets stay encrypted in storage)
  listStoredProviders(): StoredProviderConfig[];
  getStoredProvider(provider: OAuthProvider): StoredProviderConfig | null;
  saveStoredProvider(
    provider: OAuthProvider,
    input: {
      enabled: boolean;
      clientId: string;
      clientSecretEncrypted: string | null;
      extraEncrypted: string | null;
    },
  ): void;

  // polls
  getPollByKey(pollKey: string): PollRecord | null;
  getPollTally(pollId: number): PollTally;
  getPollSelection(pollId: number, accountId: number): string[];
  replacePollVotes(pollId: number, accountId: number, optionKeys: string[]): void;

  // settings & meta
  getStoredSettings(): Record<string, unknown>;
  getSettings(): SiteSettings;
  saveSettings(settings: SiteSettings): void;
  isSeeded(): boolean;
  markSeeded(): void;

  // tags
  listTags(options?: { publicOnly?: boolean }): TagWithCount[];
  getTagById(id: number): Tag | null;
  ensureTag(name: string): Tag;
  renameTag(id: number, name: string): Tag | null;
  deleteTag(id: number): boolean;

  // posts
  listPosts(options: ListPostsOptions): PagedResult<PostSummary>;
  getPostBySlug(slug: string): PostWithContent | null;
  getPostById(id: number): PostWithContent | null;
  slugTaken(slug: string, excludeId?: number): boolean;
  createPost(args: CreatePostArgs): number;
  updatePost(id: number, args: UpdatePostArgs): void;
  deletePost(id: number): boolean;
  setPostStatus(id: number, status: PostStatus): PostWithContent | null;
  getNeighbors(post: PostSummary): {
    prev: { slug: string; title: string } | null;
    next: { slug: string; title: string } | null;
  };
  getRelated(postId: number, limit?: number): PostSummary[];
  getArchive(): ArchiveYear[];
  getSitemapPosts(): { slug: string; updatedAt: string }[];
  listRecentPublished(limit: number): PostSummary[];
  incrementView(postId: number, visitorHash: string): number;
  isLiked(postId: number, visitorHash: string): boolean;
  toggleLike(postId: number, visitorHash: string): LikeResult;
  getPublicStats(): SiteStats;
  getAdminStats(): AdminStats;

  // comments (article + guestbook)
  listComments(options: {
    targetType: CommentTargetType;
    targetId: number;
    page: number;
    pageSize: number;
    viewerAccountId?: number | null;
  }): PagedResult<CommentItem>;
  countApprovedCommentsForTarget(targetType: CommentTargetType, targetId: number): number;
  createComment(args: CreateCommentArgs): { id: number; status: CommentStatus };
  toggleCommentLike(commentId: number, accountId: number): CommentLikeResult | null;
  getCommentById(id: number): AdminComment | null;
  listAdminComments(options: {
    status?: CommentStatus | "all";
    targetType?: CommentTargetType | "all";
    page: number;
    pageSize: number;
  }): PagedResult<AdminComment>;
  countPendingComments(): number;
  setCommentStatus(id: number, status: CommentStatus): boolean;
  deleteComment(id: number): boolean;
  getRecentComments(limit: number): AdminComment[];

  // seeding helpers
  seedLike(postId: number, visitorHash: string, createdAt: string): void;
  seedView(postId: number, visitorHash: string, day: string, createdAt: string): void;
  syncViewsFromEvents(postId: number): void;
}

export function createStore(db: Db): Store {
  function getTagsForPost(postId: number): Tag[] {
    const rows = db
      .prepare(
        `SELECT t.id, t.name, t.slug
         FROM post_tags pt JOIN tags t ON t.id = pt.tag_id
         WHERE pt.post_id = ? ORDER BY t.name`,
      )
      .all(postId) as { id: number; name: string; slug: string }[];
    return rows.map(mapTag);
  }

  function getTagsForPosts(ids: number[]): Map<number, Tag[]> {
    const result = new Map<number, Tag[]>();
    if (ids.length === 0) return result;
    const placeholders = ids.map(() => "?").join(", ");
    const rows = db
      .prepare(
        `SELECT pt.post_id AS post_id, t.id, t.name, t.slug
         FROM post_tags pt JOIN tags t ON t.id = pt.tag_id
         WHERE pt.post_id IN (${placeholders}) ORDER BY t.name`,
      )
      .all(...(ids as SqlValue[])) as {
      post_id: number;
      id: number;
      name: string;
      slug: string;
    }[];
    for (const row of rows) {
      const list = result.get(Number(row.post_id)) ?? [];
      list.push(mapTag(row));
      result.set(Number(row.post_id), list);
    }
    return result;
  }

  function mapSummary(row: PostRow, tags: Tag[]): PostSummary {
    const wordCount = Number(row.word_count);
    return {
      id: Number(row.id),
      slug: row.slug,
      title: row.title,
      summary: row.summary,
      coverUrl: row.cover_url,
      coverTone: asCoverTone(row.cover_tone, row.slug),
      status: asStatus(row.status),
      featured: Boolean(row.featured),
      wordCount,
      readingMinutes: Math.max(1, Math.ceil(wordCount / 320)),
      views: Number(row.views),
      likes: Number(row.likes),
      commentCount: Number(row.comment_count),
      tags,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      publishedAt: row.published_at,
    };
  }

  function getPostRow(where: string, params: SqlValue[]): PostRow | null {
    const row = db
      .prepare(`SELECT p.*, ${POST_AGGREGATES} FROM posts p WHERE ${where}`)
      .get(...params) as PostRow | undefined;
    return row ?? null;
  }

  function toWithContent(row: PostRow): PostWithContent {
    return { ...mapSummary(row, getTagsForPost(Number(row.id))), content: row.content };
  }

  function buildPostFilter(options: ListPostsOptions): { where: string; params: SqlValue[] } {
    const clauses: string[] = [];
    const params: SqlValue[] = [];
    if (!options.includeDrafts) {
      clauses.push("p.status = 'published'");
    } else if (options.status && options.status !== "all") {
      clauses.push("p.status = ?");
      params.push(options.status);
    }
    if (options.featured) clauses.push("p.featured = 1");
    if (options.tag) {
      clauses.push(
        "p.id IN (SELECT pt.post_id FROM post_tags pt JOIN tags t ON t.id = pt.tag_id WHERE t.slug = ?)",
      );
      params.push(options.tag);
    }
    if (options.q) {
      const like = `%${options.q.replace(/[\\%_]/g, (match) => `\\${match}`)}%`;
      clauses.push(
        "(p.title LIKE ? ESCAPE '\\' OR p.summary LIKE ? ESCAPE '\\' OR p.content LIKE ? ESCAPE '\\')",
      );
      params.push(like, like, like);
    }
    return { where: clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "", params };
  }

  function orderClause(sort: PostSort | undefined): string {
    switch (sort) {
      case "oldest":
        return "ORDER BY COALESCE(p.published_at, p.updated_at) ASC, p.id ASC";
      case "popular":
        return "ORDER BY p.views DESC, likes DESC, COALESCE(p.published_at, p.updated_at) DESC";
      default:
        return "ORDER BY COALESCE(p.published_at, p.updated_at) DESC, p.id DESC";
    }
  }

  function replacePostTags(postId: number, names: string[]): void {
    db.prepare("DELETE FROM post_tags WHERE post_id = ?").run(postId);
    const seen = new Set<string>();
    for (const raw of names) {
      const name = raw.trim();
      if (!name || seen.has(name)) continue;
      seen.add(name);
      const tag = ensureTag(name);
      db.prepare("INSERT OR IGNORE INTO post_tags (post_id, tag_id) VALUES (?, ?)").run(
        postId,
        tag.id,
      );
    }
  }

  function ensureTag(name: string): Tag {
    const existing = db.prepare("SELECT id, name, slug FROM tags WHERE name = ?").get(name) as
      | { id: number; name: string; slug: string }
      | undefined;
    if (existing) return mapTag(existing);
    const base = slugify(name);
    const slug = uniqueSlug(base, (candidate) => {
      const row = db.prepare("SELECT 1 FROM tags WHERE slug = ?").get(candidate);
      return Boolean(row);
    });
    const result = db
      .prepare("INSERT INTO tags (name, slug) VALUES (?, ?)")
      .run(name, slug);
    return { id: Number(result.lastInsertRowid), name, slug };
  }

  function getStoredSettings(): Record<string, unknown> {
    const rows = db.prepare("SELECT key, value FROM settings").all() as {
      key: string;
      value: string;
    }[];
    const stored: Record<string, unknown> = {};
    for (const row of rows) {
      try {
        stored[row.key] = JSON.parse(row.value);
      } catch {
        stored[row.key] = row.value;
      }
    }
    return stored;
  }

  function getSettings(): SiteSettings {
    return mergeSiteSettings(getStoredSettings());
  }

  function saveSettings(settings: SiteSettings): void {
    const statement = db.prepare(
      "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    );
    transaction(db, () => {
      for (const [key, value] of Object.entries(settings)) {
        statement.run(key, JSON.stringify(value));
      }
    });
  }

  function getMeta(key: string): string | null {
    const row = db.prepare("SELECT value FROM meta WHERE key = ?").get(key) as
      | { value: string }
      | undefined;
    return row?.value ?? null;
  }

  function setMeta(key: string, value: string): void {
    db.prepare(
      "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    ).run(key, value);
  }

  function listTags(options: { publicOnly?: boolean } = {}): TagWithCount[] {
    const publicOnly = options.publicOnly ?? true;
    const rows = db
      .prepare(
        `SELECT t.id, t.name, t.slug,
                COUNT(p.id) AS count
         FROM tags t
         LEFT JOIN post_tags pt ON pt.tag_id = t.id
         LEFT JOIN posts p ON p.id = pt.post_id ${publicOnly ? "AND p.status = 'published'" : ""}
         GROUP BY t.id
         ${publicOnly ? "HAVING count > 0" : ""}
         ORDER BY count DESC, t.name ASC`,
      )
      .all() as { id: number; name: string; slug: string; count: number }[];
    return rows.map((row) => ({ ...mapTag(row), count: Number(row.count) }));
  }

  function listPosts(options: ListPostsOptions): PagedResult<PostSummary> {
    const filter = buildPostFilter(options);
    const totalRow = db
      .prepare(`SELECT COUNT(*) AS total FROM posts p ${filter.where}`)
      .get(...filter.params) as { total: number } | undefined;
    const total = Number(totalRow?.total ?? 0);
    if (total === 0) return { items: [], total: 0 };
    const offset = (options.page - 1) * options.pageSize;
    const rows = db
      .prepare(
        `SELECT p.*, ${POST_AGGREGATES} FROM posts p ${filter.where}
         ${orderClause(options.sort)} LIMIT ? OFFSET ?`,
      )
      .all(...filter.params, options.pageSize, offset) as unknown as PostRow[];
    const tags = getTagsForPosts(rows.map((row) => Number(row.id)));
    return {
      items: rows.map((row) => mapSummary(row, tags.get(Number(row.id)) ?? [])),
      total,
    };
  }

  function getPostBySlug(slug: string): PostWithContent | null {
    const row = getPostRow("p.slug = ?", [slug]);
    return row ? toWithContent(row) : null;
  }

  function getPostById(id: number): PostWithContent | null {
    const row = getPostRow("p.id = ?", [id]);
    return row ? toWithContent(row) : null;
  }

  /**
   * Sync the polls declared in a post's Markdown. Must be called inside the
   * caller's transaction (createPost/updatePost), so the post content and its
   * poll definitions commit or fail together.
   */
  function syncPostPolls(postId: number, definitions: PollDefinition[]): void {
    const byKey = new Map<string, PollDefinition>();
    for (const definition of definitions) {
      if (byKey.has(definition.key)) {
        throw new Error(`duplicate poll key ${definition.key}`);
      }
      byKey.set(definition.key, definition);
    }

    const existingPolls = db
      .prepare(
        "SELECT id, poll_key, allow_multiple, created_at FROM polls WHERE post_id = ?",
      )
      .all(postId) as Array<{
      id: number;
      poll_key: string;
      allow_multiple: number;
      created_at: string;
    }>;
    const existingByKey = new Map(existingPolls.map((row) => [row.poll_key, row]));

    for (const definition of definitions) {
      const occupied = db
        .prepare("SELECT post_id FROM polls WHERE poll_key = ?")
        .get(definition.key) as { post_id: number } | undefined;
      if (occupied && Number(occupied.post_id) !== postId) {
        throw new Error(`poll key ${definition.key} is already used by another post`);
      }

      const existing = existingByKey.get(definition.key);
      const now = isoNow();
      let pollId: number;
      if (!existing) {
        const result = db
          .prepare(
            `INSERT INTO polls (poll_key, post_id, question, allow_multiple, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .run(
            definition.key,
            postId,
            definition.question,
            definition.allowMultiple ? 1 : 0,
            now,
            now,
          );
        pollId = Number(result.lastInsertRowid);
      } else {
        pollId = Number(existing.id);
        const modeChanged = Boolean(existing.allow_multiple) !== definition.allowMultiple;
        db.prepare(
          "UPDATE polls SET question = ?, allow_multiple = ?, updated_at = ? WHERE id = ?",
        ).run(definition.question, definition.allowMultiple ? 1 : 0, now, pollId);
        // A ballot's validity changes between single and multiple choice.
        if (modeChanged) {
          db.prepare("DELETE FROM poll_votes WHERE poll_id = ?").run(pollId);
        }
      }

      const existingOptions = db
        .prepare("SELECT id, option_key FROM poll_options WHERE poll_id = ?")
        .all(pollId) as Array<{ id: number; option_key: string }>;
      const optionByKey = new Map(existingOptions.map((row) => [row.option_key, row]));
      const definedKeys = new Set<string>();

      for (const [position, option] of definition.options.entries()) {
        definedKeys.add(option.key);
        const current = optionByKey.get(option.key);
        if (current) {
          db.prepare("UPDATE poll_options SET label = ?, position = ? WHERE id = ?").run(
            option.label,
            position,
            current.id,
          );
        } else {
          db.prepare(
            "INSERT INTO poll_options (poll_id, option_key, label, position) VALUES (?, ?, ?, ?)",
          ).run(pollId, option.key, option.label, position);
        }
      }

      // Removed options take their votes with them (ON DELETE CASCADE).
      for (const option of existingOptions) {
        if (!definedKeys.has(option.option_key)) {
          db.prepare("DELETE FROM poll_options WHERE id = ?").run(option.id);
        }
      }
    }

    // Polls removed from the article are removed entirely, including votes.
    for (const existing of existingPolls) {
      if (!byKey.has(existing.poll_key)) {
        db.prepare("DELETE FROM polls WHERE id = ?").run(existing.id);
      }
    }
  }

  function createPost(args: CreatePostArgs): number {
    const { input, slug, wordCount } = args;
    const now = args.createdAt ?? isoNow();
    const publishedAt =
      args.publishedAt !== undefined
        ? args.publishedAt
        : input.status === "published"
          ? now
          : null;
    return transaction(db, () => {
      const result = db
        .prepare(
          `INSERT INTO posts
             (slug, title, summary, content, cover_url, cover_tone, status, featured,
              word_count, views, created_at, updated_at, published_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
        )
        .run(
          slug,
          input.title,
          input.summary,
          input.content,
          input.coverUrl,
          input.coverTone,
          input.status,
          input.featured ? 1 : 0,
          wordCount,
          now,
          now,
          publishedAt,
        );
      const id = Number(result.lastInsertRowid);
      replacePostTags(id, input.tags);
      syncPostPolls(id, args.polls ?? []);
      return id;
    });
  }

  function updatePost(id: number, args: UpdatePostArgs): void {
    const existing = db
      .prepare("SELECT id, published_at FROM posts WHERE id = ?")
      .get(id) as { id: number; published_at: string | null } | undefined;
    if (!existing) throw new Error(`Post ${id} not found`);
    const now = isoNow();
    const publishedAt =
      args.input.status === "published" ? (existing.published_at ?? now) : existing.published_at;
    transaction(db, () => {
      db.prepare(
        `UPDATE posts SET
           slug = ?, title = ?, summary = ?, content = ?, cover_url = ?, cover_tone = ?,
           status = ?, featured = ?, word_count = ?, updated_at = ?, published_at = ?
         WHERE id = ?`,
      ).run(
        args.slug,
        args.input.title,
        args.input.summary,
        args.input.content,
        args.input.coverUrl,
        args.input.coverTone,
        args.input.status,
        args.input.featured ? 1 : 0,
        args.wordCount,
        now,
        publishedAt,
        id,
      );
      replacePostTags(id, args.input.tags);
      syncPostPolls(id, args.polls ?? []);
    });
  }

  function deletePost(id: number): boolean {
    return transaction(db, () => {
      // Polymorphic comments have no FK to posts, so remove them explicitly.
      db.prepare("DELETE FROM comments WHERE target_type = 'post' AND target_id = ?").run(id);
      db.prepare("DELETE FROM polls WHERE post_id = ?").run(id);
      const result = db.prepare("DELETE FROM posts WHERE id = ?").run(id);
      return Number(result.changes) > 0;
    });
  }

  function setPostStatus(id: number, status: PostStatus): PostWithContent | null {
    const existing = db
      .prepare("SELECT id, published_at FROM posts WHERE id = ?")
      .get(id) as { id: number; published_at: string | null } | undefined;
    if (!existing) return null;
    const now = isoNow();
    const publishedAt = status === "published" ? (existing.published_at ?? now) : existing.published_at;
    db.prepare("UPDATE posts SET status = ?, published_at = ?, updated_at = ? WHERE id = ?").run(
      status,
      publishedAt,
      now,
      id,
    );
    return getPostById(id);
  }

  function getNeighbors(post: PostSummary): {
    prev: { slug: string; title: string } | null;
    next: { slug: string; title: string } | null;
  } {
    if (!post.publishedAt) return { prev: null, next: null };
    const prev = db
      .prepare(
        `SELECT slug, title FROM posts
         WHERE status = 'published' AND published_at IS NOT NULL
           AND (published_at < ? OR (published_at = ? AND id < ?))
         ORDER BY published_at DESC, id DESC LIMIT 1`,
      )
      .get(post.publishedAt, post.publishedAt, post.id) as
      | { slug: string; title: string }
      | undefined;
    const next = db
      .prepare(
        `SELECT slug, title FROM posts
         WHERE status = 'published' AND published_at IS NOT NULL
           AND (published_at > ? OR (published_at = ? AND id > ?))
         ORDER BY published_at ASC, id ASC LIMIT 1`,
      )
      .get(post.publishedAt, post.publishedAt, post.id) as
      | { slug: string; title: string }
      | undefined;
    return { prev: prev ?? null, next: next ?? null };
  }

  function getRelated(postId: number, limit = 3): PostSummary[] {
    const rows = db
      .prepare(
        `SELECT p.*, ${POST_AGGREGATES}
         FROM posts p
         JOIN post_tags pt ON pt.post_id = p.id
         WHERE p.status = 'published' AND p.id != ?
           AND pt.tag_id IN (SELECT tag_id FROM post_tags WHERE post_id = ?)
         GROUP BY p.id
         ORDER BY COUNT(pt.tag_id) DESC, COALESCE(p.published_at, p.updated_at) DESC
         LIMIT ?`,
      )
      .all(postId, postId, limit) as unknown as PostRow[];
    const seen = new Set(rows.map((row) => Number(row.id)));
    if (rows.length < limit) {
      const pool = db
        .prepare(
          `SELECT p.*, ${POST_AGGREGATES} FROM posts p
           WHERE p.status = 'published' AND p.id != ?
           ORDER BY COALESCE(p.published_at, p.updated_at) DESC LIMIT 24`,
        )
        .all(postId) as unknown as PostRow[];
      for (const row of pool) {
        if (rows.length >= limit) break;
        if (seen.has(Number(row.id))) continue;
        rows.push(row);
        seen.add(Number(row.id));
      }
    }
    const tags = getTagsForPosts(rows.map((row) => Number(row.id)));
    return rows.map((row) => mapSummary(row, tags.get(Number(row.id)) ?? []));
  }

  function getArchive(): ArchiveYear[] {
    const rows = db
      .prepare(
        `SELECT slug, title, published_at FROM posts
         WHERE status = 'published' AND published_at IS NOT NULL
         ORDER BY published_at DESC`,
      )
      .all() as { slug: string; title: string; published_at: string }[];
    const years = new Map<number, Map<number, ArchivePost[]>>();
    for (const row of rows) {
      const date = new Date(row.published_at);
      const year = date.getUTCFullYear();
      const month = date.getUTCMonth() + 1;
      const post: ArchivePost = {
        slug: row.slug,
        title: row.title,
        publishedAt: row.published_at,
      };
      const months = years.get(year) ?? new Map<number, ArchivePost[]>();
      const list = months.get(month) ?? [];
      list.push(post);
      months.set(month, list);
      years.set(year, months);
    }
    return [...years.entries()]
      .sort((a, b) => b[0] - a[0])
      .map(([year, months]) => {
        const monthEntries = [...months.entries()]
          .sort((a, b) => b[0] - a[0])
          .map(([month, posts]) => ({ month, count: posts.length, posts }));
        return {
          year,
          count: monthEntries.reduce((sum, month) => sum + month.count, 0),
          months: monthEntries,
        };
      });
  }

  function getSitemapPosts(): { slug: string; updatedAt: string }[] {
    const rows = db
      .prepare(
        "SELECT slug, updated_at FROM posts WHERE status = 'published' ORDER BY updated_at DESC",
      )
      .all() as { slug: string; updated_at: string }[];
    return rows.map((row) => ({ slug: row.slug, updatedAt: row.updated_at }));
  }

  function listRecentPublished(limit: number): PostSummary[] {
    return listPosts({ page: 1, pageSize: limit, sort: "latest" }).items;
  }

  function incrementView(postId: number, visitorHash: string): number {
    const day = dayKey(new Date());
    const now = isoNow();
    transaction(db, () => {
      const result = db
        .prepare(
          "INSERT OR IGNORE INTO view_events (post_id, visitor_hash, day, created_at) VALUES (?, ?, ?, ?)",
        )
        .run(postId, visitorHash, day, now);
      if (Number(result.changes) > 0) {
        db.prepare("UPDATE posts SET views = views + 1 WHERE id = ?").run(postId);
      }
    });
    const row = db.prepare("SELECT views FROM posts WHERE id = ?").get(postId) as
      | { views: number }
      | undefined;
    return Number(row?.views ?? 0);
  }

  function isLiked(postId: number, visitorHash: string): boolean {
    return Boolean(
      db.prepare("SELECT 1 FROM likes WHERE post_id = ? AND visitor_hash = ?").get(postId, visitorHash),
    );
  }

  function toggleLike(postId: number, visitorHash: string): LikeResult {
    let liked = false;
    transaction(db, () => {
      const existing = db
        .prepare("SELECT 1 FROM likes WHERE post_id = ? AND visitor_hash = ?")
        .get(postId, visitorHash);
      if (existing) {
        db.prepare("DELETE FROM likes WHERE post_id = ? AND visitor_hash = ?").run(
          postId,
          visitorHash,
        );
        liked = false;
      } else {
        db.prepare("INSERT INTO likes (post_id, visitor_hash, created_at) VALUES (?, ?, ?)").run(
          postId,
          visitorHash,
          isoNow(),
        );
        liked = true;
      }
    });
    const row = db.prepare("SELECT COUNT(*) AS likes FROM likes WHERE post_id = ?").get(postId) as
      | { likes: number }
      | undefined;
    return { liked, likes: Number(row?.likes ?? 0) };
  }

  function getPublicStats(): SiteStats {
    const posts = db
      .prepare(
        "SELECT COUNT(*) AS posts, COALESCE(SUM(word_count), 0) AS words, COALESCE(SUM(views), 0) AS views FROM posts WHERE status = 'published'",
      )
      .get() as { posts: number; words: number; views: number };
    const tags = db.prepare("SELECT COUNT(*) AS tags FROM tags").get() as { tags: number };
    const likes = db
      .prepare(
        "SELECT COUNT(*) AS likes FROM likes l JOIN posts p ON p.id = l.post_id WHERE p.status = 'published'",
      )
      .get() as { likes: number };
    return {
      posts: Number(posts.posts),
      words: Number(posts.words),
      tags: Number(tags.tags),
      likes: Number(likes.likes),
      views: Number(posts.views),
    };
  }

  function getAdminStats(): AdminStats {
    const totalsRow = db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM posts) AS posts,
           (SELECT COUNT(*) FROM posts WHERE status = 'draft') AS drafts,
           (SELECT COUNT(*) FROM comments) AS comments,
           (SELECT COUNT(*) FROM comments WHERE status = 'pending') AS pending_comments,
           (SELECT COUNT(*) FROM tags) AS tags,
           (SELECT COUNT(*) FROM likes) AS likes,
           (SELECT COUNT(*) FROM view_events) AS views`,
      )
      .get() as {
      posts: number;
      drafts: number;
      comments: number;
      pending_comments: number;
      tags: number;
      likes: number;
      views: number;
    };

    const totals: AdminTotals = {
      posts: Number(totalsRow.posts),
      drafts: Number(totalsRow.drafts),
      comments: Number(totalsRow.comments),
      pendingComments: Number(totalsRow.pending_comments),
      tags: Number(totalsRow.tags),
      likes: Number(totalsRow.likes),
      views: Number(totalsRow.views),
    };

    const days = 14;
    const today = new Date();
    const start = addDays(today, -(days - 1));
    const rows = db
      .prepare(
        "SELECT day, COUNT(*) AS views FROM view_events WHERE day >= ? GROUP BY day ORDER BY day ASC",
      )
      .all(dayKey(start)) as { day: string; views: number }[];
    const byDay = new Map(rows.map((row) => [row.day, Number(row.views)]));
    const viewTrend: ViewTrendPoint[] = [];
    for (let index = 0; index < days; index += 1) {
      const date = addDays(start, index);
      const key = dayKey(date);
      viewTrend.push({ date: key, views: byDay.get(key) ?? 0 });
    }

    return {
      totals,
      viewTrend,
      recentComments: getRecentComments(5),
      pendingComments: totals.pendingComments,
    };
  }

  function countPendingComments(): number {
    const row = db
      .prepare("SELECT COUNT(*) AS count FROM comments WHERE status = 'pending'")
      .get() as { count: number };
    return Number(row.count);
  }

  const COMMENT_SELECT = `
    SELECT c.*,
      a.display_name AS account_display_name,
      a.avatar_url AS account_avatar_url,
      a.role AS account_role,
      (SELECT o.email FROM oauth_accounts o
         WHERE o.account_id = c.account_id AND o.email IS NOT NULL
         ORDER BY o.id LIMIT 1) AS account_email,
      (SELECT COUNT(*) FROM comment_likes cl WHERE cl.comment_id = c.id) AS like_count,
      EXISTS(SELECT 1 FROM comment_likes cl
         WHERE cl.comment_id = c.id AND cl.account_id = ?) AS liked,
      CASE WHEN c.target_type = 'post' THEN p.slug ELSE '' END AS target_slug,
      CASE WHEN c.target_type = 'post' THEN p.title ELSE '留言板' END AS target_title
    FROM comments c
    LEFT JOIN accounts a ON a.id = c.account_id
    LEFT JOIN posts p ON c.target_type = 'post' AND p.id = c.target_id
  `;

  function listComments(options: {
    targetType: CommentTargetType;
    targetId: number;
    page: number;
    pageSize: number;
    viewerAccountId?: number | null;
  }): PagedResult<CommentItem> {
    const viewer = options.viewerAccountId ?? -1;
    const order = options.targetType === "guestbook" ? "DESC" : "ASC";
    const totalRow = db
      .prepare(
        `SELECT COUNT(*) AS total FROM comments
         WHERE target_type = ? AND target_id = ? AND status = 'approved' AND parent_id IS NULL`,
      )
      .get(options.targetType, options.targetId) as { total: number };
    const rows = db
      .prepare(
        `${COMMENT_SELECT}
         WHERE c.target_type = ? AND c.target_id = ? AND c.status = 'approved' AND c.parent_id IS NULL
         ORDER BY c.created_at ${order} LIMIT ? OFFSET ?`,
      )
      .all(
        viewer,
        options.targetType,
        options.targetId,
        options.pageSize,
        (options.page - 1) * options.pageSize,
      ) as unknown as CommentRow[];

    const repliesByParent = new Map<number, CommentItem[]>();
    if (rows.length > 0) {
      const ids = rows.map((row) => Number(row.id));
      const placeholders = ids.map(() => "?").join(", ");
      const replyRows = db
        .prepare(
          `${COMMENT_SELECT}
           WHERE c.parent_id IN (${placeholders}) AND c.status = 'approved'
           ORDER BY c.created_at ASC`,
        )
        .all(viewer, ...(ids as SqlValue[])) as unknown as CommentRow[];
      for (const reply of replyRows) {
        const key = Number(reply.parent_id);
        const list = repliesByParent.get(key) ?? [];
        list.push(mapPublicComment(reply, []));
        repliesByParent.set(key, list);
      }
    }

    return {
      items: rows.map((row) =>
        mapPublicComment(row, repliesByParent.get(Number(row.id)) ?? []),
      ),
      total: Number(totalRow.total),
    };
  }

  function countApprovedCommentsForTarget(
    targetType: CommentTargetType,
    targetId: number,
  ): number {
    const row = db
      .prepare(
        "SELECT COUNT(*) AS count FROM comments WHERE target_type = ? AND target_id = ? AND status = 'approved'",
      )
      .get(targetType, targetId) as { count: number };
    return Number(row.count);
  }

  function createComment(args: CreateCommentArgs): { id: number; status: CommentStatus } {
    const createdAt = args.createdAt ?? isoNow();
    let authorName = args.authorName;
    if (args.accountId) {
      const account = db
        .prepare("SELECT display_name FROM accounts WHERE id = ?")
        .get(args.accountId) as { display_name: string } | undefined;
      if (account) authorName = account.display_name;
    }
    const result = db
      .prepare(
        `INSERT INTO comments
           (target_type, target_id, parent_id, account_id, author_name, content, status, ip_hash, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        args.targetType,
        args.targetId,
        args.parentId,
        args.accountId,
        authorName,
        args.content,
        args.status,
        args.ipHash,
        createdAt,
        createdAt,
      );
    return { id: Number(result.lastInsertRowid), status: args.status };
  }

  function toggleCommentLike(commentId: number, accountId: number): CommentLikeResult | null {
    const comment = db
      .prepare("SELECT id, status FROM comments WHERE id = ?")
      .get(commentId) as { id: number; status: string } | undefined;
    if (!comment || comment.status !== "approved") return null;

    let liked = false;
    transaction(db, () => {
      const existing = db
        .prepare("SELECT 1 FROM comment_likes WHERE comment_id = ? AND account_id = ?")
        .get(commentId, accountId);
      if (existing) {
        db.prepare("DELETE FROM comment_likes WHERE comment_id = ? AND account_id = ?").run(
          commentId,
          accountId,
        );
        liked = false;
      } else {
        db.prepare(
          "INSERT INTO comment_likes (comment_id, account_id, created_at) VALUES (?, ?, ?)",
        ).run(commentId, accountId, isoNow());
        liked = true;
      }
    });
    const row = db
      .prepare("SELECT COUNT(*) AS count FROM comment_likes WHERE comment_id = ?")
      .get(commentId) as { count: number };
    return { liked, likeCount: Number(row.count) };
  }

  function getCommentById(id: number): AdminComment | null {
    const row = db
      .prepare(`${COMMENT_SELECT} WHERE c.id = ?`)
      .get(-1, id) as CommentRow | undefined;
    if (!row) return null;
    const replies = db
      .prepare(
        `${COMMENT_SELECT} WHERE c.parent_id = ? AND c.status = 'approved' ORDER BY c.created_at ASC`,
      )
      .all(-1, id) as unknown as CommentRow[];
    return mapAdminComment(
      row,
      replies.map((reply) => mapPublicComment(reply, [])),
    );
  }

  function listAdminComments(options: {
    status?: CommentStatus | "all";
    targetType?: CommentTargetType | "all";
    page: number;
    pageSize: number;
  }): PagedResult<AdminComment> {
    const clauses: string[] = [];
    const params: SqlValue[] = [];
    if (options.status && options.status !== "all") {
      clauses.push("c.status = ?");
      params.push(options.status);
    }
    if (options.targetType && options.targetType !== "all") {
      clauses.push("c.target_type = ?");
      params.push(options.targetType);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    const totalRow = db
      .prepare(`SELECT COUNT(*) AS total FROM comments c ${where}`)
      .get(...params) as { total: number };
    const rows = db
      .prepare(
        `${COMMENT_SELECT} ${where}
         ORDER BY c.created_at DESC LIMIT ? OFFSET ?`,
      )
      .all(-1, ...params, options.pageSize, (options.page - 1) * options.pageSize) as unknown as CommentRow[];
    return { items: rows.map((row) => mapAdminComment(row)), total: Number(totalRow.total) };
  }

  function setCommentStatus(id: number, status: CommentStatus): boolean {
    const result = db
      .prepare("UPDATE comments SET status = ?, updated_at = ? WHERE id = ?")
      .run(status, isoNow(), id);
    return Number(result.changes) > 0;
  }

  function deleteComment(id: number): boolean {
    const result = db.prepare("DELETE FROM comments WHERE id = ?").run(id);
    return Number(result.changes) > 0;
  }

  function getRecentComments(limit: number): AdminComment[] {
    const rows = db
      .prepare(`${COMMENT_SELECT} ORDER BY c.created_at DESC LIMIT ?`)
      .all(-1, limit) as unknown as CommentRow[];
    return rows.map((row) => mapAdminComment(row));
  }

  // ── polls ─────────────────────────────────────────────────────────────────
  function getPollByKey(pollKey: string): PollRecord | null {
    const row = db
      .prepare(
        `SELECT p.id, p.poll_key, p.post_id, p.question, p.allow_multiple,
                p.created_at, p.updated_at, po.status AS post_status
         FROM polls p JOIN posts po ON po.id = p.post_id
         WHERE p.poll_key = ?`,
      )
      .get(pollKey) as
      | {
          id: number;
          poll_key: string;
          post_id: number;
          question: string;
          allow_multiple: number;
          created_at: string;
          updated_at: string;
          post_status: string;
        }
      | undefined;
    if (!row) return null;
    const options = db
      .prepare(
        "SELECT id, option_key, label, position FROM poll_options WHERE poll_id = ? ORDER BY position ASC, id ASC",
      )
      .all(row.id) as Array<{
      id: number;
      option_key: string;
      label: string;
      position: number;
    }>;
    return {
      id: Number(row.id),
      pollKey: row.poll_key,
      postId: Number(row.post_id),
      postStatus: asStatus(row.post_status),
      question: row.question,
      allowMultiple: Boolean(row.allow_multiple),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      options: options.map((option) => ({
        id: Number(option.id),
        key: option.option_key,
        label: option.label,
        position: Number(option.position),
      })),
    };
  }

  function getPollTally(pollId: number): PollTally {
    const total = db
      .prepare("SELECT COUNT(DISTINCT account_id) AS total FROM poll_votes WHERE poll_id = ?")
      .get(pollId) as { total: number };
    const rows = db
      .prepare(
        "SELECT option_id, COUNT(*) AS votes FROM poll_votes WHERE poll_id = ? GROUP BY option_id",
      )
      .all(pollId) as Array<{ option_id: number; votes: number }>;
    return {
      totalVoters: Number(total.total),
      counts: new Map(rows.map((row) => [Number(row.option_id), Number(row.votes)])),
    };
  }

  function getPollSelection(pollId: number, accountId: number): string[] {
    const rows = db
      .prepare(
        `SELECT o.option_key
         FROM poll_votes v JOIN poll_options o ON o.id = v.option_id
         WHERE v.poll_id = ? AND v.account_id = ?`,
      )
      .all(pollId, accountId) as Array<{ option_key: string }>;
    return rows.map((row) => row.option_key);
  }

  function replacePollVotes(pollId: number, accountId: number, optionKeys: string[]): void {
    const uniqueKeys = [...new Set(optionKeys)];
    transaction(db, () => {
      db.prepare("DELETE FROM poll_votes WHERE poll_id = ? AND account_id = ?").run(
        pollId,
        accountId,
      );
      for (const key of uniqueKeys) {
        const option = db
          .prepare("SELECT id FROM poll_options WHERE poll_id = ? AND option_key = ?")
          .get(pollId, key) as { id: number } | undefined;
        if (!option) throw new Error(`unknown poll option ${key}`);
        db.prepare(
          "INSERT INTO poll_votes (poll_id, option_id, account_id, created_at) VALUES (?, ?, ?, ?)",
        ).run(pollId, option.id, accountId, isoNow());
      }
    });
  }

  // ── seeding helpers ────────────────────────────────────────────────────────
  function seedLike(postId: number, visitorHash: string, createdAt: string): void {
    db.prepare("INSERT OR IGNORE INTO likes (post_id, visitor_hash, created_at) VALUES (?, ?, ?)").run(
      postId,
      visitorHash,
      createdAt,
    );
  }

  function seedView(postId: number, visitorHash: string, day: string, createdAt: string): void {
    db.prepare(
      "INSERT OR IGNORE INTO view_events (post_id, visitor_hash, day, created_at) VALUES (?, ?, ?, ?)",
    ).run(postId, visitorHash, day, createdAt);
  }

  function syncViewsFromEvents(postId: number): void {
    db.prepare(
      "UPDATE posts SET views = (SELECT COUNT(*) FROM view_events WHERE post_id = ?) WHERE id = ?",
    ).run(postId, postId);
  }

  // ── accounts & sessions ───────────────────────────────────────────────────
  function countAccounts(): number {
    const row = db.prepare("SELECT COUNT(*) AS count FROM accounts").get() as { count: number };
    return Number(row.count);
  }

  function countAdmins(): number {
    const row = db
      .prepare("SELECT COUNT(*) AS count FROM accounts WHERE role = 'admin' AND disabled = 0")
      .get() as { count: number };
    return Number(row.count);
  }

  function getAccountById(id: number): AccountProfile | null {
    const row = db
      .prepare(
        "SELECT id, display_name, avatar_url, bio, role, disabled, created_at FROM accounts WHERE id = ?",
      )
      .get(id) as AccountRow | undefined;
    return row ? mapAccount(row) : null;
  }

  function createAccount(args: CreateAccountArgs): number {
    const now = isoNow();
    const result = db
      .prepare(
        `INSERT INTO accounts (display_name, avatar_url, bio, role, disabled, created_at, updated_at)
         VALUES (?, ?, ?, ?, 0, ?, ?)`,
      )
      .run(args.displayName, args.avatarUrl ?? "", args.bio ?? "", args.role, now, now);
    return Number(result.lastInsertRowid);
  }

  function updateAccountProfile(
    id: number,
    input: { displayName: string; bio: string; avatarUrl: string },
  ): AccountProfile | null {
    db.prepare(
      "UPDATE accounts SET display_name = ?, bio = ?, avatar_url = ?, updated_at = ? WHERE id = ?",
    ).run(input.displayName, input.bio, input.avatarUrl, isoNow(), id);
    return getAccountById(id);
  }

  function listLinkedProviders(accountId: number): LinkedProvider[] {
    const rows = db
      .prepare(
        `SELECT provider, created_at, email, username
         FROM oauth_accounts WHERE account_id = ? ORDER BY created_at ASC`,
      )
      .all(accountId) as {
      provider: string;
      created_at: string;
      email: string | null;
      username: string | null;
    }[];
    return rows.map((row) => ({
      provider: row.provider as OAuthProvider,
      connectedAt: row.created_at,
      email: row.email,
      username: row.username,
    }));
  }

  function countLinkedProviders(accountId: number): number {
    const row = db
      .prepare("SELECT COUNT(*) AS count FROM oauth_accounts WHERE account_id = ?")
      .get(accountId) as { count: number };
    return Number(row.count);
  }

  function findAccountByOAuth(provider: OAuthProvider, subject: string): AccountProfile | null {
    const row = db
      .prepare(
        `SELECT a.id, a.display_name, a.avatar_url, a.bio, a.role, a.disabled, a.created_at
         FROM oauth_accounts o JOIN accounts a ON a.id = o.account_id
         WHERE o.provider = ? AND o.provider_subject = ? AND a.disabled = 0`,
      )
      .get(provider, subject) as AccountRow | undefined;
    return row ? mapAccount(row) : null;
  }

  function findAccountByDisplayName(displayName: string): AccountProfile | null {
    const row = db
      .prepare(
        "SELECT id, display_name, avatar_url, bio, role, disabled, created_at FROM accounts WHERE display_name = ? ORDER BY id LIMIT 1",
      )
      .get(displayName) as AccountRow | undefined;
    return row ? mapAccount(row) : null;
  }

  function findAccountByVerifiedEmail(email: string): AccountProfile | null {
    const row = db
      .prepare(
        `SELECT a.id, a.display_name, a.avatar_url, a.bio, a.role, a.disabled, a.created_at
         FROM oauth_accounts o JOIN accounts a ON a.id = o.account_id
         WHERE lower(o.email) = lower(?) AND o.email_verified = 1 AND a.disabled = 0
         ORDER BY o.id LIMIT 1`,
      )
      .get(email) as AccountRow | undefined;
    return row ? mapAccount(row) : null;
  }

  function linkOAuthAccount(accountId: number, profile: OAuthProfile): void {
    const existing = db
      .prepare(
        "SELECT account_id FROM oauth_accounts WHERE provider = ? AND provider_subject = ?",
      )
      .get(profile.provider, profile.subject) as { account_id: number } | undefined;
    if (existing) {
      if (Number(existing.account_id) !== accountId) {
        throw new Error("provider already linked to another account");
      }
      return;
    }
    db.prepare(
      `INSERT INTO oauth_accounts
         (account_id, provider, provider_subject, email, email_verified, username, avatar_url, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      accountId,
      profile.provider,
      profile.subject,
      profile.email,
      profile.emailVerified ? 1 : 0,
      profile.username,
      profile.avatarUrl,
      isoNow(),
    );
  }

  function unlinkOAuthAccount(accountId: number, provider: OAuthProvider): boolean {
    const result = db
      .prepare("DELETE FROM oauth_accounts WHERE account_id = ? AND provider = ?")
      .run(accountId, provider);
    return Number(result.changes) > 0;
  }

  function createSession(tokenHash: string, accountId: number, expiresAt: string): void {
    db.prepare(
      "INSERT INTO sessions (token_hash, account_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
    ).run(tokenHash, accountId, isoNow(), expiresAt);
  }

  function findSession(tokenHash: string): AccountProfile | null {
    const row = db
      .prepare(
        `SELECT a.id, a.display_name, a.avatar_url, a.bio, a.role, a.disabled, a.created_at
         FROM sessions s JOIN accounts a ON a.id = s.account_id
         WHERE s.token_hash = ? AND s.expires_at > ? AND a.disabled = 0`,
      )
      .get(tokenHash, isoNow()) as AccountRow | undefined;
    return row ? mapAccount(row) : null;
  }

  function deleteSession(tokenHash: string): void {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
  }

  function deleteSessionsForAccount(accountId: number): void {
    db.prepare("DELETE FROM sessions WHERE account_id = ?").run(accountId);
  }

  function deleteExpiredSessions(): void {
    db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(isoNow());
  }

  function isAuthInitialized(): boolean {
    return getMeta("auth_initialized") === "1";
  }

  function markAuthInitialized(): void {
    setMeta("auth_initialized", "1");
  }

  function listStoredProviders(): StoredProviderConfig[] {
    const rows = db
      .prepare(
        "SELECT provider, enabled, client_id, client_secret_encrypted, extra_encrypted FROM auth_providers ORDER BY provider",
      )
      .all() as {
      provider: string;
      enabled: number;
      client_id: string;
      client_secret_encrypted: string | null;
      extra_encrypted: string | null;
    }[];
    return rows.map((row) => ({
      provider: row.provider as OAuthProvider,
      enabled: Boolean(row.enabled),
      clientId: row.client_id,
      clientSecretEncrypted: row.client_secret_encrypted,
      extraEncrypted: row.extra_encrypted,
    }));
  }

  function getStoredProvider(provider: OAuthProvider): StoredProviderConfig | null {
    const row = db
      .prepare(
        "SELECT provider, enabled, client_id, client_secret_encrypted, extra_encrypted FROM auth_providers WHERE provider = ?",
      )
      .get(provider) as
      | {
          provider: string;
          enabled: number;
          client_id: string;
          client_secret_encrypted: string | null;
          extra_encrypted: string | null;
        }
      | undefined;
    if (!row) return null;
    return {
      provider: row.provider as OAuthProvider,
      enabled: Boolean(row.enabled),
      clientId: row.client_id,
      clientSecretEncrypted: row.client_secret_encrypted,
      extraEncrypted: row.extra_encrypted,
    };
  }

  function saveStoredProvider(
    provider: OAuthProvider,
    input: {
      enabled: boolean;
      clientId: string;
      clientSecretEncrypted: string | null;
      extraEncrypted: string | null;
    },
  ): void {
    const now = isoNow();
    db.prepare(
      `INSERT INTO auth_providers
         (provider, enabled, client_id, client_secret_encrypted, extra_encrypted, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(provider) DO UPDATE SET
         enabled = excluded.enabled,
         client_id = excluded.client_id,
         client_secret_encrypted = COALESCE(excluded.client_secret_encrypted, auth_providers.client_secret_encrypted),
         extra_encrypted = COALESCE(excluded.extra_encrypted, auth_providers.extra_encrypted),
         updated_at = excluded.updated_at`,
    ).run(
      provider,
      input.enabled ? 1 : 0,
      input.clientId,
      input.clientSecretEncrypted,
      input.extraEncrypted,
      now,
      now,
    );
  }

  return {
    countAccounts,
    countAdmins,
    getAccountById,
    createAccount,
    updateAccountProfile,
    listLinkedProviders,
    countLinkedProviders,
    findAccountByOAuth,
    findAccountByVerifiedEmail,
    findAccountByDisplayName,
    linkOAuthAccount,
    unlinkOAuthAccount,
    createSession,
    findSession,
    deleteSession,
    deleteSessionsForAccount,
    deleteExpiredSessions,
    isAuthInitialized,
    markAuthInitialized,
    listStoredProviders,
    getStoredProvider,
    saveStoredProvider,
    getStoredSettings,
    getSettings,
    saveSettings,
    isSeeded() {
      return getMeta("seeded") === "1";
    },
    markSeeded() {
      setMeta("seeded", "1");
    },
    listTags,
    getTagById(id) {
      const row = db.prepare("SELECT id, name, slug FROM tags WHERE id = ?").get(id) as
        | { id: number; name: string; slug: string }
        | undefined;
      return row ? mapTag(row) : null;
    },
    ensureTag,
    renameTag(id, name) {
      const existing = db.prepare("SELECT id FROM tags WHERE id = ?").get(id);
      if (!existing) return null;
      const conflict = db.prepare("SELECT 1 FROM tags WHERE name = ? AND id != ?").get(name, id);
      if (conflict) return null;
      db.prepare("UPDATE tags SET name = ? WHERE id = ?").run(name, id);
      const row = db.prepare("SELECT id, name, slug FROM tags WHERE id = ?").get(id) as {
        id: number;
        name: string;
        slug: string;
      };
      return mapTag(row);
    },
    deleteTag(id) {
      const result = db.prepare("DELETE FROM tags WHERE id = ?").run(id);
      return Number(result.changes) > 0;
    },
    listPosts,
    getPostBySlug,
    getPostById,
    slugTaken(slug, excludeId) {
      const row =
        excludeId === undefined
          ? db.prepare("SELECT 1 FROM posts WHERE slug = ?").get(slug)
          : db.prepare("SELECT 1 FROM posts WHERE slug = ? AND id != ?").get(slug, excludeId);
      return Boolean(row);
    },
    createPost,
    updatePost,
    deletePost,
    setPostStatus,
    getNeighbors,
    getRelated,
    getArchive,
    getSitemapPosts,
    listRecentPublished,
    incrementView,
    isLiked,
    toggleLike,
    getPollByKey,
    getPollTally,
    getPollSelection,
    replacePollVotes,
    getPublicStats,
    getAdminStats,
    listComments,
    countApprovedCommentsForTarget,
    createComment,
    toggleCommentLike,
    getCommentById,
    listAdminComments,
    countPendingComments,
    setCommentStatus,
    deleteComment,
    getRecentComments,
    seedLike,
    seedView,
    syncViewsFromEvents,
  };
}
