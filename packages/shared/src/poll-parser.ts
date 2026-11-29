import { pollDefinitionSchema } from "./schemas.js";
import type { ParsedPollBlock, PollDefinition } from "./types.js";

export interface PollValidationError {
  index: number;
  start: number;
  message: string;
}

export interface PollValidationResult {
  definitions: PollDefinition[];
  errors: PollValidationError[];
  blocks: ParsedPollBlock[];
}

interface Fence {
  char: "`" | "~";
  length: number;
  info: string;
}

function fenceOf(line: string): Fence | null {
  const match = /^ {0,3}(`{3,}|~{3,})[ \t]*(.*)$/.exec(line);
  if (!match) return null;
  const marker = match[1]!;
  return {
    char: marker[0] as "`" | "~",
    length: marker.length,
    info: match[2] ?? "",
  };
}

function isClosingFence(line: string, open: Fence): boolean {
  const match = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line);
  if (!match) return false;
  const marker = match[1]!;
  return marker[0] === open.char && marker.length >= open.length;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Find custom poll fenced blocks without touching the rest of the Markdown.
 * Ordinary fenced code blocks are skipped, so a literal ```poll inside a code
 * sample is not mistaken for a live poll.
 */
export function parsePollBlocks(markdown: string): ParsedPollBlock[] {
  const lines = markdown.split("\n");
  const starts: number[] = [];
  let offset = 0;
  for (const line of lines) {
    starts.push(offset);
    offset += line.length + 1;
  }

  const clean = (index: number) => {
    const line = lines[index] ?? "";
    return line.endsWith("\r") ? line.slice(0, -1) : line;
  };

  const result: ParsedPollBlock[] = [];
  let index = 0;

  while (index < lines.length) {
    const opening = fenceOf(clean(index));
    if (!opening) {
      index += 1;
      continue;
    }

    const info = opening.info.trim();
    let closing = index + 1;
    while (closing < lines.length && !isClosingFence(clean(closing), opening)) {
      closing += 1;
    }

    const start = starts[index] ?? 0;
    const end = closing < lines.length ? (starts[closing] ?? markdown.length) + clean(closing).length : markdown.length;
    const raw = markdown.slice(start, end);

    if (info.toLowerCase() !== "poll") {
      index = closing < lines.length ? closing + 1 : lines.length;
      continue;
    }

    if (closing >= lines.length) {
      result.push({
        raw,
        start,
        end: markdown.length,
        definition: null,
        error: "投票代码块没有闭合（缺少 ``` 结尾）",
      });
      break;
    }

    const source = lines.slice(index + 1, closing).join("\n").trim();
    let definition: PollDefinition | null = null;
    let error: string | null = null;
    try {
      const parsed = JSON.parse(source) as unknown;
      const checked = pollDefinitionSchema.safeParse(parsed);
      if (checked.success) {
        definition = checked.data;
      } else {
        const issue = checked.error.issues[0];
        const path = issue?.path.length ? `（${issue.path.join(".")}）` : "";
        error = `投票配置格式不正确${path}：${issue?.message ?? "请检查字段"}`;
      }
    } catch (parseError) {
      error = `投票配置不是合法 JSON：${errorMessage(parseError)}`;
    }

    result.push({ raw, start, end, definition, error });
    index = closing + 1;
  }

  return result;
}

/** All poll definitions plus user-facing errors, suitable for save validation. */
export function validatePollBlocks(markdown: string): PollValidationResult {
  const blocks = parsePollBlocks(markdown);
  const errors: PollValidationError[] = [];
  const definitions: PollDefinition[] = [];
  const seen = new Set<string>();

  blocks.forEach((block, blockIndex) => {
    if (block.error || !block.definition) {
      errors.push({
        index: blockIndex,
        start: block.start,
        message: block.error ?? "投票配置无效",
      });
      return;
    }
    if (seen.has(block.definition.key)) {
      errors.push({
        index: blockIndex,
        start: block.start,
        message: `投票 key ${block.definition.key} 在本文重复出现`,
      });
      return;
    }
    seen.add(block.definition.key);
    definitions.push(block.definition);
  });

  return { definitions, errors, blocks };
}

export function serializePollDefinition(definition: PollDefinition): string {
  return ["```poll", JSON.stringify(definition, null, 2), "```"].join("\n");
}

export function createPollKey(): string {
  return `p_${randomKey(16)}`;
}

export function createPollOptionKey(): string {
  return `o_${randomKey(12)}`;
}

function randomKey(length: number): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes =
    typeof globalThis.crypto?.getRandomValues === "function"
      ? globalThis.crypto.getRandomValues(new Uint8Array(length))
      : Array.from({ length }, () => Math.floor(Math.random() * 256));
  return Array.from(bytes, (value) => alphabet[value % alphabet.length]).join("");
}
