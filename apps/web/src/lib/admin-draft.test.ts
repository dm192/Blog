import { describe, expect, it } from "vitest";
import { adminDraftKey, serializeDraftForm } from "./admin-draft";

describe("admin local draft helpers", () => {
  it("uses stable keys for new and existing posts", () => {
    expect(adminDraftKey(12)).toBe("malsa:admin-draft:12");
    expect(adminDraftKey(undefined)).toBe("malsa:admin-draft:new");
  });

  it("serializes form snapshots and tolerates cycles", () => {
    expect(serializeDraftForm({ title: "hi", tags: ["a"] })).toBe(
      '{"title":"hi","tags":["a"]}',
    );
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(serializeDraftForm(cyclic)).toBe("");
  });
});
