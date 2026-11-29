import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
  Button,
  Input,
  Skeleton,
  toast,
} from "@deyloom/react";
import { useMemo, useState } from "react";
import { AdminPageHeader } from "../../components/admin/AdminPageHeader";
import { AdminQueryError } from "../../components/admin/AdminQueryError";
import { EmptyState } from "../../components/ui/EmptyState";
import { useAdminTags, useCreateTag, useDeleteTag, useRenameTag } from "../../lib/hooks";
import { usePageMeta } from "../../lib/meta";

export default function AdminTagsPage() {
  usePageMeta({ title: "标签管理 · 控制台" });
  const { data: tags, isLoading, error, refetch } = useAdminTags();
  const [filter, setFilter] = useState("");
  const filteredTags = useMemo(
    () =>
      (tags ?? []).filter((tag) =>
        filter.trim() ? tag.name.toLowerCase().includes(filter.trim().toLowerCase()) : true,
      ),
    [filter, tags],
  );
  const createTag = useCreateTag();
  const renameTag = useRenameTag();
  const deleteTag = useDeleteTag();
  const [newName, setNewName] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingName, setEditingName] = useState("");

  const submitCreate = () => {
    const name = newName.trim();
    if (!name) return;
    createTag.mutate(name, {
      onSuccess: () => {
        toast({ title: "标签已创建", variant: "success" });
        setNewName("");
      },
      onError: (error) =>
        toast({
          title: "创建失败",
          description: error instanceof Error ? error.message : undefined,
          variant: "danger",
        }),
    });
  };

  const submitRename = (id: number) => {
    const name = editingName.trim();
    if (!name) return;
    renameTag.mutate(
      { id, name },
      {
        onSuccess: () => {
          toast({ title: "标签已重命名", variant: "success" });
          setEditingId(null);
        },
        onError: (error) =>
          toast({
            title: "重命名失败",
            description: error instanceof Error ? error.message : undefined,
            variant: "danger",
          }),
      },
    );
  };

  return (
    <div className="admin-page">
      <AdminPageHeader
        kicker="TAGS"
        title="标签管理"
        description="给文章分门别类。删除标签不会删除文章。"
      />

      <div className="admin-tag-create">
        <Input
          value={newName}
          onChange={(event) => setNewName(event.target.value)}
          placeholder="新标签名称，例如「设计」"
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              submitCreate();
            }
          }}
          aria-label="新标签名称"
        />
        <Button variant="solid" onClick={submitCreate} loading={createTag.isPending}>
          创建标签
        </Button>
      </div>

      <div className="admin-toolbar">
        <Input
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="搜索标签…"
          aria-label="搜索标签"
        />
        <span className="admin-toolbar__meta">共 {filteredTags.length} / {tags?.length ?? 0} 个标签</span>
      </div>

      {error ? (
        <AdminQueryError
          title="标签没有加载成功"
          message={error instanceof Error ? error.message : undefined}
          onRetry={() => void refetch()}
        />
      ) : isLoading ? (
        <div className="admin-tag-list" aria-busy="true">
          {[0, 1, 2, 3].map((item) => (
            <div className="admin-tag-row" key={item}>
              <Skeleton variant="text" width={140} height={20} />
              <Skeleton variant="text" width={100} height={20} />
            </div>
          ))}
        </div>
      ) : filteredTags.length === 0 ? (
        <EmptyState
          title={filter.trim() ? "没有匹配的标签" : "还没有标签"}
          description={filter.trim() ? "换个关键词试试。" : "在上方输入名称，创建第一个标签。"}
          action={
            filter.trim() ? (
              <Button variant="soft" size="sm" onClick={() => setFilter("")}>
                清空搜索
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="admin-tag-list">
          {filteredTags.map((tag) => (
            <li className="admin-tag-row" key={tag.id}>
              <div className="admin-tag-row__main">
                {editingId === tag.id ? (
                  <Input
                    value={editingName}
                    onChange={(event) => setEditingName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") submitRename(tag.id);
                      if (event.key === "Escape") setEditingId(null);
                    }}
                    aria-label={`重命名标签 ${tag.name}`}
                    autoFocus
                  />
                ) : (
                  <span className="admin-tag-row__name"># {tag.name}</span>
                )}
                <span className="admin-tag-row__slug">{tag.slug}</span>
                <span className="admin-tag-row__count">{tag.count} 篇文章</span>
              </div>
              <div className="admin-tag-row__actions">
                {editingId === tag.id ? (
                  <>
                    <Button variant="soft" size="sm" onClick={() => submitRename(tag.id)}>
                      保存
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setEditingId(null)}>
                      取消
                    </Button>
                  </>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setEditingId(tag.id);
                      setEditingName(tag.name);
                    }}
                  >
                    重命名
                  </Button>
                )}
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="ghost" tone="danger" size="sm">
                      删除
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogTitle>删除标签「{tag.name}」？</AlertDialogTitle>
                    <AlertDialogDescription>
                      标签会从相关文章上移除，但文章本身不会被删除。
                    </AlertDialogDescription>
                    <AlertDialogCancel>取消</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={() => {
                        deleteTag.mutate(tag.id, {
                          onSuccess: () => toast({ title: "标签已删除", variant: "success" }),
                          onError: (error) =>
                            toast({
                              title: "删除失败",
                              description: error instanceof Error ? error.message : undefined,
                              variant: "danger",
                            }),
                        });
                      }}
                    >
                      确认删除
                    </AlertDialogAction>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
