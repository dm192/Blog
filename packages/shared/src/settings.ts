import { siteSettingsSchema } from "./schemas.js";
import type { SiteSettings } from "./types.js";

/** Shipped defaults; also the fallback when stored settings are invalid. */
export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  siteTitle: "Malsa の 小窝",
  siteTagline: "把灵感、代码与生活，收进一间会发光的房间。",
  siteDescription: "Malsa 的个人博客：前端、设计、动效与生活随笔。",
  brandLatin: "MALSA",
  brandSubtitle: "LITTLE NEST",
  introSubtitle: "A LITTLE NEST IN THE AURORA",
  introKicker: "OPENING SEQUENCE // 001",
  authorName: "Malsa",
  authorBio: "前端开发者，喜欢把界面做成会呼吸的东西，也是 DeyloomUI 的作者。",
  authorAvatarUrl: "",
  location: "地球 · 某处",
  githubUrl: "https://github.com/dm192",
  email: "",
  heroKicker: "WELCOME TO MY LITTLE NEST",
  footerNote: "愿每一次敲击，都落进温柔的光里。",
  commentAutoApprove: true,
  siteUrl: "",
};

export const SITE_SETTINGS_KEYS = Object.keys(DEFAULT_SITE_SETTINGS) as (keyof SiteSettings)[];

/**
 * Merge the key/value rows stored in SQLite over the defaults, validate the
 * result and fall back to the defaults if a value was corrupted by hand.
 */
export function mergeSiteSettings(
  stored: Record<string, unknown> | null | undefined,
): SiteSettings {
  const merged: Record<string, unknown> = { ...DEFAULT_SITE_SETTINGS };
  if (stored) {
    for (const key of SITE_SETTINGS_KEYS) {
      const value = stored[key];
      if (value !== undefined && value !== null) merged[key] = value;
    }
  }
  const parsed = siteSettingsSchema.safeParse(merged);
  return parsed.success ? parsed.data : DEFAULT_SITE_SETTINGS;
}
