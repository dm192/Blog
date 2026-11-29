import {
  pollVoteInputSchema,
  type PollOptionView,
  type PollView,
} from "@malsa/shared";
import type { FastifyInstance } from "fastify";
import { badRequest, notFound, parseWith } from "../http.js";
import type { PollRecord, PollTally } from "../store.js";
import type { RouteContext } from "./context.js";
import { requireUser } from "./guards.js";

interface KeyParams {
  key: string;
}

function percentOf(votes: number, voters: number): number {
  if (voters <= 0) return 0;
  return Math.round((votes / voters) * 1000) / 10;
}

function toPollView(args: {
  poll: PollRecord;
  viewerId: number | null;
  selection: string[];
  tally: PollTally;
}): PollView {
  const hasVoted = args.selection.length > 0;
  const resultsVisible = hasVoted;
  const totalVoters = resultsVisible ? args.tally.totalVoters : null;
  const options: PollOptionView[] = args.poll.options.map((option) => {
    const votes = resultsVisible ? (args.tally.counts.get(option.id) ?? 0) : null;
    return {
      key: option.key,
      label: option.label,
      votes,
      percent:
        votes !== null && totalVoters !== null ? percentOf(votes, totalVoters) : null,
      selected: args.selection.includes(option.key),
    };
  });
  return {
    key: args.poll.pollKey,
    question: args.poll.question,
    allowMultiple: args.poll.allowMultiple,
    hasVoted,
    canVote: args.poll.postStatus === "published",
    resultsVisible,
    totalVoters,
    options,
  };
}

export async function registerPollRoutes(
  app: FastifyInstance,
  ctx: RouteContext,
): Promise<void> {
  app.get<{ Params: KeyParams }>("/api/polls/:key", async (request) => {
    const poll = ctx.store.getPollByKey(request.params.key);
    if (!poll) throw notFound("投票不存在");
    if (poll.postStatus !== "published" && request.user?.role !== "admin") {
      throw notFound("投票不存在");
    }
    const viewerId = request.user?.id ?? null;
    const selection = viewerId ? ctx.store.getPollSelection(poll.id, viewerId) : [];
    const tally = selection.length > 0
      ? ctx.store.getPollTally(poll.id)
      : { totalVoters: 0, counts: new Map<number, number>() };
    return {
      data: toPollView({ poll, viewerId, selection, tally }),
    };
  });

  app.post<{ Params: KeyParams }>(
    "/api/polls/:key/vote",
    { preHandler: requireUser, config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (request) => {
      const user = request.user!;
      const poll = ctx.store.getPollByKey(request.params.key);
      if (!poll || poll.postStatus !== "published") throw notFound("投票不存在");
      const input = parseWith(pollVoteInputSchema, request.body);
      const keys = [...new Set(input.optionKeys)];
      if (!poll.allowMultiple && keys.length !== 1) {
        throw badRequest("这是一个单选投票，只能选择一个选项");
      }
      const allowed = new Set(poll.options.map((option) => option.key));
      if (keys.some((key) => !allowed.has(key))) {
        throw badRequest("选项不属于这个投票");
      }
      try {
        ctx.store.replacePollVotes(poll.id, user.id, keys);
      } catch (error) {
        throw badRequest(error instanceof Error ? error.message : "投票失败");
      }
      const selection = ctx.store.getPollSelection(poll.id, user.id);
      const tally = ctx.store.getPollTally(poll.id);
      return {
        data: toPollView({ poll, viewerId: user.id, selection, tally }),
      };
    },
  );
}
