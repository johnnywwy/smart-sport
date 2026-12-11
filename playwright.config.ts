/**
 * T-180 端到端测试工程配置。
 *
 * 默认连本机已运行的开发栈（Web 5173 代理到 API 3000），
 * 用 E2E_BASE_URL 可指向任意已起好的前端；
 * 配置 E2E_MANAGED_STACK=1 时由 Playwright 拉起隔离栈
 * （空库 Postgres/Redis/MinIO + 已构建的 server/worker + Vite 预览），
 * 跑完自动回收，互不影响本机开发数据。
 */
/** biome-ignore-all lint/suspicious/noUndeclaredEnvVars: 隔离栈开关仅供测试工程读取，不进入 Turbo 任务。 */
import { defineConfig } from "@playwright/test";

const managed = process.env.E2E_MANAGED_STACK === "1";

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 600_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL:
      process.env.E2E_BASE_URL ??
      (managed ? "http://127.0.0.1:15173" : "http://127.0.0.1:5173"),
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { browserName: "chromium" },
    },
  ],
  ...(managed
    ? {
        webServer: {
          command: "sh scripts/e2e-stack.sh",
          url: "http://127.0.0.1:15173",
          timeout: 1_200_000,
          reuseExistingServer: false,
        },
      }
    : {}),
});
