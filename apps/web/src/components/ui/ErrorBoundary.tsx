import { Component, type ErrorInfo, type ReactNode } from "react";
import { ErrorState } from "./EmptyState";

interface ErrorBoundaryState {
  error: Error | null;
}

/** Last-resort boundary so a rendering bug never leaves a blank page. */
export class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("[malsa] rendering error", error, info.componentStack);
  }

  override render() {
    if (this.state.error) {
      return (
        <div className="app-error">
          <ErrorState
            title="页面渲染出了点问题"
            message={this.state.error.message}
            action={
              <button
                type="button"
                className="cta cta--ghost"
                onClick={() => window.location.reload()}
              >
                刷新页面
              </button>
            }
          />
        </div>
      );
    }
    return this.props.children;
  }
}
