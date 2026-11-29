import type {
  AccountPayload,
  AccountUpdateInput,
  AdminAuthProvidersPayload,
  AdminComment,
  AdminStats,
  ApiErrorPayload,
  ArchiveYear,
  AuthStatus,
  AuthUser,
  CommentInputPayload,
  CommentItem,
  CommentLikeResult,
  CommentStatus,
  CommentSubmitResult,
  CommentTargetType,
  LikeResult,
  ListResponse,
  PaginationMeta,
  PostDetail,
  PostInput,
  PollView,
  PostStatus,
  PostSummary,
  SetupStatus,
  SitePayload,
  SiteSettings,
  Tag,
  TagWithCount,
  UploadResult,
  ViewResult,
} from "@malsa/shared";
import type { ProviderConfigInput } from "@malsa/shared";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

interface Envelope<T> {
  data: T;
  meta?: PaginationMeta;
}

export interface PostListParams {
  page?: number;
  pageSize?: number;
  tag?: string;
  q?: string;
  sort?: string;
  featured?: boolean;
}

export interface AdminPostListParams {
  page?: number;
  pageSize?: number;
  status?: PostStatus | "all";
  q?: string;
}

export interface AdminCommentListParams {
  page?: number;
  pageSize?: number;
  status?: CommentStatus | "all";
  targetType?: CommentTargetType | "all";
}

function queryString(params: Record<string, unknown>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, typeof value === "boolean" ? (value ? "1" : "0") : String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

async function request<T>(path: string, init: RequestInit = {}): Promise<Envelope<T>> {
  const headers = new Headers(init.headers);
  if (typeof init.body === "string" && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  let response: Response;
  try {
    response = await fetch(path, { credentials: "same-origin", ...init, headers });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", "网络连接失败，请确认后端服务已启动");
  }
  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text) as unknown;
    } catch {
      payload = null;
    }
  }
  if (!response.ok) {
    const body = payload as ApiErrorPayload | null;
    throw new ApiError(
      response.status,
      body?.error?.code ?? `HTTP_${response.status}`,
      body?.error?.message ?? "请求失败，请稍后重试",
      body?.error?.fields,
    );
  }
  return (payload as Envelope<T> | null) ?? { data: undefined as T };
}

function get<T>(path: string): Promise<Envelope<T>> {
  return request<T>(path);
}

function send<T>(path: string, method: string, body?: unknown): Promise<Envelope<T>> {
  return request<T>(path, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function submitCommentInput(input: { content: string; parentId?: number }) {
  return {
    content: input.content,
    ...(input.parentId ? { parentId: input.parentId } : {}),
  };
}

export const api = {
  site: () => get<SitePayload>("/api/site"),
  posts: (params: PostListParams = {}) =>
    request<PostSummary[]>(`/api/posts${queryString({ ...params })}`),
  post: (slug: string) => get<PostDetail>(`/api/posts/${encodeURIComponent(slug)}`),
  related: (slug: string) =>
    get<PostSummary[]>(`/api/posts/${encodeURIComponent(slug)}/related`),
  tags: () => get<TagWithCount[]>("/api/tags"),
  archive: () => get<ArchiveYear[]>("/api/archive"),
  comments: (slug: string, page = 1) =>
    request<CommentItem[]>(
      `/api/posts/${encodeURIComponent(slug)}/comments${queryString({ page, pageSize: 12 })}`,
    ),
  submitComment: (slug: string, input: { content: string; parentId?: number }) =>
    send<CommentSubmitResult>(
      `/api/posts/${encodeURIComponent(slug)}/comments`,
      "POST",
      submitCommentInput(input),
    ),
  replyComment: (id: number, input: { content: string }) =>
    send<CommentSubmitResult>(`/api/comments/${id}/reply`, "POST", input),
  likeComment: (id: number) =>
    send<CommentLikeResult>(`/api/comments/${id}/like`, "POST", {}),
  deleteComment: (id: number) =>
    send<{ ok: boolean }>(`/api/comments/${id}`, "DELETE"),
  like: (slug: string) =>
    send<LikeResult>(`/api/posts/${encodeURIComponent(slug)}/like`, "POST", {}),
  view: (slug: string) =>
    send<ViewResult>(`/api/posts/${encodeURIComponent(slug)}/view`, "POST", {}),

  poll: {
    get: (key: string) => get<PollView>(`/api/polls/${encodeURIComponent(key)}`),
    vote: (key: string, optionKeys: string[]) =>
      send<PollView>(`/api/polls/${encodeURIComponent(key)}/vote`, "POST", { optionKeys }),
  },

  guestbook: {
    list: (page = 1, pageSize = 10) =>
      request<CommentItem[]>(`/api/guestbook${queryString({ page, pageSize })}`),
    create: (input: { content: string }) =>
      send<CommentSubmitResult>("/api/guestbook", "POST", input),
  },

  auth: {
    status: () => get<AuthStatus>("/api/auth/status"),
    me: () => get<{ user: AuthUser | null }>("/api/auth/me"),
    logout: () => send<{ ok: boolean }>("/api/auth/logout", "POST", {}),
    devLogin: (role: "admin" | "member" = "admin") =>
      send<{ user: AuthUser }>("/api/auth/dev-login", "POST", { role }),
  },

  account: {
    get: () => get<AccountPayload>("/api/account"),
    update: (input: AccountUpdateInput) =>
      send<AccountPayload>("/api/account", "PUT", input),
    uploadAvatar: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return request<{ url: string; account: AccountPayload["account"] }>(
        "/api/account/avatar",
        { method: "POST", body: form },
      );
    },
    unlinkProvider: (provider: string) =>
      send<AccountPayload>(`/api/account/providers/${encodeURIComponent(provider)}`, "DELETE"),
  },

  setup: {
    status: () => get<SetupStatus>("/api/setup"),
    session: (token?: string) =>
      send<{ ok: boolean; local: boolean }>("/api/setup/session", "POST", { token }),
    saveProvider: (input: ProviderConfigInput) =>
      send<{ providers: SetupStatus["providers"] }>("/api/setup/providers", "PUT", input),
  },

  admin: {
    posts: (params: AdminPostListParams = {}) =>
      request<PostSummary[]>(`/api/admin/posts${queryString({ ...params })}`),
    post: (id: number) => get<PostDetail>(`/api/admin/posts/${id}`),
    createPost: (input: PostInput) => send<PostDetail>("/api/admin/posts", "POST", input),
    updatePost: (id: number, input: PostInput) =>
      send<PostDetail>(`/api/admin/posts/${id}`, "PUT", input),
    setPostStatus: (id: number, status: PostStatus) =>
      send<PostDetail>(`/api/admin/posts/${id}/status`, "POST", { status }),
    deletePost: (id: number) =>
      send<{ ok: boolean }>(`/api/admin/posts/${id}`, "DELETE"),
    tags: () => get<TagWithCount[]>("/api/admin/tags"),
    createTag: (name: string) => send<Tag>("/api/admin/tags", "POST", { name }),
    renameTag: (id: number, name: string) =>
      send<Tag>(`/api/admin/tags/${id}`, "PUT", { name }),
    deleteTag: (id: number) => send<{ ok: boolean }>(`/api/admin/tags/${id}`, "DELETE"),
    comments: (params: AdminCommentListParams = {}) =>
      request<AdminComment[]>(`/api/admin/comments${queryString({ ...params })}`),
    setCommentStatus: (id: number, status: CommentStatus) =>
      send<{ ok: boolean }>(`/api/admin/comments/${id}/status`, "POST", { status }),
    replyComment: (id: number, content: string) =>
      send<{ id: number }>(`/api/admin/comments/${id}/reply`, "POST", { content }),
    deleteComment: (id: number) =>
      send<{ ok: boolean }>(`/api/admin/comments/${id}`, "DELETE"),
    authProviders: () => get<AdminAuthProvidersPayload>("/api/admin/auth/providers"),
    saveAuthProvider: (input: ProviderConfigInput) =>
      send<{ providers: AdminAuthProvidersPayload["providers"] }>(
        "/api/admin/auth/providers",
        "PUT",
        input,
      ),
    stats: () => get<AdminStats>("/api/admin/stats"),
    settings: () => get<SiteSettings>("/api/admin/settings"),
    updateSettings: (settings: SiteSettings) =>
      send<SiteSettings>("/api/admin/settings", "PUT", settings),
    upload: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return request<UploadResult>("/api/admin/upload", { method: "POST", body: form });
    },
  },
};

export type { ListResponse };
export type { CommentInputPayload };
