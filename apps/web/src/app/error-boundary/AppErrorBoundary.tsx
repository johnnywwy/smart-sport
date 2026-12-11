import { Button, Card } from "@heroui/react";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { reportClientError } from "../../shared/error-reporting/report-client-error";
import "./AppErrorBoundary.css";

type Props = { children: ReactNode };
type State = { failed: boolean };

/** 渲染期异常兜底：上报后给可恢复入口，不把整站留成白屏。 */
export class AppErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    reportClientError({
      kind: "render",
      message: error.message.slice(0, 500) || "页面渲染失败",
      stack: (error.stack ?? info.componentStack ?? error.message).slice(
        0,
        4000,
      ),
      route: window.location.pathname.slice(0, 200),
      userAgent: navigator.userAgent.slice(0, 300),
      occurredAt: new Date().toISOString(),
    });
  }

  private reset = () => {
    this.setState({ failed: false });
  };

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="app-error-boundary">
        <Card className="app-error-boundary-card">
          <h1>页面暂时无法显示</h1>
          <p>错误已上报。若刷新后仍出现，请联系管理员并提供出现时间。</p>
          <div className="app-error-boundary-actions">
            <Button variant="primary" onPress={this.reset}>
              重试
            </Button>
            <Button
              variant="secondary"
              onPress={() => window.location.reload()}
            >
              刷新页面
            </Button>
          </div>
        </Card>
      </div>
    );
  }
}
