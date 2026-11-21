import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  SegmentedControl,
  toast,
} from "@deyloom/react";
import { DEFAULT_SITE_SETTINGS, type CommentItem } from "@malsa/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "../../lib/format";
import { useSite } from "../../lib/hooks";
import {
  formatShareDate,
  renderShareCard,
  type ShareCardData,
  type ShareCardFormat,
} from "../../lib/share-card";
import "../../styles/share-card.css";

type ShareAction = "download" | "copy" | "share";

function ImageShareIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="4" width="14" height="12" rx="2.5" stroke="currentColor" strokeWidth="1.7" />
      <path d="m6.5 12 2.8-3 2.4 2.6 1.8-1.9 2.4 2.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M18 15.5V21m0 0-2.2-2.2M18 21l2.2-2.2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 3.5v11m0 0 4-4m-4 4-4-4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4.5 16.5v2a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function CopyIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="8.5" y="8.5" width="11" height="11" rx="2.2" stroke="currentColor" strokeWidth="1.7" />
      <path d="M15.5 8.5V6.7a2.2 2.2 0 0 0-2.2-2.2H6.7a2.2 2.2 0 0 0-2.2 2.2v6.6a2.2 2.2 0 0 0 2.2 2.2h1.8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function SystemShareIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M14 4h6v6M20 4l-8.5 8.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("无法导出 PNG"));
    }, "image/png");
  });
}

function buildFileName(authorName: string): string {
  const slug =
    authorName
      .trim()
      .replace(/[^\p{L}\p{N}_-]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32) || "guestbook";
  return `malsa-reply-${slug}-${formatShareDate(new Date().toISOString())}.png`;
}

export interface ShareCardButtonProps {
  message: CommentItem;
  reply?: CommentItem | null;
  className?: string;
}

/** Small in-place trigger: opens the reply-card dialog with its own state. */
export function ShareCardButton({ message, reply, className }: ShareCardButtonProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="soft"
        size="sm"
        className={cn("share-card-button", className)}
        startIcon={<ImageShareIcon />}
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
      >
        生成回复卡
      </Button>
      <ShareCardDialog open={open} onOpenChange={setOpen} message={message} reply={reply} />
    </>
  );
}

export interface ShareCardDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  message: CommentItem;
  reply?: CommentItem | null;
}

/**
 * Guestbook reply share card: live canvas preview, portrait/landscape toggle,
 * PNG download, clipboard copy and system share (when the browser supports it).
 */
export function ShareCardDialog({ open, onOpenChange, message, reply }: ShareCardDialogProps) {
  const { data: site } = useSite();
  const settings = site?.settings ?? DEFAULT_SITE_SETTINGS;

  const [format, setFormat] = useState<ShareCardFormat>("portrait");
  const [rendering, setRendering] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<ShareAction | null>(null);
  const [canCopyImage, setCanCopyImage] = useState(false);
  const [canSystemShare, setCanSystemShare] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // Radix portals mount their children after the dialog's first commit, so the
  // effect below has to wait for the canvas node to actually attach.
  const [canvasReady, setCanvasReady] = useState(false);
  const attachCanvas = useCallback((node: HTMLCanvasElement | null) => {
    canvasRef.current = node;
    const ready = node !== null;
    setCanvasReady((current) => (current === ready ? current : ready));
  }, []);

  const cardData = useMemo<ShareCardData>(
    () => ({
      siteTitle: settings.siteTitle,
      brandLatin: settings.brandLatin,
      siteUrl: settings.siteUrl,
      message: {
        content: message.content,
        authorName: message.author.displayName,
        isAdmin: message.author.isAdmin,
        createdAt: message.createdAt,
      },
      reply: reply
        ? {
            content: reply.content,
            authorName: reply.author.displayName,
            isAdmin: reply.author.isAdmin,
            createdAt: reply.createdAt,
          }
        : null,
    }),
    [
      settings.siteTitle,
      settings.brandLatin,
      settings.siteUrl,
      message.content,
      message.author.displayName,
      message.author.isAdmin,
      message.createdAt,
      reply,
    ],
  );

  // Clipboard-image and file-share support can only be probed in the browser.
  useEffect(() => {
    if (typeof navigator === "undefined" || typeof window === "undefined") return;
    const clipboard = navigator.clipboard;
    setCanCopyImage(
      typeof ClipboardItem !== "undefined" &&
        typeof clipboard?.write === "function" &&
        typeof window.isSecureContext === "boolean" &&
        window.isSecureContext,
    );
    setCanSystemShare(
      typeof navigator.share === "function" && typeof navigator.canShare === "function",
    );
  }, []);

  // Draw the preview whenever the dialog opens, the format or the content changes.
  useEffect(() => {
    if (!open || !canvasReady) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    setRendering(true);
    setRenderError(null);

    const paint = async () => {
      try {
        // Wait for the site's web fonts first so the canvas measures real glyphs.
        if (typeof document !== "undefined" && document.fonts?.ready) {
          await document.fonts.ready;
        }
        if (cancelled) return;
        await renderShareCard(canvas, cardData, format);
        if (!cancelled) setRendering(false);
      } catch (error) {
        if (cancelled) return;
        setRendering(false);
        setRenderError(error instanceof Error ? error.message : "图片生成失败");
      }
    };

    void paint();
    return () => {
      cancelled = true;
    };
  }, [open, format, cardData, canvasReady]);

  const downloadPng = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas || rendering) return;
    setPendingAction("download");
    try {
      const blob = await canvasToBlob(canvas);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = buildFileName(message.author.displayName);
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast({ title: "已下载 PNG", variant: "success" });
    } catch {
      toast({
        title: "下载失败",
        description: "浏览器未能导出图片，请稍后再试。",
        variant: "danger",
      });
    } finally {
      setPendingAction(null);
    }
  }, [rendering, message.author.displayName]);

  const copyImage = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas || rendering || !canCopyImage) return;
    setPendingAction("copy");
    try {
      const blob = await canvasToBlob(canvas);
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      toast({
        title: "图片已复制",
        description: "可以直接粘贴到聊天窗口。",
        variant: "success",
      });
    } catch {
      toast({
        title: "复制失败",
        description: "浏览器可能不允许写入剪贴板。",
        variant: "danger",
      });
    } finally {
      setPendingAction(null);
    }
  }, [rendering, canCopyImage]);

  const systemShare = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas || rendering || !canSystemShare) return;
    setPendingAction("share");
    try {
      const blob = await canvasToBlob(canvas);
      const file = new File([blob], buildFileName(message.author.displayName), {
        type: "image/png",
      });
      if (navigator.canShare && !navigator.canShare({ files: [file] })) {
        toast({
          title: "当前环境不支持分享图片",
          description: "可以改用「下载 PNG」。",
          variant: "danger",
        });
        return;
      }
      await navigator.share({
        files: [file],
        title: "留言回复卡",
        text: `${message.author.displayName || "访客"}的留言回复卡`,
      });
    } catch (error) {
      // A user-cancelled share sheet is not an error worth surfacing.
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        toast({
          title: "系统分享未完成",
          description: "分享被取消或当前环境不可用。",
          variant: "danger",
        });
      }
    } finally {
      setPendingAction(null);
    }
  }, [rendering, canSystemShare, message.author.displayName]);

  const replyHint = reply
    ? `回复卡包含这条留言与 ${reply.author.displayName || "管理员"} 的最新回复。`
    : "回复卡包含这条留言；暂时没有回复时会显示等待回复的状态。";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="share-dialog" size="lg" closeLabel="关闭">
        <div className="share-dialog__head">
          <DialogTitle>生成回复卡</DialogTitle>
          <DialogDescription>
            把留言和回复绘制成一张图片，可保存、复制或调用系统分享。
          </DialogDescription>
        </div>

        <div className="share-dialog__preview" data-format={format}>
          <canvas
            ref={attachCanvas}
            role="img"
            aria-label={`${message.author.displayName || "访客"}的留言回复卡预览`}
          />
          {rendering ? (
            <span className="share-dialog__rendering" role="status">
              正在绘制卡片…
            </span>
          ) : null}
          {renderError ? (
            <p className="share-dialog__error" role="alert">
              {renderError}
            </p>
          ) : null}
        </div>

        <div className="share-dialog__toolbar">
          <div className="share-dialog__formats">
            <SegmentedControl
              aria-label="卡片比例"
              size="sm"
              items={[
                { value: "portrait", label: "竖版" },
                { value: "landscape", label: "横版" },
              ]}
              value={format}
              onValueChange={(value) =>
                setFormat(value === "landscape" ? "landscape" : "portrait")
              }
            />
            <span className="share-dialog__dimensions" aria-hidden="true">
              {format === "portrait" ? "PORTRAIT 1080×1440" : "LANDSCAPE 1200×630"}
            </span>
          </div>

          <div className="share-dialog__actions">
            <Button
              type="button"
              variant="soft"
              size="sm"
              startIcon={<DownloadIcon />}
              onClick={() => void downloadPng()}
              loading={pendingAction === "download"}
              disabled={rendering || Boolean(renderError)}
            >
              下载 PNG
            </Button>
            <Button
              type="button"
              variant="soft"
              size="sm"
              startIcon={<CopyIcon />}
              onClick={() => void copyImage()}
              loading={pendingAction === "copy"}
              disabled={rendering || Boolean(renderError) || !canCopyImage}
              title={canCopyImage ? undefined : "当前浏览器不支持复制图片"}
            >
              复制图片
            </Button>
            <Button
              type="button"
              variant="soft"
              size="sm"
              startIcon={<SystemShareIcon />}
              onClick={() => void systemShare()}
              loading={pendingAction === "share"}
              disabled={rendering || Boolean(renderError) || !canSystemShare}
              title={canSystemShare ? undefined : "当前浏览器不支持系统分享图片"}
            >
              系统分享
            </Button>
          </div>
        </div>

        <p className="share-dialog__hint">{replyHint}</p>
        {!canCopyImage || !canSystemShare ? (
          <p className="share-dialog__hint share-dialog__hint--muted">
            {!canCopyImage && !canSystemShare
              ? "当前浏览器不支持复制图片与系统分享，可先下载 PNG。"
              : !canCopyImage
                ? "当前浏览器不支持复制图片，可下载 PNG 后发送。"
                : "当前浏览器不支持系统分享，可下载 PNG 或复制图片。"}
          </p>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
