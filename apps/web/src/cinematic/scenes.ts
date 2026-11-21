export type SceneKey =
  | "home"
  | "posts"
  | "post"
  | "archive"
  | "tags"
  | "about"
  | "guestbook"
  | "notFound"
  | "auth"
  | "admin";

export interface SceneMeta {
  /** Two-character scene number shown in the HUD. */
  code: string;
  /** English label used in the cinematic chrome. */
  label: string;
  /** Chinese short title. */
  title: string;
  /** Rough navigation depth, used to pick transition direction. */
  depth: number;
}

export const SCENES: Record<SceneKey, SceneMeta> = {
  home: { code: "01", label: "THE NEST", title: "首页", depth: 0 },
  posts: { code: "02", label: "ARCHIVE", title: "文章", depth: 1 },
  post: { code: "03", label: "TRANSMISSION", title: "阅读", depth: 2 },
  archive: { code: "04", label: "CHRONICLE", title: "归档", depth: 1 },
  tags: { code: "05", label: "INDEX", title: "标签", depth: 1 },
  about: { code: "06", label: "THE AUTHOR", title: "关于", depth: 1 },
  guestbook: { code: "07", label: "GUESTBOOK", title: "留言板", depth: 1 },
  notFound: { code: "00", label: "LOST SIGNAL", title: "404", depth: 0 },
  auth: { code: "ID", label: "ACCESS GATE", title: "登录", depth: 0 },
  admin: { code: "AD", label: "CONTROL ROOM", title: "后台", depth: 0 },
};

export interface SceneMatch {
  key: SceneKey;
  scene: SceneMeta;
  cinematic: boolean;
}

function cleanPath(pathname: string): string {
  const clean = pathname.split("?")[0]?.split("#")[0] ?? "/";
  return clean.replace(/\/+$/, "") || "/";
}

const NON_CINEMATIC_PATHS = ["/admin", "/login", "/setup", "/account"];

export function isCinematicPath(pathname: string): boolean {
  const path = cleanPath(pathname);
  return !NON_CINEMATIC_PATHS.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}

export function sceneForPath(pathname: string): SceneMatch {
  const path = cleanPath(pathname);
  if (path.startsWith("/admin")) return { key: "admin", scene: SCENES.admin, cinematic: false };
  if (path === "/login" || path === "/setup" || path === "/account") {
    return { key: "auth", scene: SCENES.auth, cinematic: false };
  }
  if (path === "/") return { key: "home", scene: SCENES.home, cinematic: true };
  if (path === "/posts") return { key: "posts", scene: SCENES.posts, cinematic: true };
  if (path.startsWith("/posts/")) return { key: "post", scene: SCENES.post, cinematic: true };
  if (path === "/archive") return { key: "archive", scene: SCENES.archive, cinematic: true };
  if (path === "/tags") return { key: "tags", scene: SCENES.tags, cinematic: true };
  if (path === "/about") return { key: "about", scene: SCENES.about, cinematic: true };
  if (path === "/guestbook") return { key: "guestbook", scene: SCENES.guestbook, cinematic: true };
  return { key: "notFound", scene: SCENES.notFound, cinematic: true };
}
