import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { ApiError } from "../src/http.js";
import { detectImageExtension, saveUploadedImage } from "../src/uploads.js";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const GIF = Buffer.from("GIF89a", "latin1");
const WEBP = Buffer.concat([Buffer.from("RIFF", "latin1"), Buffer.alloc(4), Buffer.from("WEBP", "latin1")]);
const AVIF = Buffer.concat([
  Buffer.alloc(4),
  Buffer.from("ftypavif", "latin1"),
  Buffer.alloc(8),
]);

describe("upload signature detection", () => {
  it("detects supported image formats by magic bytes", () => {
    expect(detectImageExtension(PNG)).toBe("png");
    expect(detectImageExtension(JPEG)).toBe("jpg");
    expect(detectImageExtension(GIF)).toBe("gif");
    expect(detectImageExtension(WEBP)).toBe("webp");
    expect(detectImageExtension(AVIF)).toBe("avif");
  });

  it("rejects unknown payloads", () => {
    expect(detectImageExtension(Buffer.from("<svg></svg>"))).toBeNull();
    expect(detectImageExtension(Buffer.from("MZ"))).toBeNull();
  });
});

describe("saveUploadedImage", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "malsa-upload-test-"));

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("stores a validated image under a content hash", async () => {
    const result = await saveUploadedImage({ buffer: PNG, uploadDir: dir });
    expect(result.url).toMatch(/^\/uploads\/[a-f0-9]{24}\.png$/);
    const filename = result.url.split("/").pop()!;
    expect(readFileSync(path.join(dir, filename)).equals(PNG)).toBe(true);
  });

  it("rejects disguised non-images", async () => {
    await expect(
      saveUploadedImage({ buffer: Buffer.from("not an image"), uploadDir: dir }),
    ).rejects.toBeInstanceOf(ApiError);
  });
});
