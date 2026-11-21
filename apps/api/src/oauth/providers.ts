import { OAUTH_PROVIDERS, type OAuthProvider } from "@malsa/shared";

export type ProviderKind = "oidc" | "oauth2";

export interface ProviderField {
  key: "clientId" | "clientSecret" | "tenant" | "teamId" | "keyId" | "privateKey" | "servicesId";
  label: string;
  placeholder?: string;
  secret?: boolean;
  textarea?: boolean;
  required?: boolean;
  hint?: string;
}

export interface ProviderDefinition {
  id: OAuthProvider;
  label: string;
  kind: ProviderKind;
  issuer?: string;
  authorizationEndpoint?: string;
  tokenEndpoint?: string;
  userInfoEndpoint?: string;
  scopes: string[];
  fields: ProviderField[];
  responseMode?: string;
  hint: string;
}

const COMMON_CLIENT_FIELDS: ProviderField[] = [
  { key: "clientId", label: "Client ID", required: true },
  { key: "clientSecret", label: "Client Secret", secret: true, required: true },
];

export const PROVIDER_DEFINITIONS: Record<OAuthProvider, ProviderDefinition> = {
  google: {
    id: "google",
    label: "Google",
    kind: "oidc",
    issuer: "https://accounts.google.com",
    scopes: ["openid", "email", "profile"],
    fields: COMMON_CLIENT_FIELDS,
    hint: "Google Cloud Console → API 和服务 → 凭据 → OAuth 客户端 ID（Web 应用）。",
  },
  github: {
    id: "github",
    label: "GitHub",
    kind: "oauth2",
    authorizationEndpoint: "https://github.com/login/oauth/authorize",
    tokenEndpoint: "https://github.com/login/oauth/access_token",
    userInfoEndpoint: "https://api.github.com/user",
    scopes: ["read:user", "user:email"],
    fields: COMMON_CLIENT_FIELDS,
    hint: "GitHub → Settings → Developer settings → OAuth Apps → New OAuth App。",
  },
  microsoft: {
    id: "microsoft",
    label: "Microsoft",
    kind: "oauth2",
    scopes: ["openid", "profile", "email"],
    fields: [
      ...COMMON_CLIENT_FIELDS,
      {
        key: "tenant",
        label: "Tenant",
        placeholder: "common",
        hint: "默认 common；组织账号可填 tenant ID。",
      },
    ],
    hint: "Microsoft Entra 管理中心 → 应用注册 → 添加 Web 平台重定向 URI。",
  },
  apple: {
    id: "apple",
    label: "Apple",
    kind: "oidc",
    issuer: "https://appleid.apple.com",
    scopes: ["openid", "name", "email"],
    responseMode: "form_post",
    fields: [
      {
        key: "servicesId",
        label: "Services ID / Client ID",
        required: true,
        hint: "Apple Developer → Identifiers → Services IDs。",
      },
      {
        key: "teamId",
        label: "Team ID",
        required: true,
      },
      {
        key: "keyId",
        label: "Key ID",
        required: true,
      },
      {
        key: "privateKey",
        label: "Private Key (.p8)",
        secret: true,
        textarea: true,
        required: true,
        hint: "只存一次，之后可留空保持不变；需要 Apple Developer Program（付费）。",
      },
    ],
    hint: "Apple 需要 HTTPS 回调地址、Services ID、Team ID、Key ID 与 .p8 私钥。",
  },
  x: {
    id: "x",
    label: "X",
    kind: "oauth2",
    authorizationEndpoint: "https://twitter.com/i/oauth2/authorize",
    tokenEndpoint: "https://api.x.com/2/oauth2/token",
    userInfoEndpoint: "https://api.x.com/2/users/me",
    scopes: ["users.read"],
    fields: [
      { key: "clientId", label: "Client ID", required: true },
      {
        key: "clientSecret",
        label: "Client Secret",
        secret: true,
        hint: "X 的 Web App 通常需要；若使用 public client 可留空。",
      },
    ],
    hint: "X Developer Portal → Projects & Apps → OAuth 2.0 Client ID 与回调地址。",
  },
};

export const PROVIDER_LIST = OAUTH_PROVIDERS.map((id) => PROVIDER_DEFINITIONS[id]);

export function isOAuthProvider(value: unknown): value is OAuthProvider {
  return typeof value === "string" && (OAUTH_PROVIDERS as readonly string[]).includes(value);
}

export interface ProviderExtra {
  tenant?: string;
  teamId?: string;
  keyId?: string;
  privateKey?: string;
  servicesId?: string;
}

export interface ProviderRuntimeConfig {
  provider: OAuthProvider;
  clientId: string;
  clientSecret: string;
  extra: ProviderExtra;
}

export function issuerFor(def: ProviderDefinition, extra: ProviderExtra): URL {
  if (def.id === "microsoft") {
    const tenant = (extra.tenant || "common").trim() || "common";
    return new URL(`https://login.microsoftonline.com/${encodeURIComponent(tenant)}/v2.0`);
  }
  if (!def.issuer) throw new Error(`provider ${def.id} has no issuer`);
  return new URL(def.issuer);
}
