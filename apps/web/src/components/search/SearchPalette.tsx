import {
  Dialog,
  DialogContent,
  DialogTitle,
  DeyloomIcons,
  ScrollArea,
} from "@deyloom/react";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useCinematicNavigate } from "../../cinematic/CinematicLink";
import { api } from "../../lib/api";
import { cn, formatDate } from "../../lib/format";
import { useDebouncedValue, useTags } from "../../lib/hooks";
import { PostCover } from "../ui/PostCover";

interface SearchPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function SearchPalette({ open, onOpenChange }: SearchPaletteProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const debounced = useDebouncedValue(query, 220);
  const navigate = useCinematicNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const { data: tags } = useTags();

  const { data, isFetching } = useQuery({
    queryKey: ["search", debounced],
    queryFn: () => api.posts({ q: debounced, pageSize: 6 }),
    enabled: open && debounced.trim().length > 0,
    staleTime: 30_000,
  });
  const results = data?.data ?? [];

  useEffect(() => {
    setActiveIndex(0);
  }, [debounced, open]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onOpenChange]);

  const openPost = (slug: string) => {
    onOpenChange(false);
    navigate(`/posts/${encodeURIComponent(slug)}`);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => Math.min(index + 1, Math.max(0, results.length - 1)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter") {
      const post = results[activeIndex];
      if (post) {
        event.preventDefault();
        openPost(post.slug);
      }
    }
  };

  const showingResults = debounced.trim().length > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg" showCloseButton={false} className="search-panel">
        <DialogTitle className="dl-visually-hidden">站内搜索</DialogTitle>
        <div className="search-field">
          <DeyloomIcons.SearchIcon />
          <input
            ref={inputRef}
            className="search-field__input"
            placeholder="搜索文章、标题或正文里的词…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleKeyDown}
            aria-label="搜索文章"
            autoComplete="off"
            spellCheck={false}
          />
          <kbd className="search-field__kbd">esc</kbd>
        </div>

        <div className="search-body">
          {!showingResults ? (
            <div className="search-idle">
              <p className="search-idle__hint">试试这些标签</p>
              <div className="search-tags">
                {(tags ?? []).slice(0, 8).map((tag) => (
                  <button
                    key={tag.id}
                    type="button"
                    className="search-tag"
                    onClick={() => setQuery(tag.name)}
                  >
                    {tag.name}
                    <span>{tag.count}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : isFetching && results.length === 0 ? (
            <div className="search-placeholder">正在翻找小窝里的文字…</div>
          ) : results.length === 0 ? (
            <div className="search-placeholder">
              没有找到和「{debounced.trim()}」相关的内容，换个词试试？
            </div>
          ) : (
            <ScrollArea maxHeight={380} label="搜索结果">
              <ul className="search-results" role="listbox" aria-label="搜索结果">
                {results.map((post, index) => (
                  <li key={post.id} role="option" aria-selected={index === activeIndex}>
                    <button
                      type="button"
                      className={cn("search-result", index === activeIndex && "is-active")}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => openPost(post.slug)}
                    >
                      <PostCover
                        tone={post.coverTone}
                        imageUrl={post.coverUrl || undefined}
                        variant="thumb"
                        className="search-result__cover"
                      />
                      <span className="search-result__body">
                        <span className="search-result__title">{post.title}</span>
                        <span className="search-result__meta">
                          {formatDate(post.publishedAt, "short")} · 约 {post.readingMinutes} 分钟阅读
                        </span>
                      </span>
                      <span className="search-result__arrow" aria-hidden>
                        <DeyloomIcons.ArrowRightIcon />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </ScrollArea>
          )}
        </div>

        <div className="search-footer">
          <span>↑↓ 选择</span>
          <span>↵ 打开</span>
          <span>esc 关闭</span>
          <span className="search-footer__brand">⌘K 随时开始搜索</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
