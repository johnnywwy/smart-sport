import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CopyId } from "./CopyId";

describe("CopyId", () => {
  it("展示技术 ID 与复制按钮文案", () => {
    const html = renderToStaticMarkup(
      <CopyId value="019a0000-0000-7000-8000-000000000001" />,
    );
    expect(html).toContain("019a0000-0000-7000-8000-000000000001");
    expect(html).toContain("复制 ID");
  });

  it("自定义按钮文案可传入", () => {
    const html = renderToStaticMarkup(
      <CopyId value="tech-id-1" label="复制编号" />,
    );
    expect(html).toContain("复制编号");
  });
});
