import { Field, Input, Textarea } from "@deyloom/react";
import { SettingsCard } from "../../../components/admin/SettingsCard";
import { usePageMeta } from "../../../lib/meta";
import { useSettingsForm } from "./AdminSettingsLayout";

export default function SiteSettingsPage() {
  usePageMeta({ title: "站点信息 · 控制台" });
  const { form, fieldErrors, set } = useSettingsForm();
  return (
    <div className="settings-section">
      <SettingsCard id="site" title="站点信息" hint="副标题、SEO 描述与站点绝对地址。">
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
    </div>
  );
}
