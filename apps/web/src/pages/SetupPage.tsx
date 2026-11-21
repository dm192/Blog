import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
  Badge,
  Button,
  Checkbox,
  DeyloomIcons,
  Field,
  Input,
  Textarea,
  toast,
} from "@deyloom/react";
import {
  type OAuthProvider,
  type OAuthProviderInfo,
  type ProviderConfigInput,
  type SetupProviderDefinition,
  type SetupStatus,
  DEFAULT_SITE_SETTINGS,
} from "@malsa/shared";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { CinematicLink } from "../cinematic/CinematicLink";
import { AuroraBackground } from "../components/ui/AuroraBackground";
import { PageLoader } from "../components/ui/PageLoader";
import { ThemeToggle } from "../components/ui/ThemeToggle";
import { ApiError } from "../lib/api";
import {
  useMe,
  useSaveSetupProvider,
  useSetupStatus,
  useSite,
  useStartSetupSession,
} from "../lib/hooks";
import { usePageMeta } from "../lib/meta";
import "../styles/auth.css";

const SETUP_ERROR_COPY: Record<string, string> = {
  oauth_failed: "第三方登录没有完成，请再试一次。",
  oauth_cancelled: "你取消了这次登录。",
  provider_not_configured: "这个登录方式还没有配置完整，请检查后再试。",
  oauth_state_invalid: "登录状态已失效，请重新点击登录方式。",
  setup_session_expired: "初始化校验已过期，请重新输入初始化口令。",
  already_initialized: "站点已经完成初始化。",
  provider_unreachable: "暂时无法连接到登录服务，请稍后再试。",
  oauth_code_missing: "登录回调缺少必要参数，请重新尝试。",
};

function queryErrorCopy(code: string | null): string | null {
  if (!code) return null;
  return SETUP_ERROR_COPY[code] ?? "操作没有完成，请稍后再试。";
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 403) return error.message || "初始化校验已过期，请重新验证。";
    return error.message;
  }
  if (error instanceof Error) return error.message;
  return "操作失败，请稍后再试。";
}

/** Build the PUT /api/setup/providers payload, including the Apple/Microsoft specials. */
function buildProviderInput(
  provider: OAuthProvider,
  values: Record<string, string>,
  enabled: boolean,
): ProviderConfigInput {
  const value = (key: string): string => (values[key] ?? "").trim();
  const input: ProviderConfigInput = {
    provider,
    enabled,
    clientId: value("clientId"),
    clientSecret: value("clientSecret"),
    tenant: value("tenant"),
    teamId: value("teamId"),
    keyId: value("keyId"),
    privateKey: value("privateKey"),
    servicesId: value("servicesId"),
  };
  if (provider === "apple") {
    // Apple's public client id is the Services ID; the secret comes from the .p8 key.
    input.servicesId = value("servicesId");
    input.clientId = input.servicesId;
    input.clientSecret = "";
  }
  if (provider === "microsoft" && input.tenant === "") input.tenant = "common";
  return input;
}

function missingLabels(
  def: SetupProviderDefinition,
  values: Record<string, string>,
  configured: boolean,
): string[] {
  if (configured) return [];
  return def.fields
    .filter((field) => field.required && (values[field.key] ?? "").trim() === "")
    .map((field) => field.label);
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

function SetupFrame({ children }: { children: ReactNode }) {
  return (
    <div className="auth-page">
      <AuroraBackground />
      <div className="auth-topbar">
        <CinematicLink to="/" className="auth-back">
          ← 回到小窝
        </CinematicLink>
        <div className="auth-topbar__links">
          <ThemeToggle />
        </div>
      </div>
      <main className="auth-main auth-main--start" id="main">
        {children}
      </main>
    </div>
  );
}

function SetupGate({ onGranted }: { onGranted: () => void }) {
  const startSession = useStartSetupSession();
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (startSession.isPending) return;
    setError(null);
    const trimmed = token.trim();
    if (!trimmed) {
      setError("请输入初始化口令。");
      return;
    }
    startSession.mutate(trimmed, {
      onSuccess: () => onGranted(),
      onError: (mutationError) => setError(errorMessage(mutationError)),
    });
  };

  return (
    <div className="setup-shell">
      <header className="setup-hero">
        <span className="kicker">REMOTE SETUP GATE</span>
        <h1 className="setup-hero__title">先通过初始化校验</h1>
        <p className="setup-hero__desc">
          检测到你不在服务器本机，需要先输入一次性初始化口令。校验通过后的会话只有 20 分钟，初始化完成后也会立即失效。
        </p>
      </header>

      <section className="setup-card" aria-labelledby="setup-gate-title">
        <div className="setup-card__head">
          <div>
            <h2 className="setup-card__title" id="setup-gate-title">
              输入初始化口令
            </h2>
            <p className="setup-card__hint">口令只在服务器首次启动时生成，之后不再展示。</p>
          </div>
        </div>

        <form className="setup-token-form" onSubmit={submit} noValidate>
          <Field
            label="初始化口令"
            hint="大小写敏感，直接复制粘贴即可。"
            error={error ?? undefined}
            required
          >
            <Input
              type="password"
              value={token}
              onChange={(event) => {
                setToken(event.target.value);
                setError(null);
              }}
              placeholder="粘贴初始化口令"
              autoComplete="off"
              spellCheck={false}
              autoFocus
            />
          </Field>
          <Button
            type="submit"
            variant="solid"
            loading={startSession.isPending}
            className="setup-token-form__submit"
          >
            验证并继续 <DeyloomIcons.ArrowRightIcon />
          </Button>
        </form>

        <ul className="setup-token-help">
          <li>
            口令会打印在服务器启动日志里，形如 <code>[auth] first-run setup required … remote setup token: …</code>。
          </li>
          <li>
            同时会写入数据库同级的 <code>data/setup-token</code> 文件；初始化成功后文件会被删除。
          </li>
          <li>从服务器本机访问会自动放行，不需要口令。</li>
          <li>不要把口令发给任何人，初始化只需要使用一次。</li>
        </ul>
      </section>
    </div>
  );
}

function ProviderConfigCard({
  def,
  info,
}: {
  def: SetupProviderDefinition;
  info: OAuthProviderInfo | undefined;
}) {
  const save = useSaveSetupProvider();
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(def.fields.map((field) => [field.key, ""])),
  );
  const [enabled, setEnabled] = useState<boolean>(() =>
    info?.configured ? info.enabled : true,
  );
  const [feedback, setFeedback] = useState<{ tone: "ok" | "error"; text: string } | null>(
    null,
  );
  const [copied, setCopied] = useState(false);
  const [origin] = useState(() => (typeof window === "undefined" ? "" : window.location.origin));
  const callbackUrl = `${origin}/api/auth/oauth/${def.id}/callback`;

  const setValue = (key: string, value: string) => {
    setValues((previous) => ({ ...previous, [key]: value }));
    setFeedback(null);
  };

  const copyCallback = async () => {
    const ok = await copyText(callbackUrl);
    if (!ok) {
      setFeedback({
        tone: "error",
        text: "复制失败，请手动选择并复制回调地址。",
      });
      return;
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (save.isPending) return;
    setFeedback(null);
    const missing = missingLabels(def, values, Boolean(info?.configured));
    if (missing.length > 0) {
      setFeedback({ tone: "error", text: `还需要填写：${missing.join("、")}` });
      return;
    }
    save.mutate(buildProviderInput(def.id, values, enabled), {
      onSuccess: () => {
        // Never keep secrets in the form after a successful save.
        setValues((previous) => {
          const next = { ...previous };
          for (const field of def.fields) {
            if (field.secret) next[field.key] = "";
          }
          return next;
        });
        setFeedback({ tone: "ok", text: "配置已保存。" });
        toast({ title: `${def.label} 配置已保存`, variant: "success" });
      },
      onError: (mutationError) => {
        setFeedback({ tone: "error", text: errorMessage(mutationError) });
      },
    });
  };

  const fieldHint = (field: SetupProviderDefinition["fields"][number]): string | undefined => {
    if (field.hint) return field.hint;
    if (field.secret && field.textarea && info?.configured) {
      return "已保存私钥，留空表示保持当前配置。";
    }
    if (field.secret && info?.configured) return "已保存密钥，留空表示保持不变。";
    return undefined;
  };

  return (
    <form className="setup-provider__body" onSubmit={submit} noValidate>
      <p className="setup-provider__hint">{def.hint}</p>

      <div className="setup-form-grid">
        {def.fields.map((field) => {
          const value = values[field.key] ?? "";
          const wide = field.textarea;
          return (
            <div className={wide ? "setup-field--wide" : undefined} key={field.key}>
              <Field
                label={field.label}
                hint={fieldHint(field)}
                required={field.required}
              >
                {field.textarea ? (
                  <Textarea
                    value={value}
                    onChange={(event) => setValue(field.key, event.target.value)}
                    placeholder={field.placeholder || undefined}
                    rows={5}
                    spellCheck={false}
                  />
                ) : (
                  <Input
                    type={field.secret ? "password" : "text"}
                    value={value}
                    onChange={(event) => setValue(field.key, event.target.value)}
                    placeholder={field.placeholder || undefined}
                    autoComplete="off"
                    spellCheck={false}
                  />
                )}
              </Field>
            </div>
          );
        })}
      </div>

      <div className="setup-callback">
        <span className="setup-callback__label">回调地址</span>
        <code className="setup-callback__url">{callbackUrl}</code>
        <Button type="button" variant="ghost" size="sm" onClick={() => void copyCallback()}>
          {copied ? "已复制" : "复制"}
        </Button>
      </div>

      <div className="setup-provider__actions">
        <Checkbox
          size="sm"
          checked={enabled}
          onCheckedChange={(next) => setEnabled(next === true)}
          label="启用这个登录方式"
        />
        <div className="setup-provider__save">
          {feedback ? (
            <span
              className={`setup-feedback setup-feedback--${feedback.tone === "ok" ? "ok" : "error"}`}
              role={feedback.tone === "error" ? "alert" : "status"}
            >
              {feedback.text}
            </span>
          ) : null}
          <Button type="submit" variant="solid" size="sm" loading={save.isPending}>
            保存配置
          </Button>
        </div>
      </div>
    </form>
  );
}

function ProvidersPanel({ status }: { status: SetupStatus }) {
  const initialOpen = useMemo(() => {
    const firstUnconfigured = status.definitions.find((def) => {
      const info = status.providers.find((provider) => provider.id === def.id);
      return !info?.configured;
    });
    return firstUnconfigured ? [firstUnconfigured.id] : [];
  }, [status]);

  const configuredCount = status.providers.filter((provider) => provider.configured).length;

  return (
    <section className="setup-panel" aria-labelledby="setup-providers-title">
      <header className="setup-panel__head">
        <div>
          <h2 className="setup-panel__title" id="setup-providers-title">
            配置登录方式
          </h2>
          <p className="setup-panel__hint">
            至少配置并启用一种即可。密钥会加密后保存在本地数据库，不会回显。
          </p>
        </div>
        <span className="setup-panel__count">
          {configuredCount} / {status.definitions.length} 已配置
        </span>
      </header>

      <Accordion type="multiple" defaultValue={initialOpen} className="setup-providers">
        {status.definitions.map((def) => {
          const info = status.providers.find((provider) => provider.id === def.id);
          return (
            <AccordionItem key={def.id} value={def.id} className="setup-provider">
              <AccordionTrigger className="setup-provider__trigger">
                <span className="setup-provider__trigger-inner">
                  <span className="setup-provider__icon" aria-hidden>
                    {def.label.slice(0, 2)}
                  </span>
                  <span className="setup-provider__identity">
                    <span className="setup-provider__name">{def.label}</span>
                    <span className="setup-provider__id">{def.id.toUpperCase()}</span>
                  </span>
                  <span className="setup-provider__badges">
                    <Badge
                      size="sm"
                      variant="soft"
                      tone={info?.configured ? "success" : "neutral"}
                      dot
                    >
                      {info?.configured ? "已配置" : "未配置"}
                    </Badge>
                    <Badge
                      size="sm"
                      variant="outline"
                      tone={info?.enabled ? "accent" : "neutral"}
                    >
                      {info?.enabled ? "已启用" : "未启用"}
                    </Badge>
                  </span>
                </span>
              </AccordionTrigger>
              <AccordionContent>
                <ProviderConfigCard def={def} info={info} />
              </AccordionContent>
            </AccordionItem>
          );
        })}
      </Accordion>
    </section>
  );
}

export default function SetupPage() {
  const setupQuery = useSetupStatus();
  const me = useMe();
  const { data: site } = useSite();
  const settings = site?.settings ?? DEFAULT_SITE_SETTINGS;
  const [searchParams] = useSearchParams();
  const status = setupQuery.data;
  const setupError = queryErrorCopy(searchParams.get("error"));

  const startSession = useStartSetupSession();
  const sessionStarted = useRef(false);
  const [sessionReady, setSessionReady] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);

  const establishSession = useCallback(() => {
    setSessionError(null);
    startSession.mutate(undefined, {
      onSuccess: () => setSessionReady(true),
      onError: (error) => setSessionError(errorMessage(error)),
    });
  }, [startSession]);

  usePageMeta({
    title: `初始化站点 · ${settings.siteTitle}`,
    description: "第一次运行站点时的 OAuth 登录方式初始化向导。",
  });

  // Local visitors are auto-approved by the server, but the OAuth setup flow still
  // needs the short-lived setup cookie: mint it silently once the page is open.
  useEffect(() => {
    if (!status || !status.access) return;
    if (!status.local) {
      setSessionReady(true);
      return;
    }
    if (sessionStarted.current) return;
    sessionStarted.current = true;
    establishSession();
  }, [status, establishSession]);

  if (setupQuery.isLoading && !status) {
    return (
      <SetupFrame>
        <div className="setup-shell">
          <PageLoader label="正在读取初始化状态…" />
        </div>
      </SetupFrame>
    );
  }

  if (setupQuery.isError && !status) {
    return (
      <SetupFrame>
        <div className="setup-shell">
          <section className="setup-card" role="alert">
            <div className="setup-card__head">
              <div>
                <h1 className="setup-card__title">无法读取初始化状态</h1>
                <p className="setup-card__hint">
                  请确认后端服务已经启动，然后重新尝试。
                </p>
              </div>
            </div>
            <Button variant="outline" onClick={() => void setupQuery.refetch()}>
              重新尝试
            </Button>
          </section>
        </div>
      </SetupFrame>
    );
  }

  if (!status) return null;

  if (status.initialized || !status.needsSetup) {
    if (me.isLoading) {
      return (
        <SetupFrame>
          <div className="setup-shell">
            <PageLoader label="初始化已经完成，正在进入小窝…" />
          </div>
        </SetupFrame>
      );
    }
    return <Navigate to={me.data?.role === "admin" ? "/admin" : "/"} replace />;
  }

  if (!status.access) {
    return (
      <SetupFrame>
        <SetupGate onGranted={() => void setupQuery.refetch()} />
      </SetupFrame>
    );
  }

  const readyProviders = status.providers.filter(
    (provider) => provider.configured && provider.enabled,
  );

  return (
    <SetupFrame>
      <div className="setup-shell">
        <header className="setup-hero">
          <span className="kicker">FIRST RUN SETUP</span>
          <h1 className="setup-hero__title">第一次点亮这间小窝</h1>
          <p className="setup-hero__desc">
            站点还没有初始化。先配置一种第三方登录方式，再用它登录：我们会创建管理员账户、写入站点身份，然后把你送进后台。
          </p>
          <ol className="setup-steps" aria-label="初始化步骤">
            <li className="setup-step is-done">
              <span className="setup-step__index">01</span> 校验访问权限
            </li>
            <li className={`setup-step${readyProviders.length > 0 ? " is-done" : " is-current"}`}>
              <span className="setup-step__index">02</span> 配置登录方式
            </li>
            <li className={`setup-step${readyProviders.length > 0 ? " is-current" : ""}`}>
              <span className="setup-step__index">03</span> 用登录方式完成初始化
            </li>
          </ol>
        </header>

        {setupError ? (
          <p className="auth-error" role="alert">
            <DeyloomIcons.WarningIcon />
            <span>{setupError}</span>
          </p>
        ) : null}

        <ProvidersPanel status={status} />

        {readyProviders.length > 0 ? (
          <section className="setup-ready" aria-labelledby="setup-ready-title">
            <div>
              <h2 className="setup-ready__title" id="setup-ready-title">
                开始初始化
              </h2>
              <p className="setup-ready__desc">
                选择一种已经配置好的方式登录。登录成功后会自动创建管理员账户、标记站点已初始化，并删除初始化口令。
              </p>
            </div>
            {sessionError ? (
              <p className="auth-error" role="alert">
                <DeyloomIcons.WarningIcon />
                <span>
                  {sessionError}
                  <button type="button" className="auth-inline-link" onClick={establishSession}>
                    重新建立会话
                  </button>
                </span>
              </p>
            ) : sessionReady ? (
              <div className="setup-ready__list">
                {readyProviders.map((provider) => (
                  <a
                    key={provider.id}
                    className="setup-ready__link"
                    href={`/api/auth/oauth/${provider.id}/start?flow=setup&returnTo=%2Fadmin`}
                  >
                    用 {provider.label} 登录并完成初始化 <DeyloomIcons.ArrowRightIcon />
                  </a>
                ))}
              </div>
            ) : (
              <p className="setup-ready__foot" role="status">
                正在准备初始化会话…
              </p>
            )}
            <p className="setup-ready__foot">
              提示：如果服务商要求 HTTPS 回调，请先在服务商后台登记上面的回调地址；Apple 使用 form_post 回调。
            </p>
          </section>
        ) : null}

        <p className="auth-foot">
          初始化只会发生一次。完成后可以在 <CinematicLink to="/login">登录页</CinematicLink> 使用已配置的方式登录。
        </p>
      </div>
    </SetupFrame>
  );
}
