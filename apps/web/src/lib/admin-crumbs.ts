export interface AdminCrumb {
  label: string;
  to?: string;
}

const SECTION_LABELS: Record<string, string> = {
  posts: "文章管理",
  comments: "评论管理",
  guestbook: "留言板",
  tags: "标签管理",
  settings: "站点设置",
};

const SETTINGS_LABELS: Record<string, string> = {
  site: "站点信息",
  brand: "品牌与开场",
  author: "作者信息",
  content: "首页与评论",
  auth: "登录与 OAuth",
};

export function adminCrumbs(pathname: string): AdminCrumb[] {
  const parts = pathname.replace(/\/+$/, "").split("/").filter(Boolean);
  if (parts[0] !== "admin") return [{ label: "控制台" }];
  if (parts.length === 1) return [{ label: "控制台", to: "/admin" }, { label: "概览" }];
  const section = parts[1] ?? "";
  const sectionLabel = SECTION_LABELS[section] ?? section;
  const crumbs: AdminCrumb[] = [{ label: "控制台", to: "/admin" }];

  if (section === "settings") {
    crumbs.push({ label: "设置", to: "/admin/settings/site" });
    const page = parts[2] ?? "site";
    crumbs.push({ label: SETTINGS_LABELS[page] ?? page });
    return crumbs;
  }

  crumbs.push({ label: sectionLabel, to: `/admin/${section}` });
  if (section === "posts") {
    if (parts[2] === "new") crumbs.push({ label: "新建文章" });
    else if (parts[3] === "edit") crumbs.push({ label: "编辑文章" });
  }
  return crumbs;
}
