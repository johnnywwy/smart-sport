import type { Plugin } from "vite";
import {
  browserMinimumVersions,
  browserRequirements,
  detectBrowserFeatures,
  isSupportedBrowser,
} from "../src/shared/browser/browser-support";

// 与后台一致的入口门禁：探测通过才注入支持标记；不通过时跳转到 /h5/upgrade-browser 并展示静态升级说明。
export function createBrowserGateScript() {
  return `(function () {
    var features = (${detectBrowserFeatures.toString()})(window);
    var supported = features === null ? (${isSupportedBrowser.toString()})(navigator.userAgent, ${JSON.stringify(browserMinimumVersions)}) : features;
    window.__SMART_SPORT_BROWSER_SUPPORTED__ = supported;
    if (supported) return;
    if (window.location.pathname !== "/h5/upgrade-browser" && window.location.pathname !== "/h5/upgrade-browser/") {
      window.location.replace("/h5/upgrade-browser");
      return;
    }
    function revealUpgrade() {
      document.title = "升级浏览器 · 智慧体育云移动端";
      var content = document.getElementById("browser-upgrade");
      if (content) content.removeAttribute("hidden");
    }
    if (document.readyState === "complete") revealUpgrade();
    else if (window.addEventListener) window.addEventListener("load", revealUpgrade);
    else window.attachEvent("onload", revealUpgrade);
  })();`;
}

export function browserGatePlugin(): Plugin {
  return {
    name: "smart-sport-h5-browser-gate",
    transformIndexHtml: {
      order: "post",
      handler: (html) => ({
        html: html.replace(
          "<!-- 浏览器版本列表由入口插件按统一配置生成。 -->",
          `<ul>${browserRequirements.map((browser) => `<li>${browser.name} ${browser.minimumVersion}</li>`).join("")}</ul>`,
        ),
        tags: [
          {
            tag: "script",
            attrs: { "data-browser-gate": "" },
            children: createBrowserGateScript(),
            injectTo: "head",
          },
        ],
      }),
    },
  };
}
