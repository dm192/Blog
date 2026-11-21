import {
  Button,
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
  toast,
} from "@deyloom/react";

function ShareIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M14 4h6v6M20 4l-8.5 8.5M10 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-4"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SharePopover({ title, slug }: { title: string; slug: string }) {
  const url = `${window.location.origin}/posts/${encodeURIComponent(slug)}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: "链接已复制", variant: "success" });
    } catch {
      toast({ title: "复制失败", description: "请从地址栏手动复制链接。", variant: "danger" });
    }
  };

  const systemShare = async () => {
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, url });
      } catch {
        /* the user cancelled */
      }
      return;
    }
    await copy();
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="soft" size="sm" startIcon={<ShareIcon />}>
          分享
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start">
        <PopoverHeader>
          <PopoverTitle>分享这篇文章</PopoverTitle>
          <PopoverClose />
        </PopoverHeader>
        <div className="share-actions">
          <button type="button" className="share-action" onClick={copy}>
            <span>复制链接</span>
            <span className="share-action__meta">{url.replace(/^https?:\/\//, "").slice(0, 32)}…</span>
          </button>
          <button type="button" className="share-action" onClick={systemShare}>
            <span>系统分享</span>
            <span className="share-action__meta">调用系统分享面板</span>
          </button>
          <a
            className="share-action"
            href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(title)}&url=${encodeURIComponent(url)}`}
            target="_blank"
            rel="noreferrer"
          >
            <span>分享到 X</span>
            <span className="share-action__meta">在新窗口打开</span>
          </a>
        </div>
      </PopoverContent>
    </Popover>
  );
}
