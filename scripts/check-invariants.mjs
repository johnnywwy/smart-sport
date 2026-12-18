import fs from "node:fs";
import path from "node:path";

const violations = [];

function walk(dir, filter) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === "dist") continue;
      results.push(...walk(full, filter));
    } else if (filter(full)) {
      results.push(full);
    }
  }
  return results;
}

// 1. 禁止 SET search_path（AGENTS.md 规则 1）
for (const file of [
  ...walk("apps/server/src", (f) => f.endsWith(".ts")),
  ...walk("apps/worker/src", (f) => f.endsWith(".ts")),
]) {
  const content = fs.readFileSync(file, "utf8");
  if (/SET\s+(LOCAL\s+)?search_path/i.test(content)) {
    violations.push(
      `${file}: 禁止执行 SET search_path，请通过 TenantService.forSchool 访问学校库`,
    );
  }
}

// 2. 所有 /schools/:schoolId 控制器必须标注 @SchoolScoped（AGENTS.md 规则 4）
for (const file of walk("apps/server/src", (f) =>
  f.endsWith(".controller.ts"),
)) {
  const content = fs.readFileSync(file, "utf8");
  if (
    content.includes("schools/:schoolId") &&
    !content.includes("@SchoolScoped")
  ) {
    violations.push(`${file}: 学校内接口控制器必须标注 @SchoolScoped()`);
  }
}

// 3. 学校库迁移禁止建立指向 public schema 的外键（AGENTS.md 规则 3）
for (const file of walk("apps/server/migrations/school", (f) =>
  f.endsWith(".sql"),
)) {
  const content = fs.readFileSync(file, "utf8");
  if (/REFERENCES\s+public\./i.test(content)) {
    violations.push(`${file}: 学校库迁移禁止建立指向 public 的外键`);
  }
}

// 4. 禁止使用 undefined as never 绕过构造/类型检查
for (const root of [
  "apps/server/src",
  "apps/worker/src",
  "apps/web/src",
  "apps/h5/src",
  "packages",
]) {
  for (const file of walk(
    root,
    (f) =>
      /\.(ts|tsx)$/.test(f) &&
      !f.endsWith(".test.ts") &&
      !f.endsWith(".test.tsx"),
  )) {
    const content = fs.readFileSync(file, "utf8");
    if (/\bundefined\s+as\s+never\b/.test(content)) {
      violations.push(`${file}: 禁止使用 undefined as never 绕过类型检查`);
    }
  }
}

if (violations.length > 0) {
  console.error("结构不变量检查未通过：");
  for (const item of violations) console.error(`- ${item}`);
  process.exit(1);
}

console.log("工程结构不变量检查通过。");
