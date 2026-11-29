import { AuthProvidersCard } from "../../../components/admin/AuthProvidersCard";
import { usePageMeta } from "../../../lib/meta";

export default function AuthSettingsPage() {
  usePageMeta({ title: "登录与 OAuth · 控制台" });
  return (
    <div className="settings-section settings-auth-page">
      <div className="settings-section__heading">
        <h2>登录与 OAuth</h2>
        <p>配置访客登录方式。每张卡片单独保存，修改会立即生效。</p>
      </div>
      <AuthProvidersCard />
    </div>
  );
}
