import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

if (!process.env.HEROUI_KEY) {
  console.error(
    "请通过环境变量提供 HEROUI_KEY（SupplyUI Web 密钥 suweb_...），然后重新运行 pnpm setup:hero。",
  );
  process.exit(1);
}
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const webPkgPath = join(root, "apps", "web", "package.json");
const h5PkgPath = join(root, "apps", "h5", "package.json");
const webBefore = readFileSync(webPkgPath, "utf8");
const h5Before = readFileSync(h5PkgPath, "utf8");
const webPkg = JSON.parse(webBefore);
const lockedWebDeps = webPkg.dependencies ?? {};
// 安装器从仓库根运行会把同级依赖装进所有 Web 工作区（含 H5），改为在
// apps/web 内运行，只恢复 Pro 构建产物，不让它改写 H5 的依赖声明。
const webDir = join(root, "apps", "web");
const result = spawnSync(
  "pnpm",
  ["dlx", "heroui-setup@1.0.4", "react", "--auto"],
  {
    stdio: "inherit",
    env: process.env,
    cwd: webDir,
  },
);
if (result.error) console.error(result.error.message);
if ((result.status ?? 1) === 0) {
  const webAfter = JSON.parse(readFileSync(webPkgPath, "utf8"));
  const h5AfterRaw = readFileSync(h5PkgPath, "utf8");
  if (webAfter.dependencies) {
    for (const name of Object.keys(webAfter.dependencies)) {
      if (!(name in lockedWebDeps)) {
        delete webAfter.dependencies[name];
      }
    }
    for (const [name, version] of Object.entries(lockedWebDeps)) {
      webAfter.dependencies[name] = version;
    }
  }
  const webRestored = `${JSON.stringify(webAfter, null, 2)}\n`;
  if (webRestored !== webBefore) writeFileSync(webPkgPath, webRestored);
  if (h5AfterRaw !== h5Before) writeFileSync(h5PkgPath, h5Before);
  const restore = spawnSync("pnpm", ["install", "--frozen-lockfile"], {
    stdio: "inherit",
    env: process.env,
    cwd: root,
  });
  if (restore.error) console.error(restore.error.message);
  if ((restore.status ?? 1) !== 0) process.exit(restore.status ?? 1);
}
process.exit(result.status ?? 1);
