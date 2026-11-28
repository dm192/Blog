import { DEFAULT_SITE_SETTINGS, type SiteSettings } from "@malsa/shared";

export type BootIdentity = Pick<
  SiteSettings,
  "siteTitle" | "brandLatin" | "brandSubtitle" | "introSubtitle" | "introKicker"
>;

const FIELDS: Array<keyof BootIdentity> = [
  "siteTitle",
  "brandLatin",
  "brandSubtitle",
  "introSubtitle",
  "introKicker",
];

function asText(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() !== "" ? value.trim().slice(0, 120) : fallback;
}

/**
 * Read the server-injected identity from the boot JSON. This lets the intro use
 * the configured title before the /api/site query resolves, so a slow network
 * cannot make the wordmark change mid-sequence.
 */
export function readBootIdentity(): BootIdentity {
  const fallback: BootIdentity = {
    siteTitle: DEFAULT_SITE_SETTINGS.siteTitle,
    brandLatin: DEFAULT_SITE_SETTINGS.brandLatin,
    brandSubtitle: DEFAULT_SITE_SETTINGS.brandSubtitle,
    introSubtitle: DEFAULT_SITE_SETTINGS.introSubtitle,
    introKicker: DEFAULT_SITE_SETTINGS.introKicker,
  };
  if (typeof document === "undefined") return fallback;
  const node = document.getElementById("malsa-boot-data");
  if (!node?.textContent) return fallback;
  try {
    const parsed = JSON.parse(node.textContent) as Record<string, unknown>;
    const result = { ...fallback };
    for (const field of FIELDS) {
      result[field] = asText(parsed[field], fallback[field]);
    }
    return result;
  } catch {
    return fallback;
  }
}
