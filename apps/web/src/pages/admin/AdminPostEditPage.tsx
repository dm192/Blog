import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  Badge,
  Button,
  Card,
  DeyloomIcons,
  Field,
  Input,
  SegmentedControl,
  Switch,
  Textarea,
  toast,
} from "@deyloom/react";
import {
  COVER_TONES,
  countWords,
  serializePollDefinition,
  validatePollBlocks,
  type CoverTone,
  type ParsedPollBlock,
  type PollDefinition,
  type PostDetail,
  type PostInput,
  type PostStatus,
  type TagWithCount,
} from "@malsa/shared";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Markdown } from "../../components/post/Markdown";
import { PollComposerDialog } from "../../components/admin/PollComposerDialog";
import { PollManagerCard } from "../../components/admin/PollManagerCard";
import { PageLoader } from "../../components/ui/PageLoader";
import { PostCover } from "../../components/ui/PostCover";
import { ApiError } from "../../lib/api";
import { COVER_TONE_META, COVER_TONES_LIST } from "../../lib/cover";
import {
  adminDraftKey,
  readAdminDraft,
  serializeDraftForm,
  useAdminDraftBackup,
  type StoredAdminDraft,
} from "../../lib/admin-draft";
import { useUnsavedChanges } from "../../lib/use-unsaved-changes";
import { cn } from "../../lib/format";
import {
  useAdminPost,
  useAdminTags,
  useCreatePost,
  useUpdatePost,
  useUploadImage,
} from "../../lib/hooks";
import { usePageMeta } from "../../lib/meta";
import { ErrorState } from "../../components/ui/EmptyState";

interface FormState {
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

const EMPTY_FORM: FormState = {
  title: "",
  slug: "",
  summary: "",
  content: "",
  coverUrl: "",
  coverTone: "aurora",
  tags: [],
  featured: false,
  status: "draft",
};

function formatClock(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
}

function toForm(post: PostDetail): FormState {
  return {
    title: post.title,
    slug: post.slug,
    summary: post.summary,
    content: post.content,
    coverUrl: post.coverUrl,
    coverTone: post.coverTone,
    tags: post.tags.map((tag) => tag.name),
    featured: post.featured,
    status: post.status,
  };
}

function TagInput({
  value,
  onChange,
  suggestions,
}: {
  value: string[];
  onChange: (tags: string[]) => void;
  suggestions: TagWithCount[];
}) {
  const [input, setInput] = useState("");

  const add = (raw: string) => {
    const name = raw.trim();
    if (!name) return;
    if (value.includes(name)) {
      setInput("");
      return;
    }
    if (value.length >= 8) {
      toast({ title: "最多 8 个标签", variant: "danger" });
      return;
    }
    onChange([...value, name]);
    setInput("");
  };

  return (
    <div className="tag-input">
      <div className="tag-input__chips">
        {value.length === 0 ? <span className="tag-input__empty">还没有标签</span> : null}
        {value.map((tag) => (
          <span className="tag-chip tag-chip--sm tag-chip--static" key={tag}>
            {tag}
            <button
              type="button"
              className="tag-input__remove"
              aria-label={`移除标签 ${tag}`}
              onClick={() => onChange(value.filter((item) => item !== tag))}
            >
              <DeyloomIcons.XIcon />
            </button>
          </span>
        ))}
      </div>
      <div className="tag-input__row">
        <Input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="输入标签，Enter 添加"
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === ",") {
              event.preventDefault();
              add(input);
            }
          }}
          aria-label="添加标签"
        />
        <Button variant="soft" size="sm" onClick={() => add(input)}>
          添加
        </Button>
      </div>
      {suggestions.length > 0 ? (
        <div className="tag-input__suggestions">
          {suggestions
            .filter((tag) => !value.includes(tag.name))
            .slice(0, 6)
            .map((tag) => (
              <button
                type="button"
                key={tag.id}
                className="tag-input__suggestion"
                onClick={() => add(tag.name)}
              >
                # {tag.name}
              </button>
            ))}
        </div>
      ) : null}
    </div>
  );
}

function CoverPicker({
  tone,
  coverUrl,
  onTone,
  onUrl,
}: {
  tone: CoverTone;
  coverUrl: string;
  onTone: (tone: CoverTone) => void;
  onUrl: (url: string) => void;
}) {
  const upload = useUploadImage();
  const inputRef = useRef<HTMLInputElement>(null);

  const onFile = (file: File | undefined) => {
    if (!file) return;
    upload.mutate(file, {
      onSuccess: ({ data }) => {
        onUrl(data.url);
        toast({ title: "封面已上传", variant: "success" });
      },
      onError: (error) => {
        toast({
          title: "上传失败",
          description: error instanceof Error ? error.message : undefined,
          variant: "danger",
        });
      },
    });
  };

  return (
    <div className="cover-picker">
      <div className="cover-picker__preview">
        <PostCover tone={tone} imageUrl={coverUrl || undefined} variant="card" />
      </div>
      <div className="cover-picker__tones" role="radiogroup" aria-label="封面配色">
        {COVER_TONES.map((item) => (
          <button
            key={item}
            type="button"
            role="radio"
            aria-checked={item === tone}
            className={cn("cover-tone", item === tone && "is-active")}
            onClick={() => onTone(item)}
            title={COVER_TONE_META[item].hint}
          >
            <span className={cn("cover-tone__swatch", `cover-tone__swatch--${item}`)} />
            <span className="cover-tone__label">{COVER_TONE_META[item].label}</span>
          </button>
        ))}
      </div>
      <Field label="自定义封面" hint="上传图片或粘贴 http(s) 地址；留空则使用上面选择的渐变封面。">
        <Input
          value={coverUrl}
          onChange={(event) => onUrl(event.target.value)}
          placeholder="https://… 或 /uploads/…"
        />
      </Field>
      <div className="cover-picker__actions">
        <Button
          variant="outline"
          size="sm"
          onClick={() => inputRef.current?.click()}
          loading={upload.isPending}
          startIcon={<DeyloomIcons.PlusIcon />}
        >
          上传图片
        </Button>
        {coverUrl ? (
          <Button variant="ghost" size="sm" onClick={() => onUrl("")}>
            清除图片
          </Button>
        ) : null}
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
          hidden
          onChange={(event) => onFile(event.target.files?.[0])}
        />
      </div>
    </div>
  );
}

const TOOLBAR: { label: string; title: string; before: string; after: string; placeholder: string }[] = [
  { label: "H2", title: "二级标题", before: "## ", after: "", placeholder: "小标题" },
  { label: "B", title: "加粗", before: "**", after: "**", placeholder: "加粗文字" },
  { label: "I", title: "斜体", before: "*", after: "*", placeholder: "斜体文字" },
  { label: "引用", title: "引用", before: "> ", after: "", placeholder: "引用内容" },
  { label: "代码", title: "代码块", before: "\n~~~ts\n", after: "\n~~~\n", placeholder: "const hello = 'world';" },
  { label: "行内", title: "行内代码", before: "`", after: "`", placeholder: "code" },
  { label: "链接", title: "链接", before: "[", after: "](https://)", placeholder: "链接文字" },
  { label: "列表", title: "无序列表", before: "- ", after: "", placeholder: "列表项" },
];

export default function AdminPostEditPage() {
  const { id: idParam } = useParams<{ id: string }>();
  const id = idParam && /^\d+$/.test(idParam) ? Number.parseInt(idParam, 10) : undefined;
  const navigate = useNavigate();
  const { data: tags } = useAdminTags();
  const { data: existing, isLoading, error } = useAdminPost(id);
  const create = useCreatePost();
  const update = useUpdatePost();
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [baseline, setBaseline] = useState(JSON.stringify(EMPTY_FORM));
  const [mode, setMode] = useState<"write" | "preview">("write");
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [localDraft, setLocalDraft] = useState<StoredAdminDraft<FormState> | null>(null);
  const [restoreChecked, setRestoreChecked] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const hydratedPostId = useRef<number | null>(null);
  const draftKey = useMemo(() => adminDraftKey(id), [id]);
  const [pollDialogOpen, setPollDialogOpen] = useState(false);
  const [editingPoll, setEditingPoll] = useState<{
    definition: PollDefinition;
    start: number;
    end: number;
  } | null>(null);
  const pollInsertAt = useRef<{ start: number; end: number } | null>(null);

  usePageMeta({ title: id ? "编辑文章 · 控制台" : "写新文章 · 控制台" });

  useEffect(() => {
    if (!existing?.data || hydratedPostId.current === existing.data.id) return;
    hydratedPostId.current = existing.data.id;
    const next = toForm(existing.data);
    setForm(next);
    setBaseline(JSON.stringify(next));
    setLastSavedAt(existing.data.updatedAt);
  }, [existing]);

  const dirty = JSON.stringify(form) !== baseline;
  const wordCount = useMemo(() => countWords(form.content), [form.content]);
  const readingMinutes = Math.max(1, Math.ceil(wordCount / 320));
  const saving = create.isPending || update.isPending;
  const backup = useAdminDraftBackup({
    draftKey,
    value: form,
    enabled: dirty && !saving,
  });
  const guard = useUnsavedChanges({
    when: dirty && !saving,
    message: "这篇文章还有未保存的修改。离开后，本地备份会保留，但仍建议先保存。",
  });

  useEffect(() => {
    if (restoreChecked || isLoading) return;
    if (id && !existing?.data) return;
    setRestoreChecked(true);
    const stored = readAdminDraft<FormState>(draftKey);
    if (!stored) return;
    const serverForm = existing?.data ? toForm(existing.data) : EMPTY_FORM;
    if (serializeDraftForm(stored.form) !== serializeDraftForm(serverForm)) {
      setLocalDraft(stored);
    }
  }, [draftKey, existing, id, isLoading, restoreChecked]);

  const restoreLocalDraft = () => {
    if (!localDraft) return;
    setForm(localDraft.form);
    setLocalDraft(null);
    setBaseline(JSON.stringify(existing?.data ? toForm(existing.data) : EMPTY_FORM));
    toast({ title: "已恢复本地草稿", variant: "success" });
  };

  const discardLocalDraft = () => {
    backup.clear();
    setLocalDraft(null);
    toast({ title: "已丢弃本地草稿" });
  };

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "s") return;
      event.preventDefault();
      if (!saving) persist(form.status);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((previous) => ({ ...previous, [key]: value }));
  };

  const buildInput = (status: PostStatus): PostInput => ({
    title: form.title.trim(),
    slug: form.slug.trim(),
    summary: form.summary.trim(),
    content: form.content,
    coverUrl: form.coverUrl.trim(),
    coverTone: form.coverTone,
    tags: form.tags,
    featured: form.featured,
    status,
  });

  const showFailure = (mutationError: unknown) => {
    toast({
      title: "保存失败",
      description:
        mutationError instanceof ApiError
          ? mutationError.message
          : "请检查后端服务是否运行，然后再试一次。",
      variant: "danger",
    });
  };

  const persist = (status: PostStatus) => {
    if (!form.title.trim()) {
      titleRef.current?.focus();
      titleRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      toast({ title: "请先填写标题", variant: "danger" });
      return;
    }
    const pollValidation = validatePollBlocks(form.content);
    if (pollValidation.errors.length > 0) {
      document.querySelector(".poll-manager")?.scrollIntoView({ behavior: "smooth", block: "center" });
      toast({
        title: "投票配置有误",
        description: pollValidation.errors[0]?.message,
        variant: "danger",
      });
      return;
    }
    const input = buildInput(status);
    if (id) {
      update.mutate(
        { id, input },
        {
          onSuccess: ({ data }) => {
            const next = toForm(data);
            setForm(next);
            setBaseline(JSON.stringify(next));
            setLastSavedAt(data.updatedAt);
            backup.clear();
            toast({
              title: status === "published" ? "文章已发布" : "草稿已保存",
              variant: "success",
            });
          },
          onError: showFailure,
        },
      );
    } else {
      create.mutate(input, {
        onSuccess: ({ data }) => {
          backup.clear();
          toast({ title: status === "published" ? "文章已发布" : "草稿已保存", variant: "success" });
          navigate(`/admin/posts/${data.id}/edit`, { replace: true });
        },
        onError: showFailure,
      });
    }
  };

  const applyFormat = (before: string, after: string, placeholder: string) => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = form.content.slice(start, end) || placeholder;
    const next = `${form.content.slice(0, start)}${before}${selected}${after}${form.content.slice(end)}`;
    set("content", next);
    window.requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(start + before.length, start + before.length + selected.length);
    });
  };

  const openInsertPoll = () => {
    const textarea = textareaRef.current;
    pollInsertAt.current = textarea
      ? { start: textarea.selectionStart, end: textarea.selectionEnd }
      : { start: form.content.length, end: form.content.length };
    setEditingPoll(null);
    setPollDialogOpen(true);
  };

  const openEditPoll = (block: ParsedPollBlock) => {
    if (!block.definition) return;
    setEditingPoll({ definition: block.definition, start: block.start, end: block.end });
    setPollDialogOpen(true);
  };

  const applyPoll = (definition: PollDefinition) => {
    const serialized = serializePollDefinition(definition);
    if (editingPoll) {
      const next = `${form.content.slice(0, editingPoll.start)}${serialized}${form.content.slice(editingPoll.end)}`;
      set("content", next);
      setEditingPoll(null);
      return;
    }
    const selection = pollInsertAt.current;
    const start = selection?.start ?? form.content.length;
    const end = selection?.end ?? start;
    const before = form.content.slice(0, start);
    const after = form.content.slice(end);
    const prefix = before.length > 0 && !before.endsWith("\n") ? "\n\n" : "";
    const suffix = after.length > 0 && !after.startsWith("\n") ? "\n\n" : "";
    set("content", `${before}${prefix}${serialized}${suffix}${after}`);
  };

  const deletePoll = (block: ParsedPollBlock) => {
    if (!window.confirm("删除这个投票块及其已有票数？（保存文章后生效）")) return;
    set(
      "content",
      `${form.content.slice(0, block.start)}${form.content.slice(block.end)}`.replace(/\n{3,}/g, "\n\n"),
    );
  };

  if (idParam && !id) {
    return <ErrorState title="无效的文章 id" message="请从文章列表重新进入。" />;
  }
  if (id && isLoading) return <PageLoader label="正在打开编辑器…" />;
  if (error) {
    return (
      <ErrorState
        title="文章暂时打不开"
        message={error instanceof Error ? error.message : undefined}
        action={
          <Button asChild variant="soft">
            <Link to="/admin/posts">回到文章列表</Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="admin-page admin-editor-page">
      <header className="admin-page__head editor-head">
        <div>
          <span className="kicker">{id ? "EDIT POST" : "NEW POST"}</span>
          <h1 className="admin-page__title">{id ? "编辑文章" : "写一篇新文章"}</h1>
          <p className="admin-page__desc">改动会实时出现在右侧预览里；离开前会自动拦截未保存修改。</p>
        </div>
        {id && form.slug ? (
          <Button asChild variant="ghost" size="sm">
            <Link to={`/posts/${encodeURIComponent(form.slug)}`} target="_blank" rel="noreferrer">
              查看前台
            </Link>
          </Button>
        ) : null}
      </header>

      <div className="editor-savebar" role="region" aria-label="保存状态">
        <div className="editor-savebar__status" aria-live="polite">
          <span
            className={cn(
              "editor-savebar__state",
              dirty ? "is-dirty" : "is-saved",
              saving && "is-saving",
            )}
          >
            {saving ? "保存中…" : dirty ? "未保存" : id ? "已保存" : "尚未保存"}
          </span>
          {lastSavedAt && !dirty ? (
            <span className="editor-savebar__time">上次保存 {formatClock(lastSavedAt)}</span>
          ) : null}
          {backup.savedAt && dirty ? (
            <span className="editor-savebar__time editor-savebar__time--local">
              本地备份 {formatClock(backup.savedAt)}
            </span>
          ) : null}
          <span className="editor-savebar__hint">Ctrl/⌘ S 保存</span>
        </div>
        <div className="editor-savebar__actions">
          <Button
            variant="outline"
            size="sm"
            onClick={() => persist("draft")}
            loading={saving}
          >
            存为草稿
          </Button>
          <Button
            variant="solid"
            size="sm"
            onClick={() => persist("published")}
            loading={saving}
          >
            {form.status === "published" ? "保存并发布" : "发布文章"}
          </Button>
        </div>
      </div>

      <div className="editor-layout">
        <div className="editor-main">
          <input
            ref={titleRef}
            className="editor-title"
            value={form.title}
            onChange={(event) => set("title", event.target.value)}
            placeholder="给这篇文章起个名字…"
            aria-label="文章标题"
            maxLength={120}
          />

          <div className="editor-toolbar" role="toolbar" aria-label="Markdown 工具栏">
            {TOOLBAR.map((item) => (
              <button
                key={item.label}
                type="button"
                className="editor-toolbar__button"
                title={item.title}
                onClick={() => applyFormat(item.before, item.after, item.placeholder)}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              className="editor-toolbar__button editor-toolbar__button--poll"
              title="插入投票"
              onClick={openInsertPoll}
            >
              投票
            </button>
            <span className="editor-toolbar__hint">Markdown · GFM</span>
          </div>

          <div className="editor-mobile-toggle">
            <SegmentedControl
              aria-label="编辑或预览"
              size="sm"
              items={[
                { value: "write", label: "编写" },
                { value: "preview", label: "预览" },
              ]}
              value={mode}
              onValueChange={(value) => setMode(value as "write" | "preview")}
            />
          </div>

          <div className={cn("editor-panels", `editor-panels--${mode}`)}>
            <div className="editor-pane editor-pane--write">
              <Textarea
                ref={textareaRef as RefObject<HTMLTextAreaElement>}
                className="editor-textarea"
                value={form.content}
                onChange={(event) => set("content", event.target.value)}
                placeholder={"用 Markdown 写正文…\n\n## 一个小标题\n\n从这里开始。"}
                aria-label="Markdown 正文"
                spellCheck={false}
              />
            </div>
            <div className="editor-pane editor-pane--preview">
              <div className="editor-preview">
                {form.content.trim() ? (
                  <Markdown content={form.content} pollPreview />
                ) : (
                  <p className="editor-preview__empty">预览会随着你的输入实时出现。</p>
                )}
              </div>
            </div>
          </div>
        </div>

        <aside className="editor-side">
          <Card elevation={1} className="editor-panel">
            <div className="editor-panel__head">
              <h2 className="editor-panel__title">状态</h2>
              <Badge variant="soft" tone={form.status === "published" ? "success" : "warning"} size="sm">
                {form.status === "published" ? "已发布" : "草稿"}
              </Badge>
            </div>
            <div className="editor-meta">
              <span>{wordCount} 字</span>
              <span className="article__meta-sep" aria-hidden />
              <span>约 {readingMinutes} 分钟</span>
              {dirty ? (
                <>
                  <span className="article__meta-sep" aria-hidden />
                  <span className="editor-meta__dirty">未保存</span>
                </>
              ) : null}
            </div>
            <div className="editor-featured">
              <div>
                <strong>置顶这篇文章</strong>
                <p>首页会优先展示置顶文章。</p>
              </div>
              <Switch
                checked={form.featured}
                onCheckedChange={(checked) => set("featured", checked)}
                aria-label="置顶文章"
              />
            </div>
          </Card>

          <Card elevation={1} className="editor-panel">
            <div className="editor-panel__head">
              <h2 className="editor-panel__title">路径与摘要</h2>
            </div>
            <Field label="URL 路径" hint="留空则根据标题自动生成；发布后改动会让旧链接失效。">
              <Input
                value={form.slug}
                onChange={(event) => set("slug", event.target.value)}
                placeholder="my-first-post"
              />
            </Field>
            <Field label="摘要" hint="留空会自动从正文截取前 160 字。">
              <Textarea
                value={form.summary}
                onChange={(event) => set("summary", event.target.value)}
                minRows={3}
                maxRows={6}
                autoResize
                maxLength={300}
              />
            </Field>
          </Card>

          <Card elevation={1} className="editor-panel">
            <div className="editor-panel__head">
              <h2 className="editor-panel__title">标签</h2>
              <span className="editor-panel__hint">最多 8 个</span>
            </div>
            <TagInput
              value={form.tags}
              onChange={(tags) => set("tags", tags)}
              suggestions={tags ?? []}
            />
          </Card>

          <PollManagerCard
            content={form.content}
            onInsert={openInsertPoll}
            onEdit={openEditPoll}
            onDelete={deletePoll}
          />

          <Card elevation={1} className="editor-panel">
            <div className="editor-panel__head">
              <h2 className="editor-panel__title">封面</h2>
            </div>
            <CoverPicker
              tone={form.coverTone}
              coverUrl={form.coverUrl}
              onTone={(tone) => set("coverTone", tone)}
              onUrl={(url) => set("coverUrl", url)}
            />
          </Card>
        </aside>
      </div>

      <AlertDialog
        open={localDraft !== null}
        onOpenChange={(open) => {
          if (!open) setLocalDraft(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogTitle>发现本地草稿</AlertDialogTitle>
          <AlertDialogDescription>
            {localDraft
              ? `浏览器里保存着 ${formatClock(localDraft.savedAt)} 的未保存内容，要恢复吗？`
              : "浏览器里保存着未保存内容，要恢复吗？"}
          </AlertDialogDescription>
          <AlertDialogCancel onClick={discardLocalDraft}>丢弃本地草稿</AlertDialogCancel>
          <AlertDialogAction onClick={restoreLocalDraft}>恢复本地草稿</AlertDialogAction>
        </AlertDialogContent>
      </AlertDialog>

      {guard.dialog}

      <PollComposerDialog
        open={pollDialogOpen}
        onOpenChange={(open) => {
          setPollDialogOpen(open);
          if (!open) setEditingPoll(null);
        }}
        initial={editingPoll?.definition ?? null}
        onSubmit={applyPoll}
      />
    </div>
  );
}
