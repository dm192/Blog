import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
  Avatar,
  AvatarFallback,
  AvatarImage,
  Badge,
  Button,
  DeyloomIcons,
  Field,
  Input,
  Textarea,
  toast,
} from "@deyloom/react";
import {
  DEFAULT_SITE_SETTINGS,
  type AccountProfile,
  type AccountUpdateInput,
  type LinkedProvider,
  type OAuthProvider,
  type OAuthProviderInfo,
} from "@malsa/shared";
import {
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { CinematicLink } from "../cinematic/CinematicLink";
import { ErrorState } from "../components/ui/EmptyState";
import { PageLoader } from "../components/ui/PageLoader";
import { ApiError } from "../lib/api";
import { formatDate } from "../lib/format";
import {
  useAccount,
  useAuthStatus,
  useLogout,
  useMe,
  useSite,
  useUnlinkProvider,
  useUpdateAccount,
  useUploadAvatar,
} from "../lib/hooks";
import { usePageMeta } from "../lib/meta";
import "../styles/auth.css";

const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
const AVATAR_ACCEPT = "image/png,image/jpeg,image/gif,image/webp,image/avif";
const AVATAR_URL_PATTERN = /^(https?:\/\/|\/uploads\/)/i;

/** OAuth `flow=link` failures bounce back to /account?error=… */
const LINK_ERROR_COPY: Record<string, string> = {
  provider_not_configured: "这个登录方式还没有配置好，暂时无法绑定。",
  provider_unreachable: "暂时无法连接到登录服务，请稍后再试。",
  oauth_cancelled: "你取消了这次绑定，随时可以再试一次。",
  oauth_state_invalid: "绑定状态已失效，请重新点击绑定。",
  oauth_code_missing: "绑定回调缺少必要参数，请重新尝试。",
  oauth_failed: "绑定时出了点问题，请稍后再试。",
  account_failed: "账户操作失败，请稍后再试。",
};

function linkErrorCopy(code: string | null): string | null {
  if (!code) return null;
  return LINK_ERROR_COPY[code] ?? "绑定没有完成，请稍后再试。";
}

function loginHref(provider: OAuthProvider): string {
  return `/api/auth/oauth/${provider}/start?flow=link&returnTo=%2Faccount`;
}

function providerLabel(providers: OAuthProviderInfo[], provider: OAuthProvider): string {
  return providers.find((info) => info.id === provider)?.label ?? provider;
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "操作失败，请稍后再试。";
}

function LinkedProviderRow({
  provider,
  label,
  canUnlink,
}: {
  provider: LinkedProvider;
  label: string;
  canUnlink: boolean;
}) {
  const unlink = useUnlinkProvider();
  const [open, setOpen] = useState(false);

  const confirm = () => {
    unlink.mutate(provider.provider, {
      onSuccess: () => {
        setOpen(false);
        toast({ title: `已解除 ${label} 绑定`, variant: "success" });
      },
      onError: (error) => {
        setOpen(false);
        toast({
          title: "解除绑定失败",
          description: errorMessage(error),
          variant: "danger",
        });
      },
    });
  };

  const meta = provider.email ?? provider.username ?? "已连接";

  return (
    <div className="account-provider">
      <span className="account-provider__icon" aria-hidden>
        {label.slice(0, 2)}
      </span>
      <div className="account-provider__body">
        <span className="account-provider__name">
          {label}
          <Badge size="sm" variant="soft" tone="success" dot>
            已绑定
          </Badge>
        </span>
        <span className="account-provider__meta">
          {meta} · 绑定于 {formatDate(provider.connectedAt, "short")}
        </span>
      </div>
      <div className="account-provider__action">
        {canUnlink ? (
          <AlertDialog open={open} onOpenChange={setOpen}>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" tone="danger" size="sm" disabled={unlink.isPending}>
                解除绑定
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogTitle>解除 {label} 绑定？</AlertDialogTitle>
              <AlertDialogDescription>
                解除后不能再使用 {label} 登录这个账户，但文章、评论与个人资料都不会受影响。
              </AlertDialogDescription>
              <AlertDialogCancel disabled={unlink.isPending}>取消</AlertDialogCancel>
              <AlertDialogAction onClick={confirm} disabled={unlink.isPending}>
                确认解除
              </AlertDialogAction>
            </AlertDialogContent>
          </AlertDialog>
        ) : (
          <Button
            variant="ghost"
            tone="danger"
            size="sm"
            disabled
            aria-label={`至少保留一种登录方式，暂不能解除 ${label} 绑定`}
          >
            解除绑定
          </Button>
        )}
      </div>
    </div>
  );
}

function AccountContent({
  account,
  linkedProviders,
  providers,
  isAdmin,
  siteTitle,
  linkError,
}: {
  account: AccountProfile;
  linkedProviders: LinkedProvider[];
  providers: OAuthProviderInfo[];
  isAdmin: boolean;
  siteTitle: string;
  linkError: string | null;
}) {
  const update = useUpdateAccount();
  const upload = useUploadAvatar();
  const logout = useLogout();
  const navigate = useNavigate();

  const [form, setForm] = useState<AccountUpdateInput>({
    displayName: account.displayName,
    bio: account.bio,
    avatarUrl: account.avatarUrl,
  });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const linkedIds = new Set(linkedProviders.map((provider) => provider.provider));
  const availableProviders = providers.filter(
    (provider) => provider.configured && provider.enabled && !linkedIds.has(provider.id),
  );

  const set = <K extends keyof AccountUpdateInput>(key: K, value: AccountUpdateInput[K]) => {
    setForm((previous) => ({ ...previous, [key]: value }));
    setFieldErrors((previous) => {
      if (!previous[key]) return previous;
      const next = { ...previous };
      delete next[key];
      return next;
    });
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (update.isPending) return;
    setFormError(null);
    setFieldErrors({});

    const displayName = form.displayName.trim();
    const bio = form.bio.trim();
    const avatarUrl = form.avatarUrl.trim();
    const localErrors: Record<string, string> = {};
    if (!displayName) localErrors.displayName = "昵称不能为空。";
    else if (displayName.length > 40) localErrors.displayName = "昵称最多 40 个字符。";
    if (bio.length > 200) localErrors.bio = "简介最多 200 个字符。";
    if (avatarUrl && !AVATAR_URL_PATTERN.test(avatarUrl)) {
      localErrors.avatarUrl = "头像地址需为 http(s) 链接或站内上传路径（/uploads/…）。";
    }
    if (Object.keys(localErrors).length > 0) {
      setFieldErrors(localErrors);
      return;
    }

    update.mutate(
      { displayName, bio, avatarUrl },
      {
        onSuccess: () => {
          toast({ title: "个人资料已保存", variant: "success" });
        },
        onError: (error) => {
          if (error instanceof ApiError && error.fields) {
            setFieldErrors(error.fields);
          } else {
            setFormError(errorMessage(error));
          }
        },
      },
    );
  };

  const onAvatarChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploadError(null);
    if (!file.type.startsWith("image/")) {
      setUploadError("请选择图片文件（PNG / JPEG / GIF / WebP / AVIF）。");
      return;
    }
    if (file.size > AVATAR_MAX_BYTES) {
      setUploadError("头像不能超过 2MB。");
      return;
    }
    upload.mutate(file, {
      onSuccess: ({ data }) => {
        setForm((previous) => ({ ...previous, avatarUrl: data.url }));
        toast({ title: "头像已更新", variant: "success" });
      },
      onError: (error) => setUploadError(errorMessage(error)),
    });
  };

  const onLogout = () => {
    logout.mutate(undefined, {
      onSuccess: () => {
        toast({ title: "已退出登录", description: "下次见，小窝的门一直开着。", variant: "success" });
        navigate("/", { replace: true });
      },
      onError: (error) => {
        toast({ title: "退出登录失败", description: errorMessage(error), variant: "danger" });
      },
    });
  };

  const avatarName = form.displayName.trim() || account.displayName;

  return (
    <div className="account-page">
      <header className="account-head">
        <div className="account-head__copy">
          <span className="kicker">ACCOUNT SETTINGS</span>
          <h1 className="account-head__title gradient-text">账户设置</h1>
          <p className="account-head__desc">
            管理你在「{siteTitle}」的身份与登录方式。这里的信息会出现在评论与留言旁边。
          </p>
        </div>
        <div className="account-head__actions">
          {isAdmin ? (
            <CinematicLink to="/admin" className="cta cta--ghost cta--small">
              管理后台 <DeyloomIcons.ArrowRightIcon />
            </CinematicLink>
          ) : null}
          <Button
            variant="outline"
            tone="danger"
            size="sm"
            loading={logout.isPending}
            onClick={onLogout}
          >
            退出登录
          </Button>
        </div>
      </header>

      {linkError ? (
        <p className="auth-error" role="alert">
          <DeyloomIcons.WarningIcon />
          <span>{linkError}</span>
        </p>
      ) : null}

      <div className="account-grid">
        <section className="account-card" aria-labelledby="account-profile-title">
          <div className="account-card__head">
            <div>
              <h2 className="account-card__title" id="account-profile-title">
                个人资料
              </h2>
              <p className="account-card__hint">头像、昵称与简介都可以随时修改。</p>
            </div>
            <Badge size="sm" variant="soft" tone={account.role === "admin" ? "accent" : "neutral"}>
              {account.role === "admin" ? "管理员" : "成员"}
            </Badge>
          </div>

          <div className="account-avatar-row">
            <Avatar size="lg" className="account-avatar">
              {form.avatarUrl ? (
                <AvatarImage src={form.avatarUrl} alt={`${avatarName} 的头像`} />
              ) : null}
              <AvatarFallback name={avatarName} />
            </Avatar>
            <div className="account-avatar__body">
              <span className="account-avatar__name">
                {avatarName}
                <span className="account-avatar__hint">
                  加入于 {formatDate(account.createdAt)}
                </span>
              </span>
              <input
                className="account-file"
                type="file"
                accept={AVATAR_ACCEPT}
                onChange={onAvatarChange}
                disabled={upload.isPending}
                aria-label="上传新头像"
              />
              {upload.isPending ? (
                <span className="account-avatar__hint" role="status">
                  正在上传头像…
                </span>
              ) : (
                <span className="account-avatar__hint">
                  支持 PNG / JPEG / GIF / WebP / AVIF，不超过 2MB。
                </span>
              )}
              {uploadError ? (
                <span className="auth-error" role="alert">
                  <DeyloomIcons.WarningIcon />
                  <span>{uploadError}</span>
                </span>
              ) : null}
            </div>
          </div>

          <form className="account-form" onSubmit={submit} noValidate>
            <Field
              label="昵称"
              hint="最多 40 个字符。"
              error={fieldErrors.displayName}
              required
            >
              <Input
                value={form.displayName}
                onChange={(event) => set("displayName", event.target.value)}
                maxLength={40}
                autoComplete="nickname"
                placeholder="你的昵称"
              />
            </Field>
            <Field
              label="简介"
              hint={`${form.bio.length} / 200 个字符`}
              error={fieldErrors.bio}
            >
              <Textarea
                value={form.bio}
                onChange={(event) => set("bio", event.target.value)}
                maxLength={200}
                minRows={2}
                maxRows={4}
                autoResize
                placeholder="用一句话介绍自己"
              />
            </Field>
            <Field
              label="头像地址"
              hint="http(s) 链接，或上传后得到的 /uploads/ 路径。"
              error={fieldErrors.avatarUrl}
            >
              <Input
                value={form.avatarUrl}
                onChange={(event) => set("avatarUrl", event.target.value)}
                placeholder="/uploads/… 或 https://…"
                spellCheck={false}
              />
            </Field>

            {formError ? (
              <p className="auth-error" role="alert">
                <DeyloomIcons.WarningIcon />
                <span>{formError}</span>
              </p>
            ) : null}

            <div className="account-form__footer">
              <span className="account-form__note">保存后立即生效。</span>
              <Button type="submit" variant="solid" loading={update.isPending}>
                保存资料
              </Button>
            </div>
          </form>
        </section>

        <section className="account-card" aria-labelledby="account-providers-title">
          <div className="account-card__head">
            <div>
              <h2 className="account-card__title" id="account-providers-title">
                登录方式
              </h2>
              <p className="account-card__hint">
                小窝使用第三方账号登录，至少需要保留一种绑定方式。
              </p>
            </div>
            <Badge size="sm" variant="outline" tone="neutral">
              已绑定 {linkedProviders.length} 种
            </Badge>
          </div>

          <div className="account-section">
            <h3 className="account-section__title">已绑定</h3>
            <div className="account-provider-list">
              {linkedProviders.map((provider) => (
                <LinkedProviderRow
                  key={provider.provider}
                  provider={provider}
                  label={providerLabel(providers, provider.provider)}
                  canUnlink={linkedProviders.length > 1}
                />
              ))}
              {linkedProviders.length === 0 ? (
                <p className="account-empty">还没有绑定任何登录方式，请先在下方绑定一种。</p>
              ) : null}
            </div>
            {linkedProviders.length === 1 ? (
              <p className="account-unlink-hint">
                只有一个登录方式时不能解除绑定；建议再绑定一种，避免以后无法登录。
              </p>
            ) : null}
          </div>

          <div className="account-section">
            <h3 className="account-section__title">可绑定的方式</h3>
            {availableProviders.length > 0 ? (
              <div className="account-provider-list">
                {availableProviders.map((provider) => (
                  <div
                    key={provider.id}
                    className="account-provider account-provider--unlinked"
                  >
                    <span className="account-provider__icon" aria-hidden>
                      {provider.label.slice(0, 2)}
                    </span>
                    <div className="account-provider__body">
                      <span className="account-provider__name">{provider.label}</span>
                      <span className="account-provider__meta">
                        尚未绑定，可用它登录这个账户。
                      </span>
                    </div>
                    <a
                      className="account-provider__action text-link"
                      href={loginHref(provider.id)}
                      aria-label={`绑定 ${provider.label}`}
                    >
                      绑定 <DeyloomIcons.ArrowRightIcon />
                    </a>
                  </div>
                ))}
              </div>
            ) : (
              <p className="account-empty">
                没有更多可绑定的登录方式。管理员还没有配置新的第三方登录。
              </p>
            )}
          </div>

          {isAdmin ? (
            <div className="account-admin-link">
              <span className="account-admin-link__text">
                作为管理员，你还可以在后台配置新的登录方式、管理文章与评论。
              </span>
              <CinematicLink to="/admin" className="cta cta--ghost cta--small">
                进入管理后台 <DeyloomIcons.ArrowRightIcon />
              </CinematicLink>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}

export default function AccountPage() {
  const { data: site } = useSite();
  const settings = site?.settings ?? DEFAULT_SITE_SETTINGS;
  const me = useMe();
  const accountQuery = useAccount();
  const { data: authStatus } = useAuthStatus();
  const [searchParams] = useSearchParams();
  const linkError = linkErrorCopy(searchParams.get("error"));

  usePageMeta({
    title: `账户设置 · ${settings.siteTitle}`,
    description: "管理个人资料与第三方登录方式。",
  });

  if (me.isLoading) {
    return <PageLoader label="正在打开你的账户…" />;
  }

  if (!me.data) {
    return <Navigate to="/login?returnTo=%2Faccount" replace />;
  }

  if (accountQuery.error instanceof ApiError && accountQuery.error.status === 401) {
    return <Navigate to="/login?returnTo=%2Faccount" replace />;
  }

  if (accountQuery.isLoading && !accountQuery.data) {
    return <PageLoader label="正在读取账户信息…" />;
  }

  if (accountQuery.isError && !accountQuery.data) {
    return (
      <ErrorState
        title="账户信息没有加载出来"
        message="请确认后端服务已经启动，或稍后再试。"
        action={
          <Button variant="outline" onClick={() => void accountQuery.refetch()}>
            重新加载
          </Button>
        }
      />
    );
  }

  if (!accountQuery.data) return null;

  return (
    <AccountContent
      account={accountQuery.data.account}
      linkedProviders={accountQuery.data.providers}
      providers={authStatus?.providers ?? []}
      isAdmin={me.data.role === "admin"}
      siteTitle={settings.siteTitle}
      linkError={linkError}
    />
  );
}
