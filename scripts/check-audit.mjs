#!/usr/bin/env node
// 生产依赖审计收口：运行 `pnpm audit --prod --audit-level=high` 的 JSON 输出，
// 只放行有记录在案、无修复版本的上游漏洞，其余高危及以上一律失败。
// 豁免项必须写明 advisory、包、原因与复核条件；新增豁免需同步更新本清单。
import { spawnSync } from "node:child_process";

const ALLOW = [
  {
    advisory: "GHSA-4r6h-8v6p-xvw6",
    advisoryAlt: "GHSA-r6pw-jvqr-9u9c",
    pkg: "xlsx",
    reason:
      "SheetJS 官方 npm 包已停更且无修复版本；我方仅在受控导入链路中只读解析" +
      "用户上传文件，不将不可信字段合并到对象原型。复核条件：官方发布修复版" +
      "或完成 exceljs 替换时立即移除豁免。",
  },
  {
    advisory: "GHSA-5pgg-2g8v-p4x9",
    pkg: "xlsx",
    reason:
      "同上；ReDoS 仅影响恶意构造文件解析，已有单文件 20 MiB、10000 行上限" +
      "与上传期结构校验兜底。复核条件同上。",
  },
];

const result = spawnSync("pnpm", ["audit", "--prod", "--json"], {
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
});

let advisories;
try {
  advisories = JSON.parse(result.stdout);
} catch {
  console.error("审计输出不是合法 JSON，审计未完成");
  console.error(result.stderr ?? "");
  process.exit(2);
}

const entries = Array.isArray(advisories) ? advisories : [advisories];

let failed = 0;
for (const entry of entries) {
  const severity = entry.metadata?.vulnerability?.severity ?? entry.severity;
  const title = entry.data?.title ?? entry.title ?? "";
  const moduleName = entry.data?.module_name ?? entry.module_name ?? "";
  const url = entry.data?.url ?? entry.url ?? "";
  const key = [url, title, moduleName].join(" ");
  const hit = ALLOW.find(
    (item) =>
      item.pkg === moduleName &&
      (key.includes(item.advisory) ||
        (item.advisoryAlt && key.includes(item.advisoryAlt))),
  );
  if (hit) {
    console.log(`[豁免] ${hit.advisory} ${moduleName}：${hit.reason}`);
    continue;
  }
  if (["critical", "high"].includes(severity)) {
    failed += 1;
    console.error(`[阻断] ${severity} ${moduleName} ${title} ${url}`);
  }
}

if (failed > 0) {
  console.error(
    `生产依赖审计未通过：${failed} 项高危及以上漏洞（豁免清单见 scripts/check-audit.mjs）`,
  );
  process.exit(1);
}
console.log("生产依赖审计通过（高危及以上为 0，豁免项见上）");
