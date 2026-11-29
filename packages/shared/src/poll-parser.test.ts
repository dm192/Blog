import { describe, expect, it } from "vitest";
import {
  createPollKey,
  createPollOptionKey,
  parsePollBlocks,
  serializePollDefinition,
  validatePollBlocks,
} from "./poll-parser.js";
import { countWords, excerptFromMarkdown } from "./utils.js";

const VALID = {
  key: "p_abcdefgh1234",
  question: "今天读得开心吗？",
  allowMultiple: false,
  options: [
    { key: "o_abcdef12", label: "开心" },
    { key: "o_abcdef34", label: "一般" },
  ],
};

function block(def: unknown): string {
  return ["```poll", JSON.stringify(def, null, 2), "```"].join("\n");
}

describe("poll parser", () => {
  it("extracts a poll block from article markdown", () => {
    const markdown = `# 标题\n\n${block(VALID)}\n\n正文`;
    const result = validatePollBlocks(markdown);
    expect(result.errors).toEqual([]);
    expect(result.definitions).toEqual([VALID]);
    expect(result.blocks[0]?.raw).toContain('"question"');
    expect(result.blocks[0]?.start).toBe(markdown.indexOf("```poll"));
  });

  it("supports multiple polls and tilde fences", () => {
    const second = { ...VALID, key: "p_xyz98765432", question: "第二个问题" };
    const markdown = `${block(VALID)}\n\n~~~poll\n${JSON.stringify(second)}\n~~~`;
    const result = validatePollBlocks(markdown);
    expect(result.errors).toEqual([]);
    expect(result.definitions.map((item) => item.key)).toEqual([VALID.key, second.key]);
  });

  it("does not treat a poll fence inside a normal code block as live", () => {
    const markdown = ["~~~md", block(VALID), "~~~"].join("\n");
    expect(parsePollBlocks(markdown)).toEqual([]);
  });

  it("reports invalid JSON", () => {
    const markdown = "```poll\n{not json}\n```";
    const result = validatePollBlocks(markdown);
    expect(result.errors[0]?.message).toContain("JSON");
    expect(result.definitions).toEqual([]);
  });

  it("reports duplicate poll keys", () => {
    const result = validatePollBlocks(`${block(VALID)}\n\n${block(VALID)}`);
    expect(result.errors[0]?.message).toContain("重复");
  });

  it("reports an unclosed fence", () => {
    const result = validatePollBlocks("```poll\n{}");
    expect(result.errors[0]?.message).toContain("没有闭合");
  });

  it("round-trips serialization", () => {
    const serialized = serializePollDefinition(VALID);
    expect(parsePollBlocks(serialized)[0]?.definition).toEqual(VALID);
  });

  it("generates valid key formats", () => {
    expect(createPollKey()).toMatch(/^p_[a-z0-9]{16}$/);
    expect(createPollOptionKey()).toMatch(/^o_[a-z0-9]{12}$/);
  });

  it("keeps poll blocks out of summary and word count", () => {
    const content = `正文内容\n\n${block(VALID)}`;
    expect(captionSafe(content)).not.toContain("今天读得开心吗");
    expect(countWords(content)).toBe(4);
  });
});

function captionSafe(content: string): string {
  return excerptFromMarkdown(content, 500);
}
