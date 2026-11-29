import { Field, Input, Textarea } from "@deyloom/react";
import { SettingsCard } from "../../../components/admin/SettingsCard";
import { usePageMeta } from "../../../lib/meta";
import { useSettingsForm } from "./AdminSettingsLayout";

export default function AuthorSettingsPage() {
  usePageMeta({ title: "作者信息 · 控制台" });
  const { form, fieldErrors, set } = useSettingsForm();
  return (
    <div className="settings-section">
      <SettingsCard id="author" title="作者信息" hint="出现在文章署名、关于页与页脚。">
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
    </div>
  );
}
