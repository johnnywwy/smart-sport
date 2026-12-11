import { describe, expect, it } from "vitest";
import { detectBrowserFeatures, isSupportedBrowser } from "./browser-support";

describe("H5 浏览器探测与后台同口径", () => {
  it("Chrome 111 通过、110 拦截", () => {
    const mins = {
      chrome: 111,
      edge: 111,
      firefox: 128,
      safariMajor: 16,
      safariMinor: 4,
    };
    expect(isSupportedBrowser("Chrome/111.0 Safari/537.36", mins)).toBe(true);
    expect(isSupportedBrowser("Chrome/110.0 Safari/537.36", mins)).toBe(false);
  });

  it("特性检测在缺 CSS 时返回无法判定", () => {
    expect(detectBrowserFeatures({})).toBeNull();
  });
});
