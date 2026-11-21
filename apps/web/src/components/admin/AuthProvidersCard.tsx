import {
  Badge,
  Button,
  Card,
  DeyloomIcons,
  Field,
  Input,
  SegmentedControl,
  Skeleton,
  Textarea,
  toast,
} from "@deyloom/react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { AdminAuthProvider, OAuthProvider, ProviderConfigInput } from "@malsa/shared";
import { ApiError } from "../../lib/api";
import { useAdminAuthProviders, useSaveAdminAuthProvider } from "../../lib/hooks";
import "../../styles/admin-auth.css";

export interface AuthProvidersCardProps {
  className?: string;
}

/**
 * `AdminAuthProvidersPayload["definitions"]` is declared as
 * `Omit<SetupProviderDefinition, "fields"> & { fields: ... }[]` in @malsa/shared,
 * which makes the array element type lose `id`/`label`/`hint`. Mirror the
 * documented wire shape locally instead of relying on that broken alias.
 */
interface ProviderDefinitionView {
  id: OAuthProvider;
  label: string;
  hint?: string;
  fields: ProviderFieldView[];
}

interface ProviderFieldView {
  key: string;
  label: string;
  placeholder?: string;
  hint?: string;
  secret?: boolean;
  textarea?: boolean;
  required?: boolean;
}

const FIELD_KEYS = [
  "clientId",
  "clientSecret",
  "tenant",
  "teamId",
  "keyId",
  "privateKey",
  "servicesId",
] as const;

type FieldKey = (typeof FIELD_KEYS)[number];

interface Draft {
  enabled: boolean;
  clientId: string;
  clientSecret: string;
  tenant: string;
  teamId: string;
  keyId: string;
  privateKey: string;
  servicesId: string;
}

const REQUIRED_FIELDS: Record<OAuthProvider, readonly FieldKey[]> = {
  google: ["clientId", "clientSecret"],
  github: ["clientId", "clientSecret"],
  microsoft: ["clientId", "clientSecret"],
  apple: ["servicesId", "teamId", "keyId", "privateKey"],
  x: ["clientId"],
};

const FALLBACK_LABELS: Record<FieldKey, string> = {
  clientId: "Client ID",
  clientSecret: "Client Secret",
  tenant: "Tenant",
  teamId: "Team ID",
  keyId: "Key ID",
  privateKey: "Private Key",
  servicesId: "Services ID",
};

const PROVIDER_MARKS: Record<OAuthProvider, string> = {
  google: "G",
  github: "GH",
  microsoft: "MS",
  apple: "A",
  x: "X",
};

function isFieldKey(value: string): value is FieldKey {
  return (FIELD_KEYS as readonly string[]).includes(value);
}

/** Server view -> editable draft. Stored secrets are never sent back, so they start blank. */
function createDraft(provider: AdminAuthProvider): Draft {
  const apple = provider.id === "apple";
  return {
    enabled: provider.enabled,
    clientId: apple ? "" : provider.clientId,
    clientSecret: "",
    tenant: provider.tenant,
    teamId: provider.teamId,
    keyId: provider.keyId,
    privateKey: "",
    servicesId: apple ? provider.clientId : "",
  };
}

function storedSecret(provider: AdminAuthProvider, key: FieldKey): boolean {
  if (key === "clientSecret") return provider.hasSecret;
  if (key === "privateKey") return provider.hasPrivateKey;
  return false;
}

function labelForField(key: FieldKey, definition: ProviderDefinitionView | undefined): string {
  return definition?.fields.find((field) => field.key === key)?.label ?? FALLBACK_LABELS[key];
}

function validateDraft(
  provider: AdminAuthProvider,
  definition: ProviderDefinitionView | undefined,
  draft: Draft,
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const key of REQUIRED_FIELDS[provider.id]) {
    if (storedSecret(provider, key)) continue;
    if (!draft[key].trim()) errors[key] = `${labelForField(key, definition)} 不能为空`;
  }
  return errors;
}

/**
 * Build the PUT payload. `ProviderConfigInput` (the zod output type re-exported
 * by @malsa/shared) lists every field as required, so unused fields are sent as
 * "". The server treats a blank clientSecret/privateKey as "keep the stored
 * value", which is exactly the "留空保持不变" contract.
 */
function buildPayload(provider: AdminAuthProvider, draft: Draft): ProviderConfigInput {
  const apple = provider.id === "apple";
  return {
    provider: provider.id,
    enabled: draft.enabled,
    clientId: apple ? draft.servicesId.trim() : draft.clientId.trim(),
    clientSecret: draft.clientSecret.trim(),
    tenant: provider.id === "microsoft" ? draft.tenant.trim() : "",
    teamId: apple ? draft.teamId.trim() : "",
    keyId: apple ? draft.keyId.trim() : "",
    privateKey: apple ? draft.privateKey.trim() : "",
    servicesId: apple ? draft.servicesId.trim() : "",
  };
}

function isDirty(provider: AdminAuthProvider, draft: Draft): boolean {
  const baseline = createDraft(provider);
  if (draft.enabled !== baseline.enabled) return true;
  if (draft.clientSecret.trim() !== "" || draft.privateKey.trim() !== "") return true;
  return (["clientId", "tenant", "teamId", "keyId", "servicesId"] as const).some(
    (key) => draft[key].trim() !== baseline[key].trim(),
  );
}

/** Clipboard API with a selection fallback for non-secure origins. */
async function writeClipboard(text: string): Promise<void> {
  if (typeof navigator !== "undefined" && typeof navigator.clipboard?.writeText === "function") {
    await navigator.clipboard.writeText(text);
    return;
  }
  const helper = document.createElement("textarea");
  helper.value = text;
  helper.setAttribute("readonly", "true");
  helper.style.position = "fixed";
  helper.style.top = "-9999px";
  helper.style.opacity = "0";
  document.body.appendChild(helper);
  helper.select();
  const copied = document.execCommand("copy");
  document.body.removeChild(helper);
  if (!copied) throw new Error("copy failed");
}

export function AuthProvidersCard({ className }: AuthProvidersCardProps) {
  const baseId = useId();
  const { data, isLoading, isError, error, refetch } = useAdminAuthProviders();
  const saveMutation = useSaveAdminAuthProvider();

  const [openId, setOpenId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, Record<string, string>>>({});
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copyTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    },
    [],
  );

  const definitions = useMemo(() => {
    const map = new Map<string, ProviderDefinitionView>();
    const list = (data?.definitions ?? []) as unknown as ProviderDefinitionView[];
    for (const definition of list) map.set(definition.id, definition);
    return map;
  }, [data]);

  const currentOrigin = typeof window === "undefined" ? "" : window.location.origin;
  const configuredOrigin = (data?.publicOrigin ?? "").trim().replace(/\/+$/, "");
  const callbackOrigin = configuredOrigin || currentOrigin;
  const callbackUrlFor = useCallback(
    (providerId: string) => `${callbackOrigin}/api/auth/oauth/${providerId}/callback`,
    [callbackOrigin],
  );

  const savingId = saveMutation.isPending ? (saveMutation.variables?.provider ?? null) : null;

  const originNote = configuredOrigin
    ? configuredOrigin === currentOrigin
      ? "服务端已配置 PUBLIC_ORIGIN，回调地址以此为准。"
      : `服务端已通过 PUBLIC_ORIGIN 固定回调域名为 ${configuredOrigin}，与当前访问域名 ${currentOrigin || "未知"} 不同；请在上方地址登记回调。`
    : "服务端未配置 PUBLIC_ORIGIN，回调地址会跟随当前访问域名；生产环境建议固定 PUBLIC_ORIGIN。";

  const toggleProvider = (provider: AdminAuthProvider) => {
    const willOpen = openId !== provider.id;
    setOpenId(willOpen ? provider.id : null);
    if (!willOpen) return;
    setDrafts((current) =>
      current[provider.id] ? current : { ...current, [provider.id]: createDraft(provider) },
    );
    setFormErrors((current) =>
      current[provider.id] ? current : { ...current, [provider.id]: "" },
    );
  };

  const updateDraft = (provider: AdminAuthProvider, patch: Partial<Draft>) => {
    setDrafts((current) => {
      const draft = current[provider.id];
      if (!draft) return current;
      return { ...current, [provider.id]: { ...draft, ...patch } };
    });
  };

  const updateField = (provider: AdminAuthProvider, key: FieldKey, value: string) => {
    setDrafts((current) => {
      const draft = current[provider.id];
      if (!draft) return current;
      return { ...current, [provider.id]: { ...draft, [key]: value } };
    });
    setFieldErrors((current) => {
      const errors = current[provider.id];
      if (!errors?.[key]) return current;
      const next = { ...errors };
      delete next[key];
      return { ...current, [provider.id]: next };
    });
    setFormErrors((current) =>
      current[provider.id] ? { ...current, [provider.id]: "" } : current,
    );
  };

  const resetDraft = (provider: AdminAuthProvider) => {
    setDrafts((current) => ({ ...current, [provider.id]: createDraft(provider) }));
    setFieldErrors((current) => ({ ...current, [provider.id]: {} }));
    setFormErrors((current) => ({ ...current, [provider.id]: "" }));
  };

  const submit = (event: FormEvent<HTMLFormElement>, provider: AdminAuthProvider) => {
    event.preventDefault();
    const draft = drafts[provider.id];
    if (!draft) return;
    const definition = definitions.get(provider.id);
    const errors = validateDraft(provider, definition, draft);
    if (Object.keys(errors).length > 0) {
      setFieldErrors((current) => ({ ...current, [provider.id]: errors }));
      setFormErrors((current) => ({
        ...current,
        [provider.id]: "请先补全标记为必填的字段，再保存。",
      }));
      return;
    }

    setFieldErrors((current) => ({ ...current, [provider.id]: {} }));
    setFormErrors((current) => ({ ...current, [provider.id]: "" }));

    saveMutation.mutate(buildPayload(provider, draft), {
      onSuccess: (result) => {
        const saved = result.data.providers.find((item) => item.id === provider.id);
        if (saved) {
          setDrafts((current) => ({ ...current, [provider.id]: createDraft(saved) }));
        } else {
          setDrafts((current) => {
            const currentDraft = current[provider.id];
            if (!currentDraft) return current;
            return {
              ...current,
              [provider.id]: { ...currentDraft, clientSecret: "", privateKey: "" },
            };
          });
        }
        toast({
          title: `${provider.label} 登录方式已保存`,
          description: saved?.enabled
            ? "已启用，该方式会出现在登录页。"
            : "配置已保存但尚未启用；切换到「启用」并保存后才会出现在登录页。",
          variant: "success",
        });
      },
      onError: (saveError) => {
        const message = saveError instanceof Error ? saveError.message : "保存失败，请稍后重试。";
        const serverFields = saveError instanceof ApiError ? saveError.fields : undefined;
        if (serverFields && Object.keys(serverFields).length > 0) {
          setFieldErrors((current) => ({ ...current, [provider.id]: serverFields }));
        }
        setFormErrors((current) => ({ ...current, [provider.id]: message }));
        toast({ title: "保存失败", description: message, variant: "danger" });
      },
    });
  };

  const copyCallback = async (provider: AdminAuthProvider) => {
    const url = callbackUrlFor(provider.id);
    try {
      await writeClipboard(url);
      setCopiedId(provider.id);
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => {
        setCopiedId((current) => (current === provider.id ? null : current));
      }, 1800);
      toast({
        title: "回调地址已复制",
        description: `${provider.label} 的回调地址已复制到剪贴板。`,
        variant: "success",
      });
    } catch {
      toast({
        title: "复制失败",
        description: "请手动选中回调地址复制。",
        variant: "danger",
      });
    }
  };

  const renderField = (
    provider: AdminAuthProvider,
    definition: ProviderDefinitionView | undefined,
    draft: Draft,
    field: ProviderFieldView,
  ) => {
    if (!isFieldKey(field.key)) return null;
    const key = field.key;
    const stored = storedSecret(provider, key);
    const required =
      !stored && (field.required === true || REQUIRED_FIELDS[provider.id].includes(key));
    const hint = (
      <span className="auth-provider__field-hint">
        {field.hint ? <span>{field.hint}</span> : null}
        {stored ? (
          <span className="auth-provider__stored">
            {key === "privateKey" ? "私钥已保存" : "密钥已保存"}（加密存储），留空保持不变。
          </span>
        ) : field.secret ? (
          <span className="auth-provider__stored auth-provider__stored--empty">
            尚未保存；填写后会加密存储。
          </span>
        ) : null}
      </span>
    );
    const placeholder = field.secret && stored ? "已保存，留空保持不变" : (field.placeholder ?? "");

    return (
      <Field
        key={field.key}
        label={field.label}
        hint={hint}
        error={fieldErrors[provider.id]?.[key]}
        required={required}
        className={
          field.textarea ? "auth-provider__field auth-provider__field--wide" : "auth-provider__field"
        }
      >
        {field.textarea ? (
          <Textarea
            value={draft[key]}
            onChange={(event) => updateField(provider, key, event.target.value)}
            placeholder={placeholder}
            minRows={4}
            maxRows={10}
            autoResize
            spellCheck={false}
            autoComplete="off"
            className="auth-provider__private-key"
            disabled={saveMutation.isPending}
          />
        ) : (
          <Input
            type={field.secret ? "password" : "text"}
            value={draft[key]}
            onChange={(event) => updateField(provider, key, event.target.value)}
            placeholder={placeholder}
            spellCheck={false}
            autoComplete="off"
            disabled={saveMutation.isPending}
          />
        )}
      </Field>
    );
  };

  const rootClassName = ["auth-providers", className].filter(Boolean).join(" ");

  return (
    <Card elevation={1} className={rootClassName}>
      <header className="auth-providers__head">
        <span className="kicker">AUTH / OAUTH</span>
        <h2 className="auth-providers__title" id={`${baseId}-title`}>
          登录与 OAuth
        </h2>
        <p className="auth-providers__lede">
          支持 Google / GitHub / Microsoft / Apple / X；只有已配置并启用的方式会出现在登录页。Secrets
          留空保持不变。
        </p>
      </header>

      <div className="auth-providers__body">
        {isLoading ? (
          <div className="auth-providers__skeleton" aria-busy="true" aria-live="polite">
            {[0, 1, 2].map((item) => (
              <div className="auth-providers__skeleton-row" key={item}>
                <Skeleton variant="circle" width={38} height={38} />
                <div className="auth-providers__skeleton-lines">
                  <Skeleton variant="text" width="32%" height={15} />
                  <Skeleton variant="text" width="58%" height={11} />
                </div>
              </div>
            ))}
            <span className="dl-visually-hidden">正在加载登录方式配置…</span>
          </div>
        ) : isError ? (
          <div className="auth-providers__state" role="alert">
            <p>
              <strong>无法读取登录方式配置。</strong>
              {error instanceof Error ? ` ${error.message}` : ""}
            </p>
            <Button variant="outline" size="sm" onClick={() => void refetch()}>
              重试
            </Button>
          </div>
        ) : !data || data.providers.length === 0 ? (
          <p className="auth-providers__empty">服务端暂未返回可用的登录方式。</p>
        ) : (
          <ul className="auth-providers__list">
            {data.providers.map((provider) => {
              const panelId = `${baseId}-${provider.id}`;
              const definition = definitions.get(provider.id);
              const draft = drafts[provider.id];
              const isOpen = openId === provider.id;
              const dirty = isOpen && draft ? isDirty(provider, draft) : false;
              const formError = formErrors[provider.id];
              const fields = definition?.fields ?? [];
              const isSavingThis = saveMutation.isPending && savingId === provider.id;

              return (
                <li className="auth-provider" key={provider.id} data-open={isOpen}>
                  <button
                    type="button"
                    className="auth-provider__summary"
                    id={`${panelId}-trigger`}
                    aria-expanded={isOpen}
                    aria-controls={`${panelId}-panel`}
                    onClick={() => toggleProvider(provider)}
                  >
                    <span className="auth-provider__mark" aria-hidden="true">
                      {PROVIDER_MARKS[provider.id]}
                    </span>
                    <span className="auth-provider__heading">
                      <span className="auth-provider__label">{provider.label}</span>
                      <span className="auth-provider__id">{provider.id}</span>
                    </span>
                    <span className="auth-provider__badges">
                      <Badge
                        size="sm"
                        variant="soft"
                        tone={provider.enabled ? "success" : "neutral"}
                        dot
                      >
                        {provider.enabled ? "已启用" : "未启用"}
                      </Badge>
                      <Badge
                        size="sm"
                        variant="soft"
                        tone={provider.configured ? "accent" : "warning"}
                      >
                        {provider.configured ? "已配置" : "待配置"}
                      </Badge>
                    </span>
                    <DeyloomIcons.ChevronDownIcon
                      className="auth-provider__chevron"
                      aria-hidden="true"
                    />
                  </button>

                  <section
                    className="auth-provider__panel"
                    id={`${panelId}-panel`}
                    aria-labelledby={`${panelId}-trigger`}
                    hidden={!isOpen}
                  >
                    {isOpen && draft ? (
                      <form
                        className="auth-provider__form"
                        aria-label={`${provider.label} 登录方式配置`}
                        onSubmit={(event) => submit(event, provider)}
                        noValidate
                      >
                        {definition?.hint ? (
                          <p className="auth-provider__hint">{definition.hint}</p>
                        ) : null}

                        <div className="auth-provider__callback">
                          <span className="auth-provider__callback-label">
                            回调地址 · Callback URL
                          </span>
                          <div className="auth-provider__callback-row">
                            <code className="auth-provider__callback-url">
                              {callbackUrlFor(provider.id)}
                            </code>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="auth-provider__copy"
                              onClick={() => {
                                void copyCallback(provider);
                              }}
                              aria-label={`复制 ${provider.label} 回调地址`}
                            >
                              {copiedId === provider.id ? "已复制" : "复制"}
                            </Button>
                          </div>
                          <p className="auth-provider__callback-note">{originNote}</p>
                          <span className="dl-visually-hidden" role="status" aria-live="polite">
                            {copiedId === provider.id
                              ? `${provider.label} 回调地址已复制`
                              : ""}
                          </span>
                        </div>

                        <div className="auth-provider__toggle">
                          <div className="auth-provider__toggle-copy">
                            <span
                              className="auth-provider__toggle-label"
                              id={`${panelId}-enabled-label`}
                            >
                              登录页展示
                            </span>
                            <p
                              className="auth-provider__toggle-hint"
                              id={`${panelId}-enabled-hint`}
                            >
                              选择「启用」且配置完整时，该方式才会出现在登录页；「停用」不会删除已保存的配置。
                            </p>
                          </div>
                          <SegmentedControl
                            size="sm"
                            items={[
                              { value: "enabled", label: "启用" },
                              { value: "disabled", label: "停用" },
                            ]}
                            value={draft.enabled ? "enabled" : "disabled"}
                            onValueChange={(value) =>
                              updateDraft(provider, { enabled: value === "enabled" })
                            }
                            aria-labelledby={`${panelId}-enabled-label`}
                            aria-describedby={`${panelId}-enabled-hint`}
                            disabled={saveMutation.isPending}
                          />
                        </div>

                        {fields.length === 0 ? (
                          <p className="auth-provider__hint">
                            服务端未返回该登录方式的字段定义，暂时无法在此编辑。
                          </p>
                        ) : (
                          <div className="auth-provider__fields">
                            {fields.map((field) => renderField(provider, definition, draft, field))}
                          </div>
                        )}

                        {provider.id === "apple" ? (
                          <p className="auth-provider__apple-note">
                            Apple 不单独使用 Client Secret：Services ID 会同时作为
                            clientId 提交，私钥（.p8）只保存在服务端。
                          </p>
                        ) : null}

                        {formError ? (
                          <p className="auth-provider__error" role="alert">
                            {formError}
                          </p>
                        ) : null}

                        <div className="auth-provider__actions">
                          <span className="auth-provider__dirty" aria-live="polite">
                            {dirty ? "有未保存的修改" : "已与服务器同步"}
                          </span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="auth-provider__action"
                            onClick={() => resetDraft(provider)}
                            disabled={!dirty || saveMutation.isPending}
                          >
                            重置
                          </Button>
                          <Button
                            type="submit"
                            variant="solid"
                            size="sm"
                            className="auth-provider__action"
                            loading={isSavingThis}
                            disabled={saveMutation.isPending && !isSavingThis}
                          >
                            保存
                          </Button>
                        </div>
                      </form>
                    ) : null}
                  </section>
                </li>
              );
            })}
          </ul>
        )}

        <p className="auth-providers__security" role="note">
          <DeyloomIcons.InfoIcon aria-hidden="true" />
          <span>
            <strong>安全说明：</strong>Client Secret 与 Apple 私钥（.p8）使用 AES-256-GCM
            加密后存储，加密密钥来自环境变量 <code>AUTH_SECRET</code> 或自动生成的{" "}
            <code>data/auth-secret</code>。请务必备份该密钥——丢失后已保存的密钥将无法解密，需要重新填写。
          </span>
        </p>
      </div>
    </Card>
  );
}

export default AuthProvidersCard;
