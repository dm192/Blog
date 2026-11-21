import type { OAuthProvider, OAuthProviderInfo, ProviderConfigInput } from "@malsa/shared";
import type { Config } from "../config.js";
import type { Store } from "../store.js";
import {
  PROVIDER_DEFINITIONS,
  PROVIDER_LIST,
  type ProviderExtra,
  type ProviderRuntimeConfig,
} from "./providers.js";
import { providerSecretBox } from "./security.js";

function parseExtra(raw: string | null): ProviderExtra {
  if (!raw) return {};
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    const extra: ProviderExtra = {};
    for (const key of ["tenant", "teamId", "keyId", "privateKey", "servicesId"] as const) {
      if (typeof value[key] === "string") extra[key] = value[key];
    }
    return extra;
  } catch {
    return {};
  }
}

/** Decrypt the stored provider config. Returns null when the provider is incomplete. */
export function runtimeConfigFor(
  config: Config,
  store: Store,
  provider: OAuthProvider,
): ProviderRuntimeConfig | null {
  const row = store.getStoredProvider(provider);
  if (!row || !row.clientId.trim()) return null;
  const box = providerSecretBox(config, provider);
  const clientSecret = box.open(row.clientSecretEncrypted) ?? "";
  const extra = parseExtra(box.open(row.extraEncrypted));
  const def = PROVIDER_DEFINITIONS[provider];
  if (provider === "apple") {
    if (!extra.teamId || !extra.keyId || !extra.privateKey) return null;
    extra.servicesId = extra.servicesId || row.clientId;
  }
  if (!def.fields.every((field) => {
    if (!field.required) return true;
    if (field.key === "clientId" || field.key === "servicesId") return Boolean(row.clientId);
    if (field.key === "clientSecret") return Boolean(clientSecret);
    return Boolean((extra as Record<string, unknown>)[field.key]);
  })) {
    return null;
  }
  return {
    provider,
    clientId: row.clientId,
    clientSecret,
    extra,
  };
}

export interface ProviderAdminView extends OAuthProviderInfo {
  clientId: string;
  tenant: string;
  teamId: string;
  keyId: string;
  hasSecret: boolean;
  hasPrivateKey: boolean;
}

export function providerAdminViews(config: Config, store: Store): ProviderAdminView[] {
  const stored = new Map(store.listStoredProviders().map((row) => [row.provider, row]));
  return PROVIDER_LIST.map((def) => {
    const row = stored.get(def.id);
    const extra = parseExtra(
      row ? providerSecretBox(config, def.id).open(row.extraEncrypted) : null,
    );
    return {
      id: def.id,
      label: def.label,
      enabled: Boolean(row?.enabled),
      configured: runtimeConfigFor(config, store, def.id) !== null,
      clientId: row?.clientId ?? "",
      tenant: extra.tenant ?? "",
      teamId: extra.teamId ?? "",
      keyId: extra.keyId ?? "",
      hasSecret: Boolean(row?.clientSecretEncrypted),
      hasPrivateKey: Boolean(extra.privateKey),
    };
  });
}

export function providerInfos(config: Config, store: Store): OAuthProviderInfo[] {
  const stored = new Map(store.listStoredProviders().map((row) => [row.provider, row]));
  return PROVIDER_LIST.map((def) => {
    const row = stored.get(def.id);
    return {
      id: def.id,
      label: def.label,
      enabled: Boolean(row?.enabled),
      configured: runtimeConfigFor(config, store, def.id) !== null,
    };
  });
}

export function saveProviderInput(
  config: Config,
  store: Store,
  input: ProviderConfigInput,
): void {
  const def = PROVIDER_DEFINITIONS[input.provider];
  const box = providerSecretBox(config, input.provider);
  const existing = store.getStoredProvider(input.provider);

  // A blank secret means "keep the current one"; only replace when provided.
  const clientSecret =
    input.clientSecret.trim() !== ""
      ? box.seal(input.clientSecret.trim())
      : (existing?.clientSecretEncrypted ?? null);

  const extra: ProviderExtra = {};
  if (input.provider === "microsoft") extra.tenant = input.tenant.trim() || "common";
  if (input.provider === "apple") {
    extra.teamId = input.teamId.trim();
    extra.keyId = input.keyId.trim();
    extra.privateKey = input.privateKey.trim() || parseExtra(box.open(existing?.extraEncrypted ?? null)).privateKey;
    extra.servicesId = input.servicesId.trim() || input.clientId.trim();
  }

  // For Apple the public client id is the Services ID.
  const clientId =
    input.provider === "apple"
      ? input.servicesId.trim() || input.clientId.trim()
      : input.clientId.trim();

  const requiredMissing = def.fields.some((field) => {
    if (!field.required) return false;
    if (field.key === "clientId" || field.key === "servicesId") return !clientId;
    if (field.key === "clientSecret") return !clientSecret;
    return !String((extra as Record<string, unknown>)[field.key] ?? "").trim();
  });
  // Disabling a provider should not require filling in new credentials.
  if (input.enabled && requiredMissing) {
    throw new Error("该登录方式还有必填字段没有填写");
  }

  store.saveStoredProvider(input.provider, {
    enabled: input.enabled,
    clientId,
    clientSecretEncrypted: clientSecret,
    extraEncrypted: Object.keys(extra).length > 0 ? box.seal(JSON.stringify(extra)) : null,
  });
}

export function providerLabel(provider: OAuthProvider): string {
  return PROVIDER_DEFINITIONS[provider].label;
}
