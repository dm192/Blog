import { Field, Input, Switch } from "@deyloom/react";
import { SettingsCard } from "../../../components/admin/SettingsCard";
import { usePageMeta } from "../../../lib/meta";
import { useSettingsForm } from "./AdminSettingsLayout";

export default function ContentSettingsPage() {
  usePageMeta({ title: "首页与评论 · 控制台" });
  const { form, fieldErrors, set } = useSettingsForm();
  return (
    <div className="settings-section">
      <SettingsCard id="content" title="首页文案" hint="控制首页最上方的小字与页脚的一句话。">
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
  );
}
