import { Button, toast } from "@deyloom/react";
import { DEFAULT_SITE_SETTINGS, type SiteSettings } from "@malsa/shared";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { AdminPageHeader } from "../../../components/admin/AdminPageHeader";
import { AdminQueryError } from "../../../components/admin/AdminQueryError";
import { PageLoader } from "../../../components/ui/PageLoader";
import { ApiError } from "../../../lib/api";
import { useAdminSettings, useUpdateSettings } from "../../../lib/hooks";
import { usePageMeta } from "../../../lib/meta";
import { useUnsavedChanges } from "../../../lib/use-unsaved-changes";

interface SettingsFormContextValue {
  form: SiteSettings;
  fieldErrors: Record<string, string>;
  set: <K extends keyof SiteSettings>(key: K, value: SiteSettings[K]) => void;
}

const SettingsFormContext = createContext<SettingsFormContextValue | null>(null);

export function useSettingsForm(): SettingsFormContextValue {
  const context = useContext(SettingsFormContext);
  if (!context) throw new Error("useSettingsForm must be used inside AdminSettingsLayout");
  return context;
}

const SECTIONS = [
  { to: "/admin/settings/site", label: "站点信息", hint: "标题、描述与站点地址" },
  { to: "/admin/settings/brand", label: "品牌与开场", hint: "Header、片头与分享图" },
  { to: "/admin/settings/author", label: "作者信息", hint: "署名、简介与联系方式" },
  { to: "/admin/settings/content", label: "首页与评论", hint: "首页文案与评论策略" },
  { to: "/admin/settings/auth", label: "登录与 OAuth", hint: "登录方式与回调地址" },
];

function formatClock(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
}

export function AdminSettingsLayout() {
  usePageMeta({ title: "站点设置 · 控制台" });
  const { data, isLoading, error, refetch } = useAdminSettings();
  const update = useUpdateSettings();
  const location = useLocation();
  const [form, setForm] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [baseline, setBaseline] = useState(JSON.stringify(DEFAULT_SITE_SETTINGS));
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const hydrated = useRef(false);
  const dirty = JSON.stringify(form) !== baseline;
  const onAuthPage = location.pathname.endsWith("/auth");
  const guard = useUnsavedChanges({
    when: dirty && !update.isPending,
    message: "站点设置还有未保存的修改。离开后这些修改会丢失。",
    allowNavigation: (nextPath, currentPath) =>
      nextPath.startsWith("/admin/settings") && currentPath.startsWith("/admin/settings"),
  });

  useEffect(() => {
    if (!data || hydrated.current) return;
    hydrated.current = true;
    setForm(data);
    setBaseline(JSON.stringify(data));
  }, [data]);

  const set = <K extends keyof SiteSettings>(key: K, value: SiteSettings[K]) => {
    setForm((previous) => ({ ...previous, [key]: value }));
    setFieldErrors((previous) => {
      if (!previous[key]) return previous;
      const next = { ...previous };
      delete next[key];
      return next;
    });
  };

  const save = () => {
    update.mutate(form, {
      onSuccess: () => {
        setBaseline(JSON.stringify(form));
        setLastSavedAt(new Date().toISOString());
        setFieldErrors({});
        toast({ title: "站点设置已保存", variant: "success" });
      },
      onError: (mutationError) => {
        if (mutationError instanceof ApiError && mutationError.fields) {
          setFieldErrors(mutationError.fields);
        }
        toast({
          title: "保存失败",
          description: mutationError instanceof Error ? mutationError.message : undefined,
          variant: "danger",
        });
      },
    });
  };

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (onAuthPage || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "s") {
        return;
      }
      event.preventDefault();
      if (!update.isPending) save();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onAuthPage, save, update.isPending]);

  const context = useMemo<SettingsFormContextValue>(
    () => ({ form, fieldErrors, set }),
    [form, fieldErrors],
  );

  if (isLoading) return <PageLoader label="正在读取站点设置…" />;
  if (error) {
    return (
      <div className="admin-page">
        <AdminQueryError
          title="设置没有加载成功"
          message={error instanceof Error ? error.message : undefined}
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  return (
    <div className="admin-page settings-page">
      <AdminPageHeader
        kicker="SETTINGS"
        title="站点设置"
        description="按区块修改并保存；切换子页不会丢失未保存的修改。"
        actions={
          onAuthPage ? null : (
            <Button variant="ghost" onClick={() => data && setForm(data)} disabled={!dirty}>
              撤销修改
            </Button>
          )
        }
      />

      <div className="settings-layout">
        <nav className="settings-subnav" aria-label="设置子导航">
          {SECTIONS.map((section) => (
            <NavLink
              key={section.to}
              to={section.to}
              className={({ isActive }) =>
                `settings-subnav__link${isActive ? " is-active" : ""}`
              }
            >
              <strong>{section.label}</strong>
              <span>{section.hint}</span>
            </NavLink>
          ))}
        </nav>

        <div className="settings-panels">
          {!onAuthPage ? (
            <div className="settings-savebar" role="region" aria-label="设置保存状态">
              <div className="settings-savebar__status" aria-live="polite">
                <span className={dirty ? "is-dirty" : "is-saved"}>
                  {update.isPending ? "保存中…" : dirty ? "未保存" : "已保存"}
                </span>
                {lastSavedAt && !dirty ? (
                  <span className="settings-savebar__time">
                    上次保存 {formatClock(lastSavedAt)}
                  </span>
                ) : null}
                <span className="settings-savebar__hint">Ctrl/⌘ S 保存</span>
              </div>
              <Button
                variant="solid"
                size="sm"
                onClick={save}
                loading={update.isPending}
                disabled={!dirty}
              >
                保存设置
              </Button>
            </div>
          ) : (
            <div className="settings-auth-note">
              登录方式会单独保存并立即生效，不受站点设置保存状态影响。
            </div>
          )}

          <SettingsFormContext.Provider value={context}>
            <Outlet />
          </SettingsFormContext.Provider>
        </div>
      </div>

      {guard.dialog}
    </div>
  );
}
