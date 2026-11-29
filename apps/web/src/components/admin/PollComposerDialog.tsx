import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Field,
  Input,
  Switch,
} from "@deyloom/react";
import {
  createPollKey,
  createPollOptionKey,
  pollDefinitionSchema,
  type PollDefinition,
  type PollOptionDefinition,
} from "@malsa/shared";
import { useEffect, useState } from "react";

interface PollComposerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial?: PollDefinition | null;
  onSubmit: (definition: PollDefinition) => void;
}

interface DraftOption {
  key: string;
  label: string;
}

function newOption(): DraftOption {
  return { key: createPollOptionKey(), label: "" };
}

function fromDefinition(definition: PollDefinition | null | undefined): {
  question: string;
  options: DraftOption[];
  allowMultiple: boolean;
} {
  if (!definition) {
    return { question: "", options: [newOption(), newOption()], allowMultiple: false };
  }
  return {
    question: definition.question,
    options: definition.options.map((option) => ({ key: option.key, label: option.label })),
    allowMultiple: definition.allowMultiple,
  };
}

export function PollComposerDialog({
  open,
  onOpenChange,
  initial,
  onSubmit,
}: PollComposerDialogProps) {
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState<DraftOption[]>([]);
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    const draft = fromDefinition(initial);
    setQuestion(draft.question);
    setOptions(draft.options);
    setAllowMultiple(draft.allowMultiple);
    setError("");
  }, [open, initial]);

  const setOption = (index: number, value: string) => {
    setOptions((previous) =>
      previous.map((option, optionIndex) =>
        optionIndex === index ? { ...option, label: value } : option,
      ),
    );
  };

  const addOption = () => {
    if (options.length >= 8) return;
    setOptions((previous) => [...previous, newOption()]);
  };

  const removeOption = (index: number) => {
    if (options.length <= 2) return;
    setOptions((previous) => previous.filter((_, optionIndex) => optionIndex !== index));
  };

  const submit = () => {
    const pollOptions: PollOptionDefinition[] = options.map((option) => ({
      key: option.key,
      label: option.label.trim(),
    }));
    const definition: PollDefinition = {
      key: initial?.key ?? createPollKey(),
      question: question.trim(),
      allowMultiple,
      options: pollOptions,
    };
    const parsed = pollDefinitionSchema.safeParse(definition);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setError(issue?.message ?? "投票配置不完整");
      return;
    }
    if (initial && initial.allowMultiple !== allowMultiple) {
      // The parent decides whether to warn; keep the description visible in the
      // dialog before saving. This is intentionally a soft confirmation.
    }
    onSubmit(parsed.data);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="poll-dialog" size="lg" closeLabel="关闭投票编辑器">
        <div className="poll-dialog__head">
          <span className="kicker">POLL // EDITOR</span>
          <DialogTitle>{initial ? "编辑投票" : "插入投票"}</DialogTitle>
          <DialogDescription>
            投票会以 poll 代码块插入正文；读者登录后才能投票，投票后可查看结果。
          </DialogDescription>
        </div>

        <div className="poll-dialog__body">
          <Field label="投票问题" required>
            <Input
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="想问问读者什么？"
              maxLength={160}
            />
          </Field>

          <div className="poll-dialog__options">
            <div className="poll-dialog__options-head">
              <span>选项</span>
              <span>{options.length} / 8</span>
            </div>
            {options.map((option, index) => (
              <div className="poll-dialog__option-row" key={option.key}>
                <span className="poll-dialog__option-index">{String(index + 1).padStart(2, "0")}</span>
                <Input
                  value={option.label}
                  onChange={(event) => setOption(index, event.target.value)}
                  placeholder={`选项 ${index + 1}`}
                  maxLength={80}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => removeOption(index)}
                  disabled={options.length <= 2}
                  aria-label={`删除选项 ${index + 1}`}
                >
                  ×
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addOption}
              disabled={options.length >= 8}
            >
              添加选项
            </Button>
          </div>

          <div className="poll-dialog__switch-row">
            <div>
              <strong>允许多选</strong>
              <p>关闭时为单选。切换已有投票的类型会清空该投票的已有票数。</p>
            </div>
            <Switch
              checked={allowMultiple}
              onCheckedChange={setAllowMultiple}
              aria-label="允许多选"
            />
          </div>

          {initial && initial.allowMultiple !== allowMultiple ? (
            <p className="poll-dialog__warning" role="alert">
              保存后会把该投票切换为{allowMultiple ? "多选" : "单选"}，已有票数会被清空。
            </p>
          ) : null}
          {error ? (
            <p className="poll-dialog__error" role="alert">
              {error}
            </p>
          ) : null}
        </div>

        <div className="poll-dialog__foot">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button variant="solid" onClick={submit}>
            {initial ? "保存投票" : "插入投票"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
