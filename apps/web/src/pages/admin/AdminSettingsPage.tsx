import { Button, Card, Field, Input, Switch, Textarea, toast } from "@deyloom/react";
import { useEffect, useState } from "react";
import { ApiError } from "../../lib/api";
import { useAdminSettings, useUpdateSettings } from "../../lib/hooks";
import { AuthProvidersCard } from "../../components/admin/AuthProvidersCard";
import { usePageMeta } from "../../lib/meta";
import { PageLoader } from "../../components/ui/PageLoader";
import { DEFAULT_SITE_SETTINGS, type SiteSettings } from "@malsa/shared";

function SettingsCard({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <Card elevation={1} className="settings-card">
      <div className="settings-card__head">
        <h2 className="settings-card__title">{title}</h2>
        {hint ? <p className="settings-card__hint">{hint}</p> : null}
      </div>
      <div className="settings-card__body">{children}</div>
    </Card>
  );
}

export default function AdminSettingsPage() {
  usePageMeta({ title: "站点设置 · 控制台" });
  const { data, isLoading } = useAdminSettings();
  const update = useUpdateSettings();
  const [form, setForm] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (data) setForm(data);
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
      onSuccess: () => toast({ title: "站点设置已保存", variant: "success" }),
      onError: (error) => {
        if (error instanceof ApiError && error.fields) setFieldErrors(error.fields);
        toast({
          title: "保存失败",
          description: error instanceof Error ? error.message : undefined,
          variant: "danger",
        });
      },
    });
  };

  if (isLoading) return <PageLoader label="正在读取站点设置…" />;

  return (
    <div className="admin-page">
      <header className="admin-page__head">
        <div>
          <span className="kicker">SETTINGS</span>
          <h1 className="admin-page__title">站点设置</h1>
          <p className="admin-page__desc">这些文字会出现在首页、页脚与 RSS 里。</p>
        </div>
        <div className="admin-page__head-actions">
          <Button variant="ghost" onClick={() => data && setForm(data)}>
            撤销修改
          </Button>
          <Button variant="solid" onClick={save} loading={update.isPending}>
            保存设置
          </Button>
        </div>
      </header>

      <div className="settings-grid">
        <SettingsCard title="站点信息" hint="副标题与 SEO 描述。">
          <Field label="副标题" error={fieldErrors.siteTagline}>
            <Input value={form.siteTagline} onChange={(event) => set("siteTagline", event.target.value)} />
          </Field>
          <Field label="站点描述" hint="用于搜索引擎与分享卡片。" error={fieldErrors.siteDescription}>
            <Textarea
              value={form.siteDescription}
              onChange={(event) => set("siteDescription", event.target.value)}
              minRows={2}
              maxRows={4}
              autoResize
            />
          </Field>
          <Field label="站点地址" hint="用于 RSS 与 sitemap 的绝对链接，留空则使用请求来源。" error={fieldErrors.siteUrl}>
            <Input
              value={form.siteUrl}
              onChange={(event) => set("siteUrl", event.target.value)}
              placeholder="https://example.com"
            />
          </Field>
        </SettingsCard>

        <SettingsCard title="品牌与开场" hint="控制浏览器标题、Header、片头、Boot 启动屏与分享图里的品牌字样。">
          <Field label="站点标题" hint="同时用于浏览器标签、Header、片头主字标与分享卡。" error={fieldErrors.siteTitle} required>
            <Input value={form.siteTitle} onChange={(event) => set("siteTitle", event.target.value)} />
          </Field>
          <Field label="拉丁品牌字" hint="片头巨型描边字与 HUD 标记，例如 MALSA。" error={fieldErrors.brandLatin} required>
            <Input value={form.brandLatin} onChange={(event) => set("brandLatin", event.target.value)} />
          </Field>
          <Field label="品牌副标" hint="Header 标题下方的小字，例如 LITTLE NEST。" error={fieldErrors.brandSubtitle}>
            <Input value={form.brandSubtitle} onChange={(event) => set("brandSubtitle", event.target.value)} />
          </Field>
          <Field label="片头副标题" hint="片头主字标下方的一行英文/短句。" error={fieldErrors.introSubtitle}>
            <Input value={form.introSubtitle} onChange={(event) => set("introSubtitle", event.target.value)} />
          </Field>
          <Field label="片头状态行" hint="片头左上角的小字，例如 OPENING SEQUENCE // 001。" error={fieldErrors.introKicker}>
            <Input value={form.introKicker} onChange={(event) => set("introKicker", event.target.value)} />
          </Field>
        </SettingsCard>

        <SettingsCard title="作者信息" hint="出现在文章署名、关于页与页脚。">
          <Field label="作者名" error={fieldErrors.authorName} required>
            <Input value={form.authorName} onChange={(event) => set("authorName", event.target.value)} />
          </Field>
          <Field label="所在位置" error={fieldErrors.location}>
            <Input value={form.location} onChange={(event) => set("location", event.target.value)} />
          </Field>
          <Field label="头像地址" hint="支持 http(s) 链接或站内上传路径，留空则显示渐变首字母。" error={fieldErrors.authorAvatarUrl}>
            <Input
              value={form.authorAvatarUrl}
              onChange={(event) => set("authorAvatarUrl", event.target.value)}
              placeholder="https://… 或 /uploads/…"
            />
          </Field>
          <Field label="作者简介" error={fieldErrors.authorBio}>
            <Textarea
              value={form.authorBio}
              onChange={(event) => set("authorBio", event.target.value)}
              minRows={3}
              maxRows={6}
              autoResize
            />
          </Field>
          <Field label="GitHub 地址" error={fieldErrors.githubUrl}>
            <Input value={form.githubUrl} onChange={(event) => set("githubUrl", event.target.value)} />
          </Field>
          <Field label="联系邮箱" error={fieldErrors.email}>
            <Input value={form.email} onChange={(event) => set("email", event.target.value)} />
          </Field>
        </SettingsCard>

        <SettingsCard title="首页文案" hint="控制首页最上方的小字与页脚的一句话。">
          <Field label="首页 kicker" error={fieldErrors.heroKicker}>
            <Input value={form.heroKicker} onChange={(event) => set("heroKicker", event.target.value)} />
          </Field>
          <Field label="页脚留言" error={fieldErrors.footerNote}>
            <Input value={form.footerNote} onChange={(event) => set("footerNote", event.target.value)} />
          </Field>
          <div className="settings-switch-row">
            <div>
              <strong>评论自动通过</strong>
              <p>开启后，访客评论会直接显示；关闭时先进入审核队列。</p>
            </div>
            <Switch
              checked={form.commentAutoApprove}
              onCheckedChange={(checked) => set("commentAutoApprove", checked)}
              aria-label="评论自动通过"
            />
          </div>
        </SettingsCard>

      </div>

      <AuthProvidersCard />

      <div className="settings-foot">
        <Button variant="solid" size="lg" onClick={save} loading={update.isPending}>
          保存所有修改
        </Button>
      </div>
    </div>
  );
}
