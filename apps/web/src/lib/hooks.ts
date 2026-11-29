import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type {
  AccountUpdateInput,
  CommentStatus,
  CommentTargetType,
  PollView,
  PostDetail,
  PostInput,
  PostStatus,
  ProviderConfigInput,
  SiteSettings,
} from "@malsa/shared";
import {
  ApiError,
  api,
  type AdminCommentListParams,
  type AdminPostListParams,
  type PostListParams,
} from "./api";

export const qk = {
  site: ["site"] as const,
  me: ["me"] as const,
  authStatus: ["auth", "status"] as const,
  account: ["account"] as const,
  tags: ["tags"] as const,
  archive: ["archive"] as const,
  posts: (params: PostListParams) => ["posts", params] as const,
  post: (slug: string) => ["post", slug] as const,
  related: (slug: string) => ["related", slug] as const,
  comments: (slug: string, page: number) => ["comments", slug, page] as const,
  guestbook: (page: number) => ["guestbook", page] as const,
  poll: (key: string, viewerId: number | null) => ["poll", key, viewerId ?? 0] as const,
  setup: ["setup"] as const,
  adminPosts: (params: AdminPostListParams) => ["admin", "posts", params] as const,
  adminPost: (id: number) => ["admin", "post", id] as const,
  adminStats: ["admin", "stats"] as const,
  adminComments: (params: AdminCommentListParams) => ["admin", "comments", params] as const,
  adminAuthProviders: ["admin", "auth-providers"] as const,
  adminTags: ["admin", "tags"] as const,
  adminSettings: ["admin", "settings"] as const,
};

export function useDebouncedValue<T>(value: T, delay = 200): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export function useSite() {
  return useQuery({
    queryKey: qk.site,
    queryFn: async () => (await api.site()).data,
    staleTime: 120_000,
  });
}

export function useTags() {
  return useQuery({
    queryKey: qk.tags,
    queryFn: async () => (await api.tags()).data,
    staleTime: 120_000,
  });
}

export function useArchive() {
  return useQuery({
    queryKey: qk.archive,
    queryFn: async () => (await api.archive()).data,
    staleTime: 300_000,
  });
}

export function usePosts(params: PostListParams = {}) {
  return useQuery({
    queryKey: qk.posts(params),
    queryFn: () => api.posts(params),
    placeholderData: keepPreviousData,
  });
}

export function usePost(slug: string | undefined) {
  return useQuery({
    queryKey: qk.post(slug ?? ""),
    queryFn: () => api.post(slug!),
    enabled: Boolean(slug),
    retry: (failureCount, error) => {
      if (error instanceof ApiError && error.status === 404) return false;
      return failureCount < 2;
    },
  });
}

export function useRelatedPosts(slug: string | undefined) {
  return useQuery({
    queryKey: qk.related(slug ?? ""),
    queryFn: async () => (await api.related(slug!)).data,
    enabled: Boolean(slug),
    staleTime: 120_000,
  });
}

// ── auth & account ─────────────────────────────────────────────────────────
export function useAuthStatus() {
  return useQuery({
    queryKey: qk.authStatus,
    queryFn: async () => (await api.auth.status()).data,
    staleTime: 30_000,
    retry: false,
  });
}

export function useMe() {
  return useQuery({
    queryKey: qk.me,
    queryFn: async () => {
      try {
        return (await api.auth.me()).data.user;
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    staleTime: 60_000,
    retry: false,
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.auth.logout(),
    onSuccess: () => {
      queryClient.setQueryData(qk.me, null);
      queryClient.removeQueries({ queryKey: ["admin"] });
      queryClient.removeQueries({ queryKey: qk.account });
      void queryClient.invalidateQueries({ queryKey: qk.authStatus });
    },
  });
}

export function useDevLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (role: "admin" | "member" = "admin") => api.auth.devLogin(role),
    onSuccess: ({ data }) => {
      queryClient.setQueryData(qk.me, data.user);
      queryClient.removeQueries({ queryKey: qk.account });
      void queryClient.invalidateQueries({ queryKey: qk.authStatus });
      void queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
  });
}

export function useAccount() {
  return useQuery({
    queryKey: qk.account,
    queryFn: async () => (await api.account.get()).data,
    retry: false,
    staleTime: 30_000,
  });
}

export function useUpdateAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AccountUpdateInput) => api.account.update(input),
    onSuccess: ({ data }) => {
      queryClient.setQueryData(qk.account, data);
      queryClient.setQueryData(qk.me, data.account);
    },
  });
}

export function useUploadAvatar() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => api.account.uploadAvatar(file),
    onSuccess: ({ data }) => {
      queryClient.setQueryData<{ account: typeof data.account; providers: unknown[] } | undefined>(
        qk.account,
        (previous) => (previous ? { ...previous, account: data.account } : previous),
      );
      queryClient.setQueryData(qk.me, data.account);
    },
  });
}

export function useUnlinkProvider() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (provider: string) => api.account.unlinkProvider(provider),
    onSuccess: ({ data }) => {
      queryClient.setQueryData(qk.account, data);
      queryClient.setQueryData(qk.me, data.account);
    },
  });
}

// ── setup & admin providers ────────────────────────────────────────────────
export function useSetupStatus() {
  return useQuery({
    queryKey: qk.setup,
    queryFn: async () => (await api.setup.status()).data,
    staleTime: 15_000,
    retry: false,
  });
}

export function useStartSetupSession() {
  return useMutation({
    mutationFn: (token?: string) => api.setup.session(token),
  });
}

export function useSaveSetupProvider() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ProviderConfigInput) => api.setup.saveProvider(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: qk.setup });
    },
  });
}

export function useAdminAuthProviders() {
  return useQuery({
    queryKey: qk.adminAuthProviders,
    queryFn: async () => (await api.admin.authProviders()).data,
  });
}

export function useSaveAdminAuthProvider() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ProviderConfigInput) => api.admin.saveAuthProvider(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: qk.adminAuthProviders });
      void queryClient.invalidateQueries({ queryKey: qk.authStatus });
    },
  });
}

// ── comments & guestbook ───────────────────────────────────────────────────
export function useComments(slug: string | undefined, page: number) {
  return useQuery({
    queryKey: qk.comments(slug ?? "", page),
    queryFn: () => api.comments(slug!, page),
    enabled: Boolean(slug),
    placeholderData: keepPreviousData,
  });
}

export function useGuestbook(page: number) {
  return useQuery({
    queryKey: qk.guestbook(page),
    queryFn: () => api.guestbook.list(page),
    placeholderData: keepPreviousData,
  });
}

function invalidateCommentSurfaces(queryClient: ReturnType<typeof useQueryClient>): void {
  void queryClient.invalidateQueries({ queryKey: ["comments"] });
  void queryClient.invalidateQueries({ queryKey: ["guestbook"] });
  void queryClient.invalidateQueries({ queryKey: ["post"] });
  void queryClient.invalidateQueries({ queryKey: qk.adminComments({}) });
  void queryClient.invalidateQueries({ queryKey: ["admin", "comments"] });
  void queryClient.invalidateQueries({ queryKey: qk.adminStats });
}

export function useSubmitComment(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { content: string; parentId?: number }) =>
      api.submitComment(slug, input),
    onSuccess: () => invalidateCommentSurfaces(queryClient),
  });
}

export function useReplyComment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, content }: { id: number; content: string }) =>
      api.replyComment(id, { content }),
    onSuccess: () => invalidateCommentSurfaces(queryClient),
  });
}

export function useLikeComment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.likeComment(id),
    onSuccess: () => invalidateCommentSurfaces(queryClient),
  });
}

export function useDeleteOwnComment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.deleteComment(id),
    onSuccess: () => invalidateCommentSurfaces(queryClient),
  });
}

export function useCreateGuestbookMessage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { content: string }) => api.guestbook.create(input),
    onSuccess: () => invalidateCommentSurfaces(queryClient),
  });
}

export function usePoll(key: string | undefined, viewerId: number | null) {
  return useQuery({
    queryKey: qk.poll(key ?? "", viewerId),
    queryFn: async () => (await api.poll.get(key!)).data,
    enabled: Boolean(key),
    retry: false,
    staleTime: 15_000,
  });
}

export function useVotePoll(key: string, viewerId: number | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (optionKeys: string[]) => api.poll.vote(key, optionKeys),
    onSuccess: ({ data }) => {
      queryClient.setQueryData<PollView>(qk.poll(key, viewerId), data);
      void queryClient.invalidateQueries({ queryKey: ["poll", key] });
    },
  });
}

export function useLike(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.like(slug),
    onSuccess: ({ data }) => {
      queryClient.setQueryData<PostDetail | undefined>(qk.post(slug), (previous) =>
        previous ? { ...previous, liked: data.liked, likes: data.likes } : previous,
      );
      void queryClient.invalidateQueries({ queryKey: ["posts"] });
    },
  });
}

// ── admin posts/tags/settings ──────────────────────────────────────────────
function invalidateAdminContent(queryClient: ReturnType<typeof useQueryClient>): void {
  void queryClient.invalidateQueries({ queryKey: ["admin", "posts"] });
  void queryClient.invalidateQueries({ queryKey: ["posts"] });
  void queryClient.invalidateQueries({ queryKey: qk.adminStats });
  void queryClient.invalidateQueries({ queryKey: qk.tags });
  void queryClient.invalidateQueries({ queryKey: qk.archive });
  void queryClient.invalidateQueries({ queryKey: ["post"] });
  void queryClient.invalidateQueries({ queryKey: qk.site });
}

export function useAdminPosts(params: AdminPostListParams = {}) {
  return useQuery({
    queryKey: qk.adminPosts(params),
    queryFn: () => api.admin.posts(params),
    placeholderData: keepPreviousData,
  });
}

export function useAdminPost(id: number | undefined) {
  return useQuery({
    queryKey: qk.adminPost(id ?? 0),
    queryFn: () => api.admin.post(id!),
    enabled: Boolean(id),
  });
}

export function useCreatePost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: PostInput) => api.admin.createPost(input),
    onSuccess: ({ data }) => {
      queryClient.setQueryData(qk.adminPost(data.id), { data });
      invalidateAdminContent(queryClient);
    },
  });
}

export function useUpdatePost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: number; input: PostInput }) => api.admin.updatePost(id, input),
    onSuccess: ({ data }) => {
      queryClient.setQueryData(qk.adminPost(data.id), { data });
      queryClient.setQueryData(qk.post(data.slug), (previous: PostDetail | undefined) =>
        previous ? { ...previous, ...data } : previous,
      );
      invalidateAdminContent(queryClient);
    },
  });
}

export function useSetPostStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: number; status: PostStatus }) =>
      api.admin.setPostStatus(id, status),
    onSuccess: ({ data }) => {
      queryClient.setQueryData(qk.adminPost(data.id), { data });
      invalidateAdminContent(queryClient);
    },
  });
}

export function useDeletePost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.admin.deletePost(id),
    onSuccess: () => {
      invalidateAdminContent(queryClient);
    },
  });
}

export function useAdminStats() {
  return useQuery({
    queryKey: qk.adminStats,
    queryFn: async () => (await api.admin.stats()).data,
    staleTime: 30_000,
  });
}

export function useAdminComments(params: AdminCommentListParams = {}) {
  return useQuery({
    queryKey: qk.adminComments(params),
    queryFn: () => api.admin.comments(params),
    placeholderData: keepPreviousData,
  });
}

export function useModerateComment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: number; status: CommentStatus }) =>
      api.admin.setCommentStatus(id, status),
    onSuccess: () => invalidateCommentSurfaces(queryClient),
  });
}

export function useAdminReplyComment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, content }: { id: number; content: string }) =>
      api.admin.replyComment(id, content),
    onSuccess: () => invalidateCommentSurfaces(queryClient),
  });
}

export function useDeleteComment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.admin.deleteComment(id),
    onSuccess: () => invalidateCommentSurfaces(queryClient),
  });
}

export function useAdminTags() {
  return useQuery({
    queryKey: qk.adminTags,
    queryFn: async () => (await api.admin.tags()).data,
  });
}

export function useCreateTag() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => api.admin.createTag(name),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: qk.adminTags });
      void queryClient.invalidateQueries({ queryKey: qk.tags });
    },
  });
}

export function useRenameTag() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name }: { id: number; name: string }) => api.admin.renameTag(id, name),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: qk.adminTags });
      void queryClient.invalidateQueries({ queryKey: qk.tags });
      void queryClient.invalidateQueries({ queryKey: ["posts"] });
      void queryClient.invalidateQueries({ queryKey: ["post"] });
    },
  });
}

export function useDeleteTag() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.admin.deleteTag(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: qk.adminTags });
      void queryClient.invalidateQueries({ queryKey: qk.tags });
    },
  });
}

export function useAdminSettings() {
  return useQuery({
    queryKey: qk.adminSettings,
    queryFn: async () => (await api.admin.settings()).data,
  });
}

export function useUpdateSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (settings: SiteSettings) => api.admin.updateSettings(settings),
    onSuccess: ({ data }) => {
      queryClient.setQueryData(qk.adminSettings, data);
      queryClient.setQueryData(qk.site, (previous: { settings: SiteSettings; stats: unknown } | undefined) =>
        previous ? { ...previous, settings: data } : previous,
      );
      void queryClient.invalidateQueries({ queryKey: qk.site });
    },
  });
}

export function useUploadImage() {
  return useMutation({
    mutationFn: (file: File) => api.admin.upload(file),
  });
}

export type { CommentTargetType };
