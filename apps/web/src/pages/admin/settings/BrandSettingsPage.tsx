import { Field, Input } from "@deyloom/react";
import { SettingsCard } from "../../../components/admin/SettingsCard";
import { usePageMeta } from "../../../lib/meta";
import { useSettingsForm } from "./AdminSettingsLayout";

export default function BrandSettingsPage() {
  usePageMeta({ title: "品牌与开场 · 控制台" });
  const { form, fieldErrors, set } = useSettingsForm();
  return (
    <div className="settings-section settings-section--brand">
      <SettingsCard id="brand" title="品牌与开场" hint="控制浏览器标题、Header、片头、Boot 启动屏与分享图里的品牌字样。">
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

      <div className="brand-preview" aria-label="品牌文字实时预览">
        <span className="brand-preview__kicker">{form.introKicker || "OPENING SEQUENCE"}</span>
        <div className="brand-preview__title">
          <span>{form.siteTitle || "站点标题"}</span>
          <small>{form.brandLatin || "MALSA"}</small>
        </div>
        <span className="brand-preview__sub">
          {form.brandSubtitle || "LITTLE NEST"} · {form.introSubtitle || "A QUIET PLACE"}
        </span>
        <p>这里只预览文字层级；保存后刷新前台即可看到实际 Header/片头效果。</p>
      </div>
    </div>
  );
}
