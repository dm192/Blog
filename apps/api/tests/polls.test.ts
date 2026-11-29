import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PollView } from "@malsa/shared";
import {
  createAccountSession,
  createTestApp,
  devLogin,
  type TestContext,
} from "./helpers.js";

const SINGLE = {
  key: "p_singlepoll1234",
  question: "你更喜欢哪种节奏？",
  allowMultiple: false,
  options: [
    { key: "o_slow1234", label: "慢一点" },
    { key: "o_fast5678", label: "快一点" },
  ],
};

const MULTI = {
  key: "p_multipoll5678",
  question: "你会用哪些方式阅读？",
  allowMultiple: true,
  options: [
    { key: "o_morning1", label: "早上" },
    { key: "o_evening2", label: "晚上" },
    { key: "o_weekend3", label: "周末" },
  ],
};

function pollBlock(definition: unknown): string {
  return ["```poll", JSON.stringify(definition, null, 2), "```"].join("\n");
}

function content(...definitions: unknown[]): string {
  return [
    "## 正文",
    "",
    "读到这里，想听听你的想法。",
    "",
    ...definitions.flatMap((definition) => [pollBlock(definition), ""]),
    "最后一段。",
  ].join("\n");
}

describe("embedded polls", () => {
  let ctx: TestContext;
  let adminCookie: string;
  let memberCookie: string;

  beforeAll(async () => {
    ctx = await createTestApp();
    adminCookie = (await devLogin(ctx.app, "admin")).cookie;
    memberCookie = (await devLogin(ctx.app, "member")).cookie;
  });

  afterAll(async () => {
    await ctx.close();
  });

  async function createPost(payload: Record<string, unknown>) {
    return ctx.app.inject({
      method: "POST",
      url: "/api/admin/posts",
      headers: { cookie: adminCookie },
      payload,
    });
  }

  async function updatePost(id: number, payload: Record<string, unknown>) {
    return ctx.app.inject({
      method: "PUT",
      url: `/api/admin/posts/${id}`,
      headers: { cookie: adminCookie },
      payload,
    });
  }

  async function getPoll(key: string, cookie?: string) {
    return ctx.app.inject({
      method: "GET",
      url: `/api/polls/${key}`,
      headers: cookie ? { cookie } : {},
    });
  }

  async function votePoll(key: string, optionKeys: string[], cookie: string) {
    return ctx.app.inject({
      method: "POST",
      url: `/api/polls/${key}/vote`,
      headers: { cookie },
      payload: { optionKeys },
    });
  }

  it("saves embedded poll definitions with the post and hides results before voting", async () => {
    const created = await createPost({
      title: "带投票的文章",
      content: content(SINGLE, MULTI),
      status: "published",
    });
    expect(created.statusCode).toBe(201);
    const post = created.json<{ data: { id: number } }>().data;

    const single = await getPoll(SINGLE.key);
    expect(single.statusCode).toBe(200);
    const view = single.json<{ data: PollView }>().data;
    expect(view).toMatchObject({
      key: SINGLE.key,
      question: SINGLE.question,
      allowMultiple: false,
      hasVoted: false,
      resultsVisible: false,
      totalVoters: null,
    });
    expect(view.options).toHaveLength(2);
    expect(view.options.every((option) => option.votes === null && option.percent === null)).toBe(
      true,
    );

    const multi = await getPoll(MULTI.key);
    expect(multi.statusCode).toBe(200);
    expect(multi.json<{ data: PollView }>().data.options).toHaveLength(3);

    const anonymousVote = await votePoll(SINGLE.key, [SINGLE.options[0]!.key], "");
    expect(anonymousVote.statusCode).toBe(401);
    expect(post.id).toBeGreaterThan(0);
  });

  it("votes as an account, replaces single-choice votes and reveals results", async () => {
    const first = await votePoll(SINGLE.key, [SINGLE.options[0]!.key], memberCookie);
    expect(first.statusCode).toBe(200);
    const firstView = first.json<{ data: PollView }>().data;
    expect(firstView.hasVoted).toBe(true);
    expect(firstView.resultsVisible).toBe(true);
    expect(firstView.totalVoters).toBe(1);
    expect(firstView.options.find((option) => option.key === SINGLE.options[0]!.key)?.votes).toBe(1);

    const changed = await votePoll(SINGLE.key, [SINGLE.options[1]!.key], memberCookie);
    expect(changed.statusCode).toBe(200);
    const changedView = changed.json<{ data: PollView }>().data;
    expect(changedView.totalVoters).toBe(1);
    expect(changedView.options.find((option) => option.key === SINGLE.options[0]!.key)?.votes).toBe(0);
    expect(changedView.options.find((option) => option.key === SINGLE.options[1]!.key)?.votes).toBe(1);

    const wrongCount = await votePoll(SINGLE.key, [SINGLE.options[0]!.key, SINGLE.options[1]!.key], memberCookie);
    expect(wrongCount.statusCode).toBe(400);

    const anonymousRead = await getPoll(SINGLE.key);
    expect(anonymousRead.json<{ data: PollView }>().data.resultsVisible).toBe(false);
  });

  it("supports multiple choice and aggregates voters", async () => {
    const voted = await votePoll(
      MULTI.key,
      [MULTI.options[0]!.key, MULTI.options[2]!.key],
      memberCookie,
    );
    expect(voted.statusCode).toBe(200);
    const view = voted.json<{ data: PollView }>().data;
    expect(view.hasVoted).toBe(true);
    expect(view.totalVoters).toBe(1);
    expect(view.options.find((option) => option.key === MULTI.options[0]!.key)?.votes).toBe(1);
    expect(view.options.find((option) => option.key === MULTI.options[2]!.key)?.votes).toBe(1);

    const second = createAccountSession(ctx, { displayName: "第二读者", role: "member" });
    const secondVote = await votePoll(MULTI.key, [MULTI.options[1]!.key], second.cookie);
    expect(secondVote.statusCode).toBe(200);
    const secondView = secondVote.json<{ data: PollView }>().data;
    expect(secondView.totalVoters).toBe(2);
    expect(secondView.options.find((option) => option.key === MULTI.options[1]!.key)?.votes).toBe(1);
  });

  it("keeps polls hidden for drafts and blocks draft voting", async () => {
    const draft = await createPost({
      title: "草稿投票",
      content: content({
        ...SINGLE,
        key: "p_draftpoll9999",
        options: [
          { key: "o_drafta111", label: "A" },
          { key: "o_draftb222", label: "B" },
        ],
      }),
      status: "draft",
    });
    expect(draft.statusCode).toBe(201);
    const id = draft.json<{ data: { id: number } }>().data.id;

    expect((await getPoll("p_draftpoll9999")).statusCode).toBe(404);
    const adminRead = await getPoll("p_draftpoll9999", adminCookie);
    expect(adminRead.statusCode).toBe(200);
    expect(adminRead.json<{ data: PollView }>().data.canVote).toBe(false);
    expect((await votePoll("p_draftpoll9999", ["o_drafta111"], memberCookie)).statusCode).toBe(404);

    await ctx.app.inject({
      method: "POST",
      url: `/api/admin/posts/${id}/status`,
      headers: { cookie: adminCookie },
      payload: { status: "published" },
    });
    const published = await getPoll("p_draftpoll9999", memberCookie);
    expect(published.statusCode).toBe(200);
    expect(published.json<{ data: PollView }>().data.canVote).toBe(true);
    expect((await votePoll("p_draftpoll9999", ["o_drafta111"], memberCookie)).statusCode).toBe(200);
  });

  it("keeps votes for unchanged option keys and drops removed options", async () => {
    const created = await createPost({
      title: "编辑投票的文章",
      content: content({
        ...SINGLE,
        key: "p_editpoll12345",
        options: [
          { key: "o_editkeep1", label: "保留" },
          { key: "o_editremove", label: "删除" },
        ],
      }),
      status: "published",
    });
    const id = created.json<{ data: { id: number } }>().data.id;
    await votePoll("p_editpoll12345", ["o_editremove"], memberCookie);

    const renamed = await updatePost(id, {
      title: "编辑投票的文章",
      content: content({
        ...SINGLE,
        key: "p_editpoll12345",
        options: [
          { key: "o_editkeep1", label: "保留（改名）" },
          { key: "o_editremove", label: "删除" },
        ],
      }),
      status: "published",
    });
    expect(renamed.statusCode).toBe(200);
    const afterRename = (await getPoll("p_editpoll12345", memberCookie)).json<{
      data: PollView;
    }>().data;
    expect(afterRename.options.find((option) => option.key === "o_editremove")?.votes).toBe(1);

    const removed = await updatePost(id, {
      title: "编辑投票的文章",
      content: content({
        ...SINGLE,
        key: "p_editpoll12345",
        options: [
          { key: "o_editkeep1", label: "保留（改名）" },
          { key: "o_editreplace", label: "另一个选项" },
        ],
      }),
      status: "published",
    });
    expect(removed.statusCode).toBe(200);
    const afterRemoval = (await getPoll("p_editpoll12345", memberCookie)).json<{
      data: PollView;
    }>().data;
    expect(afterRemoval.options.find((option) => option.key === "o_editremove")).toBeUndefined();
    expect(afterRemoval.hasVoted).toBe(false);
    expect(afterRemoval.totalVoters).toBeNull();

    const toMultiple = await updatePost(id, {
      title: "编辑投票的文章",
      content: content({
        ...SINGLE,
        key: "p_editpoll12345",
        allowMultiple: true,
        options: [
          { key: "o_editkeep1", label: "保留（改名）" },
          { key: "o_editreplace", label: "另一个选项" },
        ],
      }),
      status: "published",
    });
    expect(toMultiple.statusCode).toBe(200);
    const afterModeChange = (await getPoll("p_editpoll12345", memberCookie)).json<{
      data: PollView;
    }>().data;
    expect(afterModeChange.allowMultiple).toBe(true);
    expect(afterModeChange.resultsVisible).toBe(false);
    expect(afterModeChange.totalVoters).toBeNull();

    const removedPoll = await updatePost(id, {
      title: "编辑投票的文章",
      content: "这篇文章不再有投票。",
      status: "published",
    });
    expect(removedPoll.statusCode).toBe(200);
    expect((await getPoll("p_editpoll12345")).statusCode).toBe(404);
  });

  it("rejects malformed polls and duplicate keys across posts", async () => {
    const malformed = await createPost({
      title: "坏投票",
      content: "```poll\n{ not json }\n```",
      status: "draft",
    });
    expect(malformed.statusCode).toBe(400);

    const first = await createPost({
      title: "key 占用",
      content: content({ ...SINGLE, key: "p_conflict12345" }),
      status: "draft",
    });
    expect(first.statusCode).toBe(201);
    const second = await createPost({
      title: "key 冲突",
      content: content({ ...SINGLE, key: "p_conflict12345" }),
      status: "draft",
    });
    expect(second.statusCode).toBe(400);
  });
});
