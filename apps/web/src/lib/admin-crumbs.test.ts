import { describe, expect, it } from "vitest";
import { adminCrumbs } from "./admin-crumbs";

describe("admin breadcrumbs", () => {
  it("renders root and section crumbs", () => {
    expect(adminCrumbs("/admin").map((crumb) => crumb.label)).toEqual(["控制台", "概览"]);
    expect(adminCrumbs("/admin/posts").map((crumb) => crumb.label)).toEqual([
      "控制台",
      "文章管理",
    ]);
  });

  it("handles post editor routes", () => {
    expect(adminCrumbs("/admin/posts/new").map((crumb) => crumb.label)).toEqual([
      "控制台",
      "文章管理",
      "新建文章",
    ]);
    expect(adminCrumbs("/admin/posts/12/edit").map((crumb) => crumb.label)).toContain(
      "编辑文章",
    );
  });

  it("maps settings subpages and preserves links", () => {
    const crumbs = adminCrumbs("/admin/settings/brand");
    expect(crumbs.map((crumb) => crumb.label)).toEqual(["控制台", "设置", "品牌与开场"]);
    expect(crumbs[1]?.to).toBe("/admin/settings/site");
  });
});
