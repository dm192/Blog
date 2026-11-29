import { Badge, Button, Card } from "@deyloom/react";
import { validatePollBlocks, type ParsedPollBlock } from "@malsa/shared";
import { useMemo } from "react";

interface PollManagerCardProps {
  content: string;
  onInsert: () => void;
  onEdit: (block: ParsedPollBlock) => void;
  onDelete: (block: ParsedPollBlock) => void;
}

export function PollManagerCard({
  content,
  onInsert,
  onEdit,
  onDelete,
}: PollManagerCardProps) {
  const parsed = useMemo(() => validatePollBlocks(content), [content]);
  const blocks = parsed.blocks;
  const invalidCount = parsed.errors.length;

  return (
    <Card elevation={1} className="editor-panel poll-manager">
      <div className="editor-panel__head">
        <h2 className="editor-panel__title">投票</h2>
        <Badge variant="soft" tone={invalidCount > 0 ? "danger" : "neutral"} size="sm">
          {blocks.length > 0 ? `${blocks.length} 个` : "未添加"}
        </Badge>
      </div>
      <p className="editor-panel__hint">
        可在一篇文章里插入多个投票；读者登录后才能参与。
      </p>
      {blocks.length === 0 ? (
        <p className="poll-manager__empty">还没有投票，点击下方按钮插入一个。</p>
      ) : (
        <ul className="poll-manager__list">
          {blocks.map((block, index) => {
            const definition = block.definition;
            return (
              <li
                className={`poll-manager__item${block.error ? " is-invalid" : ""}`}
                key={`${definition?.key ?? "invalid"}-${index}`}
              >
                <div className="poll-manager__item-main">
                  <strong>{definition?.question ?? "投票块格式错误"}</strong>
                  <span>
                    {definition
                      ? `${definition.options.length} 个选项 · ${definition.allowMultiple ? "多选" : "单选"}`
                      : block.error}
                  </span>
                </div>
                <div className="poll-manager__item-actions">
                  {definition ? (
                    <Button variant="ghost" size="sm" onClick={() => onEdit(block)}>
                      编辑
                    </Button>
                  ) : null}
                  <Button variant="ghost" size="sm" onClick={() => onDelete(block)}>
                    删除
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="poll-manager__insert"
        onClick={onInsert}
      >
        插入投票
      </Button>
    </Card>
  );
}
