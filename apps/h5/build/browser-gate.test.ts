import { describe, expect, it } from "vitest";
import { createBrowserGateScript } from "./browser-gate";

describe("H5 浏览器门禁脚本", () => {
  it("不通过时跳公开升级路径且只在同路径展示", () => {
    const script = createBrowserGateScript();
    expect(script).toContain("/h5/upgrade-browser");
    expect(script).toContain("__SMART_SPORT_BROWSER_SUPPORTED__");
    expect(script).not.toContain('"/upgrade-browser"');
  });
});
