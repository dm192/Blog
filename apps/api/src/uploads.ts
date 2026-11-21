import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { UploadResult } from "@malsa/shared";
import { badRequest, payloadTooLarge } from "./http.js";

const MAX_IMAGE_BYTES = 6 * 1024 * 1024;

interface ImageSignature {
  extension: string;
  matches(buffer: Buffer): boolean;
}

const startsWith = (buffer: Buffer, bytes: number[]): boolean =>
  buffer.length >= bytes.length && bytes.every((byte, index) => buffer[index] === byte);

const asciiAt = (buffer: Buffer, offset: number, text: string): boolean =>
  buffer.length >= offset + text.length &&
  buffer.subarray(offset, offset + text.length).toString("latin1") === text;

const SIGNATURES: ImageSignature[] = [
  {
    extension: "png",
    matches: (buffer) => startsWith(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  },
  {
    extension: "jpg",
    matches: (buffer) => startsWith(buffer, [0xff, 0xd8, 0xff]),
  },
  {
    extension: "gif",
    matches: (buffer) => asciiAt(buffer, 0, "GIF87a") || asciiAt(buffer, 0, "GIF89a"),
  },
  {
    extension: "webp",
    matches: (buffer) => asciiAt(buffer, 0, "RIFF") && asciiAt(buffer, 8, "WEBP"),
  },
  {
    extension: "avif",
    matches: (buffer) =>
      asciiAt(buffer, 4, "ftyp") &&
      (asciiAt(buffer, 8, "avif") || asciiAt(buffer, 8, "avis")),
  },
];

export function detectImageExtension(buffer: Buffer): string | null {
  return SIGNATURES.find((signature) => signature.matches(buffer))?.extension ?? null;
}

export interface SaveImageOptions {
  buffer: Buffer;
  uploadDir: string;
}

/**
 * Validate uploaded bytes by magic number (not by the client-provided mime),
 * then store them under a content hash. The client receives a same-origin URL.
 */
export async function saveUploadedImage(options: SaveImageOptions): Promise<UploadResult> {
  const { buffer, uploadDir } = options;
  if (buffer.length === 0) throw badRequest("上传的文件是空的");
  if (buffer.length > MAX_IMAGE_BYTES) throw payloadTooLarge("图片不能超过 6MB");
  const extension = detectImageExtension(buffer);
  if (!extension) throw badRequest("只支持 PNG / JPEG / GIF / WebP / AVIF 图片");

  const digest = createHash("sha256").update(buffer).digest("hex").slice(0, 24);
  const filename = `${digest}.${extension}`;
  await mkdir(uploadDir, { recursive: true });
  await writeFile(path.join(uploadDir, filename), buffer);
  return { url: `/uploads/${filename}` };
}
