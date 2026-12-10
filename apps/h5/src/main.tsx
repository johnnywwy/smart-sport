import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("缺少应用挂载节点");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// 浏览器门禁标记的全局类型声明在 shared/browser/browser-support 中同名使用；
declare global {
  interface Window {
    __SMART_SPORT_BROWSER_SUPPORTED__?: boolean;
  }
}
