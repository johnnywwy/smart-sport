import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ScoreEntryForm } from "./ScoreEntryForm";

function render() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return renderToString(
    <QueryClientProvider client={client}>
      <ScoreEntryForm
        studentId="01900000-0000-7000-8000-000000000011"
        studentLabel="王小明（S2026001）"
        academicYearId="01900000-0000-7000-8000-000000000002"
        semesterId="01900000-0000-7000-8000-000000000003"
      />
    </QueryClientProvider>,
  );
}

describe("H5 教师成绩录入表单", () => {
  it("无学年学期时只提示不渲染表单", () => {
    const client = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
    const markup = renderToString(
      <QueryClientProvider client={client}>
        <ScoreEntryForm
          studentId="01900000-0000-7000-8000-000000000011"
          studentLabel="王小明（S2026001）"
          academicYearId=""
          semesterId=""
        />
      </QueryClientProvider>,
    );
    expect(markup).toContain("暂时无法录入成绩");
    expect(markup).not.toContain("<input");
  });

  it("无会话项目加载中不渲染原生表单控件", () => {
    const markup = render();
    expect(markup).not.toContain("<form");
    expect(markup).not.toContain("<select");
    expect(markup).not.toContain("<input");
    expect(markup).toContain("正在加载体测项目");
  });
});
