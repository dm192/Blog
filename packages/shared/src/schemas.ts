import { z } from "zod";
import { COVER_TONES, OAUTH_PROVIDERS } from "./types.js";
import { isHttpUrl, isValidEmail } from "./utils.js";

const httpUrl = (label: string) =>
  z
    .string()
    .trim()
    .max(600)
    .refine((value) => value === "" || isHttpUrl(value), `${label}需为 http(s) 链接`);

const localOrHttpImage = (label: string) =>
  z
    .string()
    .trim()
    .max(600)
    .refine(
      (value) => value === "" || isHttpUrl(value) || value.startsWith("/uploads/"),
      `${label}需为 http(s) 链接或站内上传路径`,
    );

export const postStatusSchema = z.enum(["draft", "published"]);
export const commentStatusSchema = z.enum(["pending", "approved", "rejected"]);
export const coverToneSchema = z.enum(COVER_TONES);
export const postSortSchema = z.enum(["latest", "oldest", "popular"]);

export const postInputSchema = z.object({
  title: z.string().trim().min(1, "标题不能为空").max(120, "标题最多 120 个字符"),
  slug: z.string().trim().max(96, "slug 最多 96 个字符").default(""),
  summary: z.string().trim().max(300, "摘要最多 300 个字符").default(""),
  content: z.string().max(200_000, "正文过长").default(""),
  coverUrl: localOrHttpImage("封面地址").default(""),
  coverTone: coverToneSchema.default("aurora"),
  tags: z.array(z.string().trim().min(1).max(24)).max(8, "最多 8 个标签").default([]),
  featured: z.boolean().default(false),
  status: postStatusSchema.default("draft"),
});

export type PostInputPayload = z.infer<typeof postInputSchema>;

export const commentInputSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, "评论不能为空")
    .max(2000, "评论最多 2000 个字符"),
  parentId: z.coerce.number().int().positive().optional(),
  /** Hidden anti-spam field: real humans never fill this in. */
  honeypot: z.string().max(200).default(""),
});

const pollKeyPattern = /^p_[a-z0-9]{8,32}$/;
const pollOptionKeyPattern = /^o_[a-z0-9]{6,32}$/;

export const pollOptionSchema = z.object({
  key: z
    .string()
    .trim()
    .regex(pollOptionKeyPattern, "选项 key 格式不正确"),
  label: z.string().trim().min(1, "选项不能为空").max(80, "选项最多 80 个字符"),
});

export const pollDefinitionSchema = z
  .object({
    key: z.string().trim().regex(pollKeyPattern, "投票 key 格式不正确"),
    question: z.string().trim().min(1, "投票问题不能为空").max(160, "投票问题最多 160 个字符"),
    allowMultiple: z.boolean().default(false),
    options: z
      .array(pollOptionSchema)
      .min(2, "至少需要 2 个选项")
      .max(8, "最多 8 个选项"),
  })
  .superRefine((poll, ctx) => {
    const seenKeys = new Set<string>();
    const seenLabels = new Set<string>();
    for (const [index, option] of poll.options.entries()) {
      if (seenKeys.has(option.key)) {
        ctx.addIssue({
          code: "custom",
          path: ["options", index, "key"],
          message: "选项 key 不能重复",
        });
      }
      seenKeys.add(option.key);
      const normalized = option.label.toLocaleLowerCase();
      if (seenLabels.has(normalized)) {
        ctx.addIssue({
          code: "custom",
          path: ["options", index, "label"],
          message: "选项文案不能重复",
        });
      }
      seenLabels.add(normalized);
    }
  });

export type PollDefinitionPayload = z.infer<typeof pollDefinitionSchema>;

export const pollVoteInputSchema = z.object({
  optionKeys: z
    .array(z.string().trim().regex(pollOptionKeyPattern, "选项 key 格式不正确"))
    .min(1, "请至少选择一个选项")
    .max(8, "选项数量不正确"),
});

export const accountUpdateSchema = z.object({
  displayName: z.string().trim().min(1, "昵称不能为空").max(40, "昵称最多 40 个字符"),
  bio: z.string().trim().max(200, "简介最多 200 个字符").default(""),
  avatarUrl: localOrHttpImage("头像地址").default(""),
});

export const oauthProviderSchema = z.enum(OAUTH_PROVIDERS);

export const providerConfigInputSchema = z.object({
  provider: oauthProviderSchema,
  enabled: z.boolean().default(true),
  clientId: z.string().trim().max(300).default(""),
  clientSecret: z.string().max(4000).optional().default(""),
  tenant: z.string().trim().max(80).optional().default(""),
  teamId: z.string().trim().max(80).optional().default(""),
  keyId: z.string().trim().max(80).optional().default(""),
  privateKey: z.string().max(8000).optional().default(""),
  servicesId: z.string().trim().max(300).optional().default(""),
});

export type ProviderConfigInput = z.infer<typeof providerConfigInputSchema>;

export const setupTokenSchema = z.object({
  token: z.string().trim().max(300).optional().default(""),
});

export type CommentInputPayload = z.infer<typeof commentInputSchema>;

export const tagInputSchema = z.object({
  name: z.string().trim().min(1, "标签名不能为空").max(24, "标签名最多 24 个字符"),
  slug: z.string().trim().max(96).default(""),
});

export type TagInputPayload = z.infer<typeof tagInputSchema>;

export const siteSettingsSchema = z.object({
  siteTitle: z.string().trim().min(1, "站点标题不能为空").max(60),
  siteTagline: z.string().trim().max(120, "副标题最多 120 个字符"),
  siteDescription: z.string().trim().max(200, "站点描述最多 200 个字符"),
  brandLatin: z.string().trim().min(1, "拉丁品牌字不能为空").max(24),
  brandSubtitle: z.string().trim().max(40, "品牌副标最多 40 个字符"),
  introSubtitle: z.string().trim().max(80, "开场副标题最多 80 个字符"),
  introKicker: z.string().trim().max(60, "开场状态行最多 60 个字符"),
  authorName: z.string().trim().min(1, "作者名不能为空").max(40),
  authorBio: z.string().trim().max(300, "简介最多 300 个字符"),
  authorAvatarUrl: localOrHttpImage("头像地址"),
  location: z.string().trim().max(80),
  githubUrl: httpUrl("GitHub 地址"),
  email: z
    .string()
    .trim()
    .max(120)
    .refine((value) => value === "" || isValidEmail(value), "邮箱格式不正确"),
  heroKicker: z.string().trim().max(80),
  footerNote: z.string().trim().max(160),
  commentAutoApprove: z.boolean(),
  siteUrl: httpUrl("站点地址"),
});

export type SiteSettingsPayload = z.infer<typeof siteSettingsSchema>;

