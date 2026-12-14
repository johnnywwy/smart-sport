import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RopePkConsole } from "./RopePkConsole";

function render() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return renderToString(
    <QueryClientProvider client={client}>
      <RopePkConsole
        schoolId="01955635-2780-7000-8000-000000000001"
        sessions={[]}
        onBack={() => {}}
      />
    </QueryClientProvider>,
  );
}

describe("连麦 PK 控场页（T-239）", () => {
  it("无会话时只显示建房/应战入口，不渲染邀请码与发令按钮", () => {
    const markup = render();
    expect(markup).toContain("发起连麦");
    expect(markup).toContain("凭 6 位码应战");
    expect(markup).not.toContain("开始对战");
    expect(markup).not.toContain("急停结束");
  });

  it("无本班场次时提示先建场", () => {
    const markup = render();
    expect(markup).toContain("先回班级列表新建一场");
  });
});
