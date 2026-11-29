import { Button } from "@deyloom/react";
import { ErrorState } from "../ui/EmptyState";

export function AdminQueryError({
  title = "数据没有加载成功",
  message,
  onRetry,
}: {
  title?: string;
  message?: string;
  onRetry: () => void;
}) {
  return (
    <ErrorState
      title={title}
      message={message ?? "请稍后重试；如果持续失败，检查后端服务是否在运行。"}
      action={<Button onClick={onRetry}>重新加载</Button>}
    />
  );
}
