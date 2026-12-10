import "./UpgradeBrowserPage.css";

// 老浏览器由入口门禁脚本直接展示静态说明并短路加载；本页仅作路由兜底。
export function UpgradeBrowserPage() {
  return (
    <main className="h5-upgrade-page">
      <h1>请升级浏览器后继续使用</h1>
      <p>
        当前浏览器缺少页面运行所需的能力，请更新浏览器或手机系统后重新打开。
      </p>
    </main>
  );
}
