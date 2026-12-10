import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SportTaskForm } from "./SportTaskForm";

function render() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return renderToString(
    <QueryClientProvider client={client}>
      <SportTaskForm onCreated={() => {}} />
    </QueryClientProvider>,
  );
}

describe("教师布置运动任务表单（T-223）", () => {
  it("无会话时显示加载状态，不渲染原生表单", () => {
    const markup = render();
    expect(markup).not.toContain("<form");
    expect(markup).not.toContain("布置中");
  });
});
