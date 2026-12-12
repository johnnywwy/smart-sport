import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RopeConsole } from "./RopeConsole";

function render() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return renderToString(
    <QueryClientProvider client={client}>
      <RopeConsole
        schoolId="01955635-2780-7000-8000-000000000001"
        sessionId="01955635-2780-7000-8000-000000000201"
        classKind="admin"
        classId="01955635-2780-7000-8000-000000000301"
        calendar={{
          academicYearId: "01955635-2780-7000-8000-000000000401",
          semesterId: "01955635-2780-7000-8000-000000000402",
        }}
        onBack={() => {}}
      />
    </QueryClientProvider>,
  );
}

describe("教师课堂群控台（T-235）", () => {
  it("无会话时只显示加载态，不渲染遥控按钮", () => {
    const markup = render();
    expect(markup).not.toContain("配对大屏");
    expect(markup).not.toContain("一键转存");
  });
});
