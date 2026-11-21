import { Button, DeyloomIcons, toast } from "@deyloom/react";
import { DEFAULT_SITE_SETTINGS, type OAuthProvider } from "@malsa/shared";
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CinematicLink } from "../cinematic/CinematicLink";
import { AuroraBackground } from "../components/ui/AuroraBackground";
import { BrandMark } from "../components/ui/BrandMark";
import { PageLoader } from "../components/ui/PageLoader";
import { ThemeToggle } from "../components/ui/ThemeToggle";
import { useAuthStatus, useDevLogin, useSite } from "../lib/hooks";
import { usePageMeta } from "../lib/meta";
import "../styles/auth.css";

/** OAuth error codes the server may put in `?error=`; everything else falls back. */
const OAUTH_ERROR_COPY: Record<string, string> = {
  oauth_failed: "登录时出了点问题，请稍后再试一次。",
  oauth_cancelled: "你取消了这次登录，随时可以重新选择。",
  provider_not_configured: "这个登录方式还没有配置好，请联系站点管理员。",
  oauth_state_invalid: "登录状态已失效，请重新点击登录方式。",
  setup_session_expired: "初始化校验已过期，请回到初始化页面重新开始。",
  already_initialized: "站点已经完成初始化，直接登录即可。",
  provider_unreachable: "暂时无法连接到登录服务，请稍后再试。",
  oauth_code_missing: "登录回调缺少必要参数，请重新尝试。",
  account_failed: "创建账户失败，请稍后再试。",
};

function errorCopy(code: string | null): string | null {
  if (!code) return null;
  return OAUTH_ERROR_COPY[code] ?? "登录失败，请稍后再试。";
}

/** Client-side mirror of the server's safeReturnTo: only same-origin relative paths. */
function safeReturnTo(value: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return null;
  }
  return trimmed.slice(0, 500);
}

function ProviderGlyph({ id }: { id: OAuthProvider }) {
  switch (id) {
    case "google":
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 11v2.5h4.9c-.2 1.2-1.5 3.6-4.9 3.6-3 0-5.4-2.5-5.4-5.5S9 6 12 6c1.7 0 2.9.7 3.6 1.4l2.4-2.3C16.4 3.6 14.4 2.8 12 2.8 7 2.8 3 6.8 3 11.8s4 9 9 9c5.2 0 8.7-3.7 8.7-8.9 0-.6-.1-1-.2-1.9H12Z" />
        </svg>
      );
    case "github":
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 2C6.48 2 2 6.58 2 12.23c0 4.52 2.87 8.35 6.84 9.7.5.1.68-.22.68-.49v-1.7c-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.5-1.11-1.5-.9-.64.07-.63.07-.63 1 .07 1.53 1.05 1.53 1.05.89 1.56 2.34 1.11 2.91.85.09-.66.35-1.11.63-1.37-2.22-.26-4.55-1.14-4.55-5.07 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.71 0 0 .84-.28 2.75 1.05a9.3 9.3 0 0 1 5 0c1.91-1.33 2.75-1.05 2.75-1.05.55 1.41.2 2.45.1 2.71.64.72 1.03 1.63 1.03 2.75 0 3.94-2.34 4.8-4.57 5.06.36.32.68.94.68 1.9v2.82c0 .27.18.6.69.49A10.06 10.06 0 0 0 22 12.23C22 6.58 17.52 2 12 2Z" />
        </svg>
      );
    case "microsoft":
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M3 3h8.2v8.2H3V3Zm9.8 0H21v8.2h-8.2V3ZM3 12.8h8.2V21H3v-8.2Zm9.8 0H21V21h-8.2v-8.2Z" />
        </svg>
      );
    case "apple":
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M16.4 12.7c0-2.3 1.9-3.4 2-3.5-1.1-1.6-2.8-1.8-3.4-1.9-1.4-.1-2.8.9-3.5.9-.7 0-1.8-.9-3-.8-1.6 0-3 .9-3.8 2.3-1.6 2.8-.4 7 1.2 9.3.8 1.1 1.7 2.3 2.9 2.3 1.2-.1 1.6-.8 3.1-.8 1.4 0 1.8.8 3.1.8 1.3 0 2.1-1.1 2.9-2.3.9-1.3 1.3-2.6 1.3-2.7-.1 0-2.4-.9-2.4-3.6ZM14.1 5.7c.6-.8 1.1-1.9 1-3-1 0-2.1.6-2.8 1.5-.6.7-1.2 1.9-1 3 1.1.1 2.2-.6 2.8-1.5Z" />
        </svg>
      );
    case "x":
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M18.9 3H22l-6.8 7.8L23 21h-6.2l-4.9-6.4L6.3 21H3l7.3-8.3L2.4 3h6.4l4.4 5.9L18.9 3Zm-1.1 16h1.7L7.1 4.7H5.3L17.8 19Z" />
        </svg>
      );
    default:
      return <DeyloomIcons.ArrowRightIcon />;
  }
}

export default function LoginPage() {
  const { data: site } = useSite();
  const settings = site?.settings ?? DEFAULT_SITE_SETTINGS;
  const { data: status, isLoading: statusLoading, error: statusError, refetch } = useAuthStatus();
  const devLogin = useDevLogin();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [devRole, setDevRole] = useState<"admin" | "member" | null>(null);
  const [devError, setDevError] = useState<string | null>(null);

  const returnTo = safeReturnTo(searchParams.get("returnTo"));
  const errorMessage = errorCopy(searchParams.get("error"));
  const providers = (status?.providers ?? []).filter(
    (provider) => provider.enabled && provider.configured,
  );

  usePageMeta({
    title: `登录 · ${settings.siteTitle}`,
    description: "用你绑定的第三方账号进入小窝。",
  });

  const oauthHref = (provider: OAuthProvider): string => {
    const params = new URLSearchParams();
    if (returnTo) params.set("returnTo", returnTo);
    params.set("flow", "login");
    return `/api/auth/oauth/${provider}/start?${params.toString()}`;
  };

  const runDevLogin = (role: "admin" | "member") => {
    setDevError(null);
    setDevRole(role);
    devLogin.mutate(role, {
      onSuccess: () => {
        toast({
          title: role === "admin" ? "已进入本地管理员会话" : "已进入本地成员会话",
          description: "这是仅本机可用的测试登录。",
          variant: "success",
        });
        navigate(returnTo ?? "/admin", { replace: true });
      },
      onError: (error) => {
        setDevError(error instanceof Error ? error.message : "测试登录失败，请稍后再试。");
      },
    });
  };

  if (statusLoading && !status) {
    return (
      <div className="auth-page">
        <AuroraBackground />
        <div className="auth-main">
          <PageLoader label="正在准备登录入口…" />
        </div>
      </div>
    );
  }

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

      <main className="auth-main" id="main">
        <section className="auth-card" aria-labelledby="login-title">
          <span className="auth-card__halo" aria-hidden />
          <div className="auth-card__head">
            <div className="auth-card__mark">
              <span className="auth-card__mark-glyph">
                <BrandMark size={30} glow />
              </span>
              <span className="auth-card__brandline">
                <span className="auth-card__brand">{settings.siteTitle}</span>
                <span className="auth-card__brand-sub">
                  {settings.brandSubtitle || DEFAULT_SITE_SETTINGS.brandSubtitle}
                </span>
              </span>
            </div>
            <span className="kicker">ACCESS GATE</span>
            <h1 className="auth-card__title" id="login-title">
              回到这间小窝
            </h1>
            <p className="auth-card__desc">
              现在只支持第三方账号登录。选择一个已经绑定好的方式，我们会把你送回刚才停留的地方。
            </p>
          </div>

          {errorMessage ? (
            <p className="auth-error" role="alert">
              <DeyloomIcons.WarningIcon />
              <span>{errorMessage}</span>
            </p>
          ) : null}

          {statusError ? (
            <p className="auth-error" role="alert">
              <DeyloomIcons.WarningIcon />
              <span>
                无法读取登录状态，请确认后端服务已经启动。
                <button type="button" className="auth-inline-link" onClick={() => void refetch()}>
                  重新尝试
                </button>
              </span>
            </p>
          ) : null}

          {status?.needsSetup ? (
            <div className="auth-cta-block">
              <span className="auth-cta-block__text">
                站点还没有完成初始化。先用一个管理员登录方式完成初始化，然后再回到这里。
              </span>
              <div className="auth-cta-block__row">
                <CinematicLink to="/setup" className="cta cta--primary cta--small">
                  需要初始化 <DeyloomIcons.ArrowRightIcon />
                </CinematicLink>
              </div>
            </div>
          ) : null}

          {providers.length > 0 ? (
            <>
              <div className="auth-divider">用第三方账号登录</div>
              <div className="auth-providers">
                {providers.map((provider) => (
                  <a
                    key={provider.id}
                    className="auth-provider"
                    href={oauthHref(provider.id)}
                    aria-label={`使用 ${provider.label} 登录`}
                  >
                    <span className="auth-provider__icon">
                      <ProviderGlyph id={provider.id} />
                    </span>
                    <span className="auth-provider__label">使用 {provider.label} 登录</span>
                    <span className="auth-provider__arrow">
                      <DeyloomIcons.ArrowRightIcon />
                    </span>
                  </a>
                ))}
              </div>
              {returnTo ? (
                <p className="auth-note">登录成功后会回到你刚才停留的页面。</p>
              ) : null}
            </>
          ) : !status?.needsSetup ? (
            <p className="auth-note auth-note--warning">
              站点还没有可用的登录方式，请联系管理员在后台配置 OAuth 登录。
            </p>
          ) : null}

          {status?.devLoginEnabled ? (
            <div className="auth-devlogin">
              <div className="auth-devlogin__head">
                <span className="auth-devlogin__title">本地测试登录</span>
                <span className="auth-devlogin__hint">仅本机 / ALLOW_DEV_LOGIN</span>
              </div>
              <div className="auth-devlogin__row">
                <Button
                  variant="soft"
                  size="sm"
                  loading={devLogin.isPending && devRole === "admin"}
                  onClick={() => runDevLogin("admin")}
                >
                  管理员身份
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  loading={devLogin.isPending && devRole === "member"}
                  onClick={() => runDevLogin("member")}
                >
                  普通成员身份
                </Button>
              </div>
              {devError ? (
                <p className="auth-error" role="alert">
                  <DeyloomIcons.WarningIcon />
                  <span>{devError}</span>
                </p>
              ) : null}
            </div>
          ) : null}

          <p className="auth-foot">
            写点什么吧，小窝在等你。 · <CinematicLink to="/">回到首页</CinematicLink>
          </p>
        </section>
      </main>
    </div>
  );
}
