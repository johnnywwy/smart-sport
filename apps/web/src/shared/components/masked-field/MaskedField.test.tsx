import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MaskedField } from "./MaskedField";

describe("MaskedField", () => {
  it("默认只显示脱敏值，无明文时不提供查看按钮", () => {
    const html = renderToStaticMarkup(<MaskedField masked="138****0000" />);
    expect(html).toContain("138****0000");
    expect(html).not.toContain("查看明文");
  });

  it("无查看权限时即使传入明文也不显示明文", () => {
    const html = renderToStaticMarkup(
      <MaskedField masked="138****0000" plain="13812340000" />,
    );
    expect(html).toContain("138****0000");
    expect(html).not.toContain("13812340000");
    expect(html).not.toContain("查看明文");
  });

  it("有查看权限且已鉴权明文存在时显示切换按钮但默认仍脱敏", () => {
    const html = renderToStaticMarkup(
      <MaskedField
        masked="330***********123X"
        plain="33010020000101123X"
        canReveal
      />,
    );
    expect(html).toContain("330***********123X");
    expect(html).toContain("查看明文");
    expect(html).not.toContain("33010020000101123X");
  });

  it("脱敏值为空时显示占位", () => {
    const html = renderToStaticMarkup(<MaskedField masked={null} />);
    expect(html).toContain("—");
  });
});
