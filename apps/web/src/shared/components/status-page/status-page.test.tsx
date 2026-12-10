import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { expect, it } from "vitest";
import { StatusPage } from "./StatusPage";

function render(kind: Parameters<typeof StatusPage>[0]["kind"]) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <StatusPage kind={kind} />
    </MemoryRouter>,
  );
}

it("403 显示无权限说明与返回入口", () => {
  const markup = render("forbidden");
  expect(markup).toContain("没有访问权限");
  expect(markup).toContain("返回模块选择");
});
it("404 显示不存在说明", () => {
  const markup = render("not-found");
  expect(markup).toContain("页面不存在");
});
it("未开放显示暂未开放说明", () => {
  const markup = render("unavailable");
  expect(markup).toContain("此功能暂未开放");
});
