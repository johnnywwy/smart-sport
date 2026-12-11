async function bootstrap() {
  // 检测未通过时，入口门禁已跳转到移动端升级页，这里不再加载应用。
  if (window.__SMART_SPORT_BROWSER_SUPPORTED__ !== true) return;
  await import("./main");
}

void bootstrap();
