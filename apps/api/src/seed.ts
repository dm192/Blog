import {
  countWords,
  DEFAULT_SITE_SETTINGS,
  type PostStatus,
} from "@malsa/shared";
import type { Config } from "./config.js";
import type { Store } from "./store.js";
import { seedPosts } from "./seed/posts.js";

function isoNow(): string {
  return new Date().toISOString();
}

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function daysAgo(days: number): Date {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  return date;
}

function ensureSettings(store: Store): void {
  if (Object.keys(store.getStoredSettings()).length === 0) {
    store.saveSettings(DEFAULT_SITE_SETTINGS);
  }
}

interface SeededComment {
  postIndex: number;
  author: string;
  content: string;
  status: "approved" | "pending";
  offsetDays: number;
}

const SEED_COMMENTS: SeededComment[] = [
  {
    postIndex: 0,
    author: "阿澈",
    content: "「动效是语法，不是装饰」这句太对了。我们团队也在做类似的统一，最后发现最难的不是曲线，而是说服大家不要自创。",
    status: "approved",
    offsetDays: 1,
  },
  {
    postIndex: 0,
    author: "Yuki",
    content: "三个弹簧预设这个思路很克制，想照搬到我们的小程序动画里试试。",
    status: "approved",
    offsetDays: 3,
  },
  {
    postIndex: 1,
    author: "树洞",
    content: "node:sqlite 直接内置确实省心，之前为了 better-sqlite3 的编译在 CI 里折腾了一整天。",
    status: "approved",
    offsetDays: 2,
  },
  {
    postIndex: 2,
    author: "Tina",
    content: "深色粉紫最怕糊成一片，文中说的「光要收敛」很实用，已经截图发给设计师了。",
    status: "approved",
    offsetDays: 4,
  },
  {
    postIndex: 3,
    author: "路过的前端",
    content: "看完默默打开了 package.json，发现确实有一半依赖可以删掉（笑）。",
    status: "pending",
    offsetDays: 1,
  },
  {
    postIndex: 4,
    author: "Nori",
    content: "Windows 下 CRLF 和路径分隔符真的是老生常谈，但每次都还会踩。",
    status: "pending",
    offsetDays: 2,
  },
  {
    postIndex: 5,
    author: "橙子",
    content: "写给「小窝」的这一段很动人。希望这个网站可以一直写下去。",
    status: "pending",
    offsetDays: 1,
  },
];

function seedDemoContent(store: Store): void {
  ensureSettings(store);

  const created: { id: number; publishedAt: string | null }[] = [];
  for (const post of seedPosts) {
    const createdAt = post.publishedAt ?? isoNow();
    const id = store.createPost({
      input: {
        title: post.title,
        slug: "",
        summary: post.summary,
        content: post.content,
        coverUrl: "",
        coverTone: post.coverTone,
        tags: post.tags,
        featured: post.featured,
        status: post.status as PostStatus,
      },
      slug: post.slug,
      wordCount: countWords(post.content),
      createdAt,
      publishedAt: post.publishedAt,
    });
    created.push({ id, publishedAt: post.publishedAt });
  }

  // Demo engagement: deterministic likes and view events so the stats and the
  // 14-day trend are not empty on a fresh checkout.
  created.forEach((post, index) => {
    // Drafts stay invisible to the public site, so they get no demo engagement.
    if (!post.publishedAt) return;
    const likeCount = 5 + ((index * 7) % 16);
    for (let like = 0; like < likeCount; like += 1) {
      store.seedLike(post.id, `seed-like-${post.id}-${like}`, daysAgo(like + 1).toISOString());
    }
    for (let dayOffset = 11; dayOffset >= 0; dayOffset -= 1) {
      const count = 3 + ((post.id + index + dayOffset) % 9);
      const day = dayKey(daysAgo(dayOffset));
      for (let visit = 0; visit < count; visit += 1) {
        store.seedView(
          post.id,
          `seed-view-${post.id}-${dayOffset}-${visit}`,
          day,
          daysAgo(dayOffset).toISOString(),
        );
      }
    }
    store.syncViewsFromEvents(post.id);
  });

  for (const comment of SEED_COMMENTS) {
    const post = created[comment.postIndex];
    if (!post) continue;
    const base = post.publishedAt ? new Date(post.publishedAt) : new Date();
    base.setUTCDate(base.getUTCDate() + comment.offsetDays);
    store.createComment({
      targetType: "post",
      targetId: post.id,
      parentId: null,
      accountId: null,
      authorName: comment.author,
      content: comment.content,
      status: comment.status,
      ipHash: "seed",
      createdAt: base.toISOString(),
    });
  }

  const guestbookSeeds = [
    {
      author: "小满",
      content: "从朋友那里点进来，结果在首页坐了很久。那个会转的球体和雨声一样的背景太安静了，_bookmark 了。",
      offsetDays: 2,
      replies: [
        { author: "Malsa", content: "谢谢你在这里坐一会儿。球体是我最喜欢打磨的一小块。", offsetDays: 1 },
      ],
    },
    {
      author: "Kai",
      content: "留言板这个想法很好，像以前博客的留言本。希望以后能在这里看到更多生活碎片。",
      offsetDays: 5,
      replies: [
        { author: "阿澈", content: "同感，比起只发文章，留言本更像一间开着门的房间。", offsetDays: 4 },
        { author: "Malsa", content: "会慢慢记下来的。欢迎常来。", offsetDays: 3 },
      ],
    },
    {
      author: "一只路过的猫",
      content: "喵。",
      offsetDays: 7,
      replies: [{ author: "Malsa", content: "喵。", offsetDays: 6 }],
    },
  ] as const;

  for (const message of guestbookSeeds) {
    const base = daysAgo(message.offsetDays);
    const createdMessage = store.createComment({
      targetType: "guestbook",
      targetId: 0,
      parentId: null,
      accountId: null,
      authorName: message.author,
      content: message.content,
      status: "approved",
      ipHash: "seed",
      createdAt: base.toISOString(),
    });
    for (const reply of message.replies) {
      store.createComment({
        targetType: "guestbook",
        targetId: 0,
        parentId: createdMessage.id,
        accountId: null,
        authorName: reply.author,
        content: reply.content,
        status: "approved",
        ipHash: "seed",
        createdAt: base.toISOString(),
      });
    }
  }
}

/**
 * Seed on an empty database. `demo` also writes the seven sample posts,
 * comments, guestbook messages, likes and view events; `minimal` only writes
 * default settings; `none` leaves the database untouched. No administrator is
 * created here: the first OAuth login through /setup claims that role.
 */
export function seedDatabase(store: Store, config: Config): void {
  if (config.seedMode === "none") return;
  if (!config.seedOnEmpty) return;
  if (store.isSeeded()) return;

  if (config.seedMode === "demo") {
    seedDemoContent(store);
  } else {
    ensureSettings(store);
  }

  store.markSeeded();
  if (config.seedMode === "demo") {
    console.info(`[seed] seeded ${seedPosts.length} sample posts and demo data`);
  }
}
