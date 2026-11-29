import {
  Dialog,
  DialogContent,
  DialogTitle,
  DeyloomIcons,
  toast,
} from "@deyloom/react";
import {
  Children,
  createContext,
  isValidElement,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import rehypeSlug from "rehype-slug";
import remarkGfm from "remark-gfm";
import { CinematicLink } from "../../cinematic/CinematicLink";
import { cn } from "../../lib/format";
import { PollEmbed } from "./PollEmbed";

const PollPreviewContext = createContext(false);

function CopyIcon({ done }: { done: boolean }) {
  if (done) return <DeyloomIcons.CheckIcon />;
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="9" y="9" width="11" height="11" rx="2.5" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M15 5.5V5A2.5 2.5 0 0 0 12.5 2.5H5A2.5 2.5 0 0 0 2.5 5v7.5A2.5 2.5 0 0 0 5 15h.5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

function languageOf(node: ReactNode): string {
  if (!isValidElement(node)) return "text";
  const className = (node.props as { className?: string }).className ?? "";
  const match = /language-([\w-]+)/.exec(className);
  return match?.[1] ?? "text";
}

function CodeBlock({ children }: { children?: ReactNode }) {
  const preRef = useRef<HTMLPreElement>(null);
  const [copied, setCopied] = useState(false);
  const language = languageOf(Children.toArray(children)[0]);

  const copy = async () => {
    const text = preRef.current?.innerText ?? "";
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
      toast({ title: "代码已复制", variant: "success" });
    } catch {
      toast({ title: "复制失败", description: "请手动选择代码内容。", variant: "danger" });
    }
  };

  return (
    <div className="code-block">
      <div className="code-block__bar">
        <span className="code-block__lang">{language}</span>
        <button type="button" className="code-block__copy" onClick={copy} aria-label="复制代码">
          <CopyIcon done={copied} />
          <span>{copied ? "已复制" : "复制"}</span>
        </button>
      </div>
      <pre ref={preRef}>{children}</pre>
    </div>
  );
}

function sourceText(node: ReactNode): string {
  if (!isValidElement(node)) return "";
  const children = (node.props as { children?: ReactNode }).children;
  if (Array.isArray(children)) return children.map(String).join("");
  return typeof children === "string" ? children : String(children ?? "");
}

function PollAwarePre({ children }: { children?: ReactNode }) {
  const preview = useContext(PollPreviewContext);
  const first = Children.toArray(children)[0];
  if (languageOf(first) === "poll") {
    return <PollEmbed source={sourceText(first)} preview={preview} />;
  }
  return <CodeBlock>{children}</CodeBlock>;
}

function ZoomImage({ src, alt }: { src?: string; alt?: string }) {
  const [open, setOpen] = useState(false);
  if (!src) return null;
  return (
    <>
      <figure className="prose__figure">
        <button type="button" className="prose__image-button" onClick={() => setOpen(true)}>
          <img src={src} alt={alt ?? ""} loading="lazy" decoding="async" />
        </button>
        {alt ? <figcaption>{alt}</figcaption> : null}
      </figure>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent size="lg" className="image-lightbox">
          <DialogTitle className="dl-visually-hidden">{alt || "图片预览"}</DialogTitle>
          <img src={src} alt={alt ?? ""} />
        </DialogContent>
      </Dialog>
    </>
  );
}

const components: Components = {
  h2: ({ id, children }) => (
    <h2 id={id} className="prose__heading prose__heading--2">
      {children}
      {id ? <a className="prose__anchor" href={`#${id}`} aria-label="该标题的锚点链接" /> : null}
    </h2>
  ),
  h3: ({ id, children }) => (
    <h3 id={id} className="prose__heading prose__heading--3">
      {children}
      {id ? <a className="prose__anchor" href={`#${id}`} aria-label="该标题的锚点链接" /> : null}
    </h3>
  ),
  a: ({ href, children }) => {
    const value = href ?? "";
    if (value.startsWith("/")) return <CinematicLink to={value}>{children}</CinematicLink>;
    if (value.startsWith("#")) return <a href={value}>{children}</a>;
    return (
      <a href={value} target="_blank" rel="noreferrer noopener">
        {children}
      </a>
    );
  },
  img: ({ src, alt }) => <ZoomImage src={typeof src === "string" ? src : undefined} alt={alt} />,
  pre: ({ children }) => <PollAwarePre>{children}</PollAwarePre>,
  table: ({ children }) => (
    <div className="prose__table-wrap">
      <table>{children}</table>
    </div>
  ),
  input: ({ type, checked, disabled }) => (
    <input type={type} checked={checked} disabled={disabled ?? true} readOnly tabIndex={-1} />
  ),
};

interface MarkdownProps {
  content: string;
  className?: string;
  /** Disable actual voting when rendering an admin editor preview. */
  pollPreview?: boolean;
}

export function Markdown({ content, className, pollPreview = false }: MarkdownProps) {
  return (
    <PollPreviewContext.Provider value={pollPreview}>
      <div className={cn("prose", className)}>
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          rehypePlugins={[rehypeSlug, [rehypeHighlight, { detect: false, ignoreMissing: true }]]}
          components={components}
        >
          {content}
        </ReactMarkdown>
      </div>
    </PollPreviewContext.Provider>
  );
}
