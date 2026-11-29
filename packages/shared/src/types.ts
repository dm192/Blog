/**
 * Shared domain types for the public API and the admin API.
 * The server and the web client both import from `@malsa/shared`, so a change
 * here shows up as a type error on both sides.
 */

export type PostStatus = "draft" | "published";
export type CommentStatus = "pending" | "approved" | "rejected";
export type PostSort = "latest" | "oldest" | "popular";

export const COVER_TONES = [
  "aurora",
  "orchid",
  "rose",
  "iris",
  "mist",
  "ember",
  "noir",
] as const;

export type CoverTone = (typeof COVER_TONES)[number];

export interface Tag {
  id: number;
  name: string;
  slug: string;
}

export interface TagWithCount extends Tag {
  count: number;
}

export interface PostNeighbor {
  slug: string;
  title: string;
}

export interface PostSummary {
  id: number;
  slug: string;
  title: string;
  summary: string;
  coverUrl: string;
  coverTone: CoverTone;
  status: PostStatus;
  featured: boolean;
  wordCount: number;
  readingMinutes: number;
  views: number;
  likes: number;
  commentCount: number;
  tags: Tag[];
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
}

export interface PostDetail extends PostSummary {
  /** Raw Markdown. Rendered on the client by react-markdown. */
  content: string;
  /** Whether the current visitor has already liked this post. */
  liked: boolean;
  prev: PostNeighbor | null;
  next: PostNeighbor | null;
}

export const OAUTH_PROVIDERS = ["google", "github", "microsoft", "apple", "x"] as const;

export type OAuthProvider = (typeof OAUTH_PROVIDERS)[number];

export type AccountRole = "admin" | "member";

export interface AccountProfile {
  id: number;
  displayName: string;
  avatarUrl: string;
  bio: string;
  role: AccountRole;
  createdAt: string;
}

export interface LinkedProvider {
  provider: OAuthProvider;
  connectedAt: string;
  email: string | null;
  username: string | null;
}

export interface OAuthProviderInfo {
  id: OAuthProvider;
  label: string;
  configured: boolean;
  enabled: boolean;
}

export interface AuthStatus {
  initialized: boolean;
  needsSetup: boolean;
  setupLocal: boolean;
  setupTokenRequired: boolean;
  devLoginEnabled: boolean;
  providers: OAuthProviderInfo[];
}

export interface SetupProviderField {
  key: string;
  label: string;
  placeholder: string;
  hint: string;
  secret: boolean;
  textarea: boolean;
  required: boolean;
}

export interface SetupProviderDefinition {
  id: OAuthProvider;
  label: string;
  hint: string;
  fields: SetupProviderField[];
}

export interface SetupStatus {
  needsSetup: boolean;
  initialized: boolean;
  local: boolean;
  tokenRequired: boolean;
  access: boolean;
  devLoginEnabled: boolean;
  providers: OAuthProviderInfo[];
  definitions: SetupProviderDefinition[];
}

export interface AdminAuthProvider extends OAuthProviderInfo {
  clientId: string;
  tenant: string;
  teamId: string;
  keyId: string;
  hasSecret: boolean;
  hasPrivateKey: boolean;
}

export interface AdminProviderFieldDefinition {
  key: string;
  label: string;
  placeholder?: string;
  hint?: string;
  secret?: boolean;
  textarea?: boolean;
  required?: boolean;
}

export interface AdminProviderDefinition {
  id: OAuthProvider;
  label: string;
  hint: string;
  fields: AdminProviderFieldDefinition[];
}

export interface AdminAuthProvidersPayload {
  providers: AdminAuthProvider[];
  definitions: AdminProviderDefinition[];
  publicOrigin: string;
}

export interface AccountPayload {
  account: AccountProfile;
  providers: LinkedProvider[];
}

export interface AccountUpdateInput {
  displayName: string;
  bio: string;
  avatarUrl: string;
}

export interface OAuthProfile {
  provider: OAuthProvider;
  subject: string;
  email: string | null;
  emailVerified: boolean;
  name: string;
  username: string | null;
  avatarUrl: string;
}

export interface PollOptionDefinition {
  key: string;
  label: string;
}

export interface PollDefinition {
  key: string;
  question: string;
  allowMultiple: boolean;
  options: PollOptionDefinition[];
}

export interface PollOptionView extends PollOptionDefinition {
  votes: number | null;
  percent: number | null;
  selected: boolean;
}

export interface PollView {
  key: string;
  question: string;
  allowMultiple: boolean;
  hasVoted: boolean;
  canVote: boolean;
  resultsVisible: boolean;
  totalVoters: number | null;
  options: PollOptionView[];
}

export interface PollVoteInput {
  optionKeys: string[];
}

export interface ParsedPollBlock {
  raw: string;
  start: number;
  end: number;
  definition: PollDefinition | null;
  error: string | null;
}

export interface CommentAuthor {
  id: number | null;
  displayName: string;
  avatarUrl: string;
  role: AccountRole | "guest";
  isAdmin: boolean;
}

export type CommentTargetType = "post" | "guestbook";

export interface CommentItem {
  id: number;
  parentId: number | null;
  targetType: CommentTargetType;
  content: string;
  createdAt: string;
  author: CommentAuthor;
  likeCount: number;
  liked: boolean;
  replies: CommentItem[];
}

export interface AdminComment extends Omit<CommentItem, "replies"> {
  email: string | null;
  status: CommentStatus;
  targetId: number;
  targetLabel: string;
  targetSlug: string;
  replies: CommentItem[];
}

export interface CommentLikeResult {
  liked: boolean;
  likeCount: number;
}

export interface CommentSubmitResult {
  id: number;
  status: CommentStatus;
  message: string;
  comment: CommentItem | null;
}

export interface SiteStats {
  posts: number;
  words: number;
  tags: number;
  likes: number;
  views: number;
}

export interface SiteSettings {
  siteTitle: string;
  siteTagline: string;
  siteDescription: string;
  brandLatin: string;
  brandSubtitle: string;
  introSubtitle: string;
  introKicker: string;
  authorName: string;
  authorBio: string;
  authorAvatarUrl: string;
  location: string;
  githubUrl: string;
  email: string;
  heroKicker: string;
  footerNote: string;
  commentAutoApprove: boolean;
  siteUrl: string;
}

export interface SitePayload {
  settings: SiteSettings;
  stats: SiteStats;
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface ListResponse<T> {
  data: T[];
  meta: PaginationMeta;
}

export interface ItemResponse<T> {
  data: T;
}

export interface ArchivePost {
  slug: string;
  title: string;
  publishedAt: string;
}

export interface ArchiveMonth {
  month: number;
  count: number;
  posts: ArchivePost[];
}

export interface ArchiveYear {
  year: number;
  count: number;
  months: ArchiveMonth[];
}

export interface AdminTotals {
  posts: number;
  drafts: number;
  comments: number;
  pendingComments: number;
  tags: number;
  views: number;
  likes: number;
}

export interface ViewTrendPoint {
  date: string;
  views: number;
}

export interface AdminStats {
  totals: AdminTotals;
  viewTrend: ViewTrendPoint[];
  recentComments: AdminComment[];
  pendingComments: number;
}

export type AuthUser = AccountProfile;

export interface LikeResult {
  liked: boolean;
  likes: number;
}

export interface ViewResult {
  views: number;
}

export interface UploadResult {
  url: string;
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    fields?: Record<string, string>;
  };
}

export interface PostInput {
  title: string;
  slug: string;
  summary: string;
  content: string;
  coverUrl: string;
  coverTone: CoverTone;
  tags: string[];
  featured: boolean;
  status: PostStatus;
}
