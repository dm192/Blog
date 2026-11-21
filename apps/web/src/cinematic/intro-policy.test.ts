import { describe, expect, it } from "vitest";
import { resolveIntroPlan } from "./intro-policy";
import { SCENES, isCinematicPath, sceneForPath } from "./scenes";

describe("resolveIntroPlan", () => {
  it("plays on every public page load by default", () => {
    const plan = resolveIntroPlan({ pathname: "/", search: "", mode: "theatrical" });
    expect(plan).toEqual({ play: true, forced: false, reason: "default" });
  });

  it("supports the intro=0 and intro=1 overrides", () => {
    expect(
      resolveIntroPlan({ pathname: "/posts", search: "?intro=0", mode: "theatrical" }),
    ).toMatchObject({ play: false, reason: "disabled" });
    expect(
      resolveIntroPlan({ pathname: "/posts", search: "?intro=1", mode: "theatrical" }),
    ).toMatchObject({ play: true, forced: true, reason: "forced" });
  });

  it("never plays on admin or auth routes, even when forced", () => {
    expect(
      resolveIntroPlan({ pathname: "/admin/login", search: "?intro=1", mode: "theatrical" }),
    ).toMatchObject({ play: false, reason: "admin" });
    expect(
      resolveIntroPlan({ pathname: "/admin/posts", search: "", mode: "theatrical" }),
    ).toMatchObject({ play: false, reason: "admin" });
    for (const pathname of ["/login", "/setup", "/account"]) {
      expect(
        resolveIntroPlan({ pathname, search: "?intro=1", mode: "theatrical" }),
      ).toMatchObject({ play: false, reason: "admin" });
    }
  });

  it("skips the intro in calm mode or with reduced motion", () => {
    expect(resolveIntroPlan({ pathname: "/", search: "", mode: "calm" })).toMatchObject({
      play: false,
      reason: "calm",
    });
  });

  it("treats the footer replay as a forced intro", () => {
    expect(
      resolveIntroPlan({ pathname: "/about", search: "", mode: "theatrical", replay: true }),
    ).toMatchObject({ play: true, forced: true, reason: "forced" });
  });
});

describe("sceneForPath", () => {
  it("maps public routes to scenes", () => {
    expect(sceneForPath("/")).toMatchObject({ key: "home", scene: SCENES.home, cinematic: true });
    expect(sceneForPath("/posts")).toMatchObject({ key: "posts", cinematic: true });
    expect(sceneForPath("/posts/hello-world/")).toMatchObject({ key: "post", cinematic: true });
    expect(sceneForPath("/archive")).toMatchObject({ key: "archive" });
    expect(sceneForPath("/tags")).toMatchObject({ key: "tags" });
    expect(sceneForPath("/about")).toMatchObject({ key: "about" });
    expect(sceneForPath("/guestbook")).toMatchObject({ key: "guestbook", cinematic: true });
    expect(sceneForPath("/nope")).toMatchObject({ key: "notFound" });
  });

  it("keeps admin routes out of the cinematic system", () => {
    expect(sceneForPath("/admin")).toMatchObject({ key: "admin", cinematic: false });
    expect(isCinematicPath("/admin/posts")).toBe(false);
    expect(isCinematicPath("/login")).toBe(false);
    expect(isCinematicPath("/setup")).toBe(false);
    expect(isCinematicPath("/account")).toBe(false);
    expect(isCinematicPath("/posts")).toBe(true);
    expect(isCinematicPath("/guestbook")).toBe(true);
  });
});
