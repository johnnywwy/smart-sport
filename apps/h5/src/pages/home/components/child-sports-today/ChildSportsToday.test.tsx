import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChildSportsToday } from "./ChildSportsToday";

function render() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return renderToString(
    <QueryClientProvider client={client}>
      <ChildSportsToday
        child={{
          studentIndexId: "01900000-0000-7000-8000-000000000001",
          studentId: "01900000-0000-7000-8000-000000000003",
          schoolId: "01900000-0000-7000-8000-000000000002",
          schoolName: "测试学校",
          studentNo: "S2026001",
          studentName: "张小明",
          relation: "father",
          status: "studying",
          boundAt: "2026-12-11T02:00:00.000Z",
        }}
      />
    </QueryClientProvider>,
  );
}

describe("家长今日运动情况（T-223）", () => {
  it("只读展示，不提供代提交入口", () => {
    const markup = render();
    expect(markup).not.toContain("去打卡");
    expect(markup).not.toContain("确认打卡");
  });
});
