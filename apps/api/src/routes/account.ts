import { accountUpdateSchema } from "@malsa/shared";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { badRequest, forbidden, notFound, parseWith, payloadTooLarge } from "../http.js";
import { PROVIDER_DEFINITIONS, isOAuthProvider } from "../oauth/providers.js";
import { saveUploadedImage } from "../uploads.js";
import type { RouteContext } from "./context.js";
import { requireUser } from "./guards.js";

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

export async function registerAccountRoutes(
  app: FastifyInstance,
  ctx: RouteContext,
): Promise<void> {
  app.get("/api/account", { preHandler: requireUser }, async (request) => {
    const user = request.user!;
    return {
      data: {
        account: user,
        providers: ctx.store.listLinkedProviders(user.id),
      },
    };
  });

  app.put(
    "/api/account",
    { preHandler: requireUser },
    async (request: FastifyRequest<{ Body: unknown }>) => {
      const user = request.user!;
      const input = parseWith(accountUpdateSchema, request.body);
      const account = ctx.store.updateAccountProfile(user.id, input);
      if (!account) throw notFound("账户不存在");
      return {
        data: {
          account,
          providers: ctx.store.listLinkedProviders(user.id),
        },
      };
    },
  );

  app.post(
    "/api/account/avatar",
    { preHandler: requireUser },
    async (request) => {
      const user = request.user!;
      const part = await request.file();
      if (!part) throw badRequest("请选择一张图片");
      const buffer = await part.toBuffer();
      if (buffer.length > MAX_AVATAR_BYTES) throw payloadTooLarge("头像不能超过 2MB");
      const saved = await saveUploadedImage({
        buffer,
        uploadDir: ctx.config.uploadDir,
      });
      const account = ctx.store.updateAccountProfile(user.id, {
        displayName: user.displayName,
        bio: user.bio,
        avatarUrl: saved.url,
      });
      return { data: { url: saved.url, account } };
    },
  );

  app.delete<{ Params: { provider: string } }>(
    "/api/account/providers/:provider",
    { preHandler: requireUser },
    async (request) => {
      const user = request.user!;
      const provider = request.params.provider;
      if (!isOAuthProvider(provider)) throw notFound("不支持的登录方式");
      if (ctx.store.countLinkedProviders(user.id) <= 1) {
        throw forbidden("至少要保留一种登录方式");
      }
      const removed = ctx.store.unlinkOAuthAccount(user.id, provider);
      if (!removed) throw notFound("尚未绑定该登录方式");
      return {
        data: {
          account: user,
          providers: ctx.store.listLinkedProviders(user.id),
          label: PROVIDER_DEFINITIONS[provider].label,
        },
      };
    },
  );
}
