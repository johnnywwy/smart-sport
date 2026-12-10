/**
 * biome-ignore-all lint/performance/useDomNodeTextContent: 验收脚本需要读取渲染后的可见文本进行断言。
 * biome-ignore-all lint/suspicious/noUndeclaredEnvVars: E2E 环境变量仅供本机单文件脚本读取，不进入 Turbo 任务。
 * T-180 主流程验收（单文件 Playwright 脚本）。
 *
 * 覆盖：登录 → 选择模块 → 模块工作台 → 学校开通六步（试用）→
 * 新管理员首次改密并进入新学校工作台 → 在学生管理导入一名学生。
 * 若本地库还没有当前学年，先用平台管理员在“学年学期”页面真实新建并设为当前
 * （学生与行政班导入都必须带学年学期上下文，不能直写数据库绕过）。
 *
 * 运行前置条件（本地开发环境）：
 * - API 已启动（默认 http://127.0.0.1:3000，健康检查 /health/ready）
 * - 前端已启动（默认 http://127.0.0.1:5173）
 * - worker 已启动（开通与导入为异步任务）
 * - 本地开发库已执行全部迁移与目录同步，存在 admin 超管账号
 *
 * 用法：
 *   node tests/e2e/main-flow.mjs
 * 环境变量：
 *   E2E_BASE_URL   前端地址，默认 http://127.0.0.1:5173
 *   E2E_ADMIN_ACCOUNT / E2E_ADMIN_PASSWORD  平台管理员，默认 admin / 123456
 *   E2E_KEEP_SCREENSHOTS=1  保留截图（默认截图写入系统临时目录）
 *
 * 本脚本只写本地开发库，创建的数据带时间戳标识，不清理、不触碰生产。
 * 导入 .xlsx 由 apps/server 已锁定的 xlsx 依赖在 Node 侧生成，不走网络/CDN。
 * Playwright 通过本机已安装的浏览器运行时引入（仓库未声明该依赖），
 * 因此真实执行走本机 Chrome；CI 接入时改为正式 @playwright/test 工程。
 */
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as XLSX from "../../apps/server/node_modules/xlsx/xlsx.mjs";

const PLAYWRIGHT_RUNTIME =
  "/Users/johnny/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs";
const { chromium } = await import(PLAYWRIGHT_RUNTIME);

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:5173";
const adminAccount = process.env.E2E_ADMIN_ACCOUNT ?? "admin";
const adminPassword = process.env.E2E_ADMIN_PASSWORD ?? "123456";
const keepShots = process.env.E2E_KEEP_SCREENSHOTS === "1";

const stamp = String(Date.now());
const suffix = stamp.slice(-6);
const schoolName = `主流程测试学校${suffix}`;
const schoolCode = `9${stamp.slice(-9)}`;
const adminName = `主流程管理员${suffix}`;
const newAdminAccount = `e2eadmin${suffix}`;
const newAdminPassword = "E2eReview123";

// 上海时区当前学年起始年（9 月起算），与前端 suggestedAcademicYear 同口径。
const nowParts = new Intl.DateTimeFormat("en", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "numeric",
}).formatToParts(new Date());
const nowYear = Number(nowParts.find((p) => p.type === "year")?.value);
const nowMonth = Number(nowParts.find((p) => p.type === "month")?.value);
const entryYear = nowMonth < 9 ? nowYear - 1 : nowYear;
const academicYearName = `${entryYear}-${entryYear + 1}学年`;
const classDisplayName = `${entryYear}级(1)班`;
const studentNo = `E2E${stamp.slice(-8)}`;
const studentName = `主流程学生${suffix}`;
// 与出生日期一致且校验码正确（GB 11643）的居民身份证号，仅用于本地验收造数。
function residentIdNo() {
  const body = `33010620120506${String((Number(stamp) % 900) + 100)}`;
  const weights = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
  const codes = "10X98765432";
  const sum = [...body].reduce(
    (total, digit, index) =>
      total + (digit.codePointAt(0) - 48) * weights[index],
    0,
  );
  return body + codes[sum % 11];
}
const studentIdNo = residentIdNo();

/** Node 侧用已锁定 xlsx 依赖生成导入工作簿，避免页面内动态加载外部脚本。 */
function makeWorkbook(rows, sheetName) {
  const sheet = XLSX.utils.json_to_sheet(rows);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, sheetName);
  return XLSX.write(book, { type: "buffer", bookType: "xlsx" });
}

const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
page.on("response", (r) => {
  if (r.status() >= 500) errors.push(`http ${r.status()} ${r.url()}`);
});

let step = "启动";
async function shot(name) {
  const path = join(tmpdir(), `t180-${name}.png`);
  await page.waitForTimeout(1200);
  await page.screenshot({ path, fullPage: true });
  const text = await page
    .locator("body")
    .innerText()
    .catch(() => "");
  console.log(
    `\n=== ${name} (${step}) URL=${page.url()} shot=${path} ===\n${text.slice(0, 2500)}`,
  );
  return text;
}
function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function waitForBodyText(text, timeout = 60000) {
  await page.waitForFunction(
    (expected) => document.body?.innerText.includes(expected),
    text,
    { timeout },
  );
}

/** 走完一次真实导入向导：选文件 → 上传核对 → 确认 → 等待后台批次终态。 */
async function runImportWizard({
  title,
  filename,
  rows,
  sheetName,
  shotPrefix,
}) {
  await page.locator('input[aria-label="选择导入文件"]').setInputFiles({
    name: filename,
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: makeWorkbook(rows, sheetName),
  });
  await page.waitForTimeout(1200);
  const afterSelect = await page.locator("body").innerText();
  assert(
    afterSelect.includes(filename),
    `${title}：未显示已选文件 ${filename}`,
  );
  await page.getByRole("button", { name: "上传并核对数据" }).click();
  await waitForBodyText("确认导入可用的 1 行", 120000);
  await shot(`${shotPrefix}-import-preview`);
  await page.getByRole("button", { name: "确认导入可用的 1 行" }).click();
  await page.waitForFunction(
    () =>
      document.body?.innerText.includes("完成") &&
      !document.body?.innerText.includes("正在导入…"),
    undefined,
    { timeout: 180000 },
  );
  const resultText = await shot(`${shotPrefix}-import-result`);
  assert(resultText.includes(`${title}完成`), `${title}：结果页未显示完成`);
  await page.getByRole("button", { name: "返回列表" }).first().click();
  await page.waitForTimeout(2500);
}

try {
  step = "登录平台管理员";
  await page.goto(`${base}/login`, {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });
  await page.waitForTimeout(800);
  const loginInputs = page.locator("input");
  await loginInputs.nth(0).fill(adminAccount);
  await loginInputs.nth(1).fill(adminPassword);
  await page.getByRole("button", { name: "登录" }).last().click();
  await page.waitForTimeout(2200);
  assert(
    page.url().includes("/modules") || page.url().includes("/m/"),
    `登录后未进入模块页：${page.url()}`,
  );
  await shot("01-modules");

  step = "选择平台管理模块";
  await page.getByText("平台管理", { exact: true }).first().click();
  await page.waitForTimeout(2500);
  assert(
    page.url().includes("/m/platform-admin"),
    `未进入平台管理模块：${page.url()}`,
  );
  const workbenchText = await shot("02-platform-workbench");
  assert(
    workbenchText.includes("机构管理"),
    "平台管理工作台未显示机构管理菜单",
  );

  step = "准备当前学年学期（导入前置）";
  await page.goto(`${base}/m/platform-admin/academic-years`, {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });
  await page.waitForTimeout(2500);
  let academicText = await page.locator("body").innerText();
  console.log("ACADEMIC_PAGE", academicText.slice(0, 1500));
  if (!academicText.includes(academicYearName)) {
    await page.getByRole("button", { name: "新建学年" }).click();
    await page.waitForTimeout(1500);
    await page
      .locator('input[placeholder="例如 2027"]')
      .fill(String(entryYear));
    await page.waitForTimeout(600);
    await page.getByRole("button", { name: "保存", exact: true }).click();
    await waitForBodyText(academicYearName, 60000).catch(() => undefined);
    await page.waitForTimeout(2000);
  }
  academicText = await page.locator("body").innerText();
  assert(
    academicText.includes(academicYearName),
    `学年页面未出现 ${academicYearName}`,
  );
  const setCurrentButton = page.locator(
    `button[aria-label="设置${academicYearName}当前学期"]`,
  );
  const alreadyCurrent = academicText.includes(`${academicYearName} 第一学期`);
  if (!alreadyCurrent && (await setCurrentButton.count()) > 0) {
    await setCurrentButton.first().click();
    await page.waitForTimeout(1500);
    const menu = page.locator('[role="menu"]');
    await menu.first().waitFor({ timeout: 10000 });
    await menu.getByText("第一学期", { exact: true }).first().click();
    await page.waitForTimeout(1500);
    await page.getByRole("button", { name: "确认设为当前" }).click();
    await page.waitForTimeout(2500);
  }
  const academicAfter = await page.locator("body").innerText();
  assert(academicAfter.includes("当前学年"), "未成功设置当前学年学期");
  await shot("02b-academic-current");

  step = "进入学校开通并走完六步";
  await page.goto(`${base}/m/platform-admin/school-onboarding`, {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });
  await page.waitForTimeout(1800);
  await page.getByRole("button", { name: "开通学校" }).first().click();
  await page.waitForTimeout(1500);
  await page.locator('input[placeholder*="学校全称"]').fill(schoolName);
  await page.locator('input[placeholder*="10位"]').fill(schoolCode);
  await page.locator('button[aria-label="所属地区"]').click();
  await page.waitForTimeout(1500);
  await page
    .locator(".region-picker-popover")
    .getByText("北京市", { exact: true })
    .first()
    .click();
  await page.waitForTimeout(1000);
  await page.getByRole("button", { name: "保存并下一步" }).click();
  await page.waitForTimeout(1800);
  await page.getByText("小学", { exact: true }).first().click();
  await page.waitForTimeout(700);
  await page.getByRole("button", { name: "保存并下一步" }).click();
  await page.waitForTimeout(1800);
  await shot("03-onboarding-step3");
  await page.getByRole("button", { name: "保存服务方案" }).click();
  await page.waitForTimeout(1800);
  await page.getByRole("button", { name: "确认开通", exact: true }).click();
  await page.waitForSelector('input[placeholder="请输入姓名"]', {
    timeout: 180000,
  });
  await page.waitForTimeout(1200);
  await shot("04-onboarding-step5");
  await page.locator('input[placeholder="请输入姓名"]').fill(adminName);
  await page.locator('input[placeholder*="已有账号"]').fill(newAdminAccount);
  await page.getByRole("button", { name: "设置学校管理员" }).click();
  await page.waitForTimeout(2200);
  await shot("05-credentials");
  await page.getByRole("button", { name: "我已记录" }).click();
  await page.waitForTimeout(1500);
  const step6Text = await shot("06-onboarding-step6");
  assert(step6Text.includes("批量导入行政班"), "第⑥步未显示批量导入行政班");
  await page.getByRole("button", { name: "完成开通" }).click();
  await page.waitForTimeout(2500);
  const doneText = await page.locator("body").innerText();
  assert(doneText.includes("学校开通已完成"), "完成开通后未显示已完成");

  step = "新管理员首次登录与改密";
  // 仍保留平台管理员会话时访问 /login 会被重定向到模块页，必须先真实退出。
  // 工作台顶栏是头像下拉菜单项，模块页有独立按钮；先回模块页再点按钮。
  await page.goto(`${base}/modules`, {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });
  await page.waitForTimeout(2000);
  await page.getByRole("button", { name: "退出登录" }).click();
  await page.waitForTimeout(2500);
  await page.goto(`${base}/login`, {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });
  await page.waitForTimeout(800);
  await page.waitForSelector("input", { timeout: 30000 });
  const li2 = page.locator("input");
  await li2.nth(0).fill(newAdminAccount);
  await li2.nth(1).fill("123456");
  await page.getByRole("button", { name: "登录" }).last().click();
  await page.waitForTimeout(2500);
  assert(
    page.url().includes("/change-password"),
    `新管理员未进入强制改密：${page.url()}`,
  );
  const pwInputs = page.locator('input[type="password"]');
  await pwInputs.nth(0).fill("123456");
  await pwInputs.nth(1).fill(newAdminPassword);
  await page.getByRole("button", { name: "保存并继续" }).click();
  await page.waitForTimeout(2500);
  const orgText = await page.locator("body").innerText();
  assert(orgText.includes(schoolName), "改密后未显示新建学校组织");
  await page.getByText(schoolName, { exact: true }).first().click();
  await page.waitForTimeout(2500);
  const schoolText = await page.locator("body").innerText();
  assert(schoolText.includes("学生管理"), "新学校工作台未显示学生管理菜单");
  await shot("07-school-workbench");

  step = "学生导入：先建行政班再导入学生";
  // 先在班级管理导入一个行政班：名称直接用“{入学年}级(1)班”，
  // 与服务端学生导入按显示名匹配一致。
  await page.goto(`${base}/m/base/classes`, {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });
  await page.waitForTimeout(2500);
  const classesText = await page.locator("body").innerText();
  console.log("CLASSES_PAGE", classesText.slice(0, 2000));
  assert(
    !classesText.includes("尚未设置当前学年学期"),
    "班级页仍缺少当前学年学期",
  );
  await shot("08-classes-before-import");
  await page.getByRole("button", { name: "导入", exact: true }).first().click();
  await page.waitForTimeout(2000);
  await runImportWizard({
    title: "批量导入行政班",
    filename: `行政班-${suffix}.xlsx`,
    sheetName: "行政班",
    shotPrefix: "09-class",
    rows: [
      {
        学段: "1",
        入学年份: String(entryYear),
        班号: "1",
        名称: classDisplayName,
      },
    ],
  });

  // 再在学生管理导入一名学生（班级按显示名匹配）。
  step = "学生导入：导入学生并回列表断言";
  await page.goto(`${base}/m/base/students`, {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });
  await page.waitForTimeout(2500);
  const studentsText = await page.locator("body").innerText();
  console.log("STUDENTS_PAGE", studentsText.slice(0, 2000));
  assert(
    !studentsText.includes("尚未设置当前学年学期"),
    "学生页仍缺少当前学年学期",
  );
  await shot("08-students-before-import");
  await page.getByRole("button", { name: "导入", exact: true }).first().click();
  await page.waitForTimeout(2000);
  await runImportWizard({
    title: "批量导入学生",
    filename: `学生-${suffix}.xlsx`,
    sheetName: "学生",
    shotPrefix: "10-student",
    rows: [
      {
        学号: studentNo,
        姓名: studentName,
        性别: "女",
        出生日期: "2012-05-06",
        证件类型: "resident_id",
        证件号: studentIdNo,
        班级显示名: classDisplayName,
      },
    ],
  });

  // 回列表按学号检索，确认学生真实落库且可见。
  await page.locator('input[placeholder="姓名或学号"]').fill(studentNo);
  await page.waitForTimeout(2500);
  const afterImportText = await page.locator("body").innerText();
  console.log("STUDENTS_AFTER_IMPORT", afterImportText.slice(0, 2500));
  assert(
    afterImportText.includes(studentNo),
    `学生列表未出现导入学号 ${studentNo}`,
  );
  assert(afterImportText.includes(studentName), "学生列表未出现导入学生姓名");
  assert(
    afterImportText.includes(classDisplayName),
    "学生列表未显示所属行政班",
  );
  await shot("11-students-after-import");

  console.log(
    "RESULT",
    JSON.stringify({
      schoolName,
      schoolCode,
      newAdminAccount,
      academicYearName,
      classDisplayName,
      studentNo,
      studentName,
    }),
  );
  console.log("ERRORS", JSON.stringify(errors.slice(0, 40)));
  assert(errors.length === 0, `页面错误：${errors.join(" | ")}`);
  console.log("T180_MAIN_FLOW_OK", keepShots ? "" : "(截图在系统临时目录)");
} catch (error) {
  console.log(`FAILED step=${step}: ${error.message}`);
  await shot("99-failed").catch(() => undefined);
  console.log("ERRORS", JSON.stringify(errors.slice(0, 40)));
  process.exitCode = 1;
} finally {
  await browser.close();
}
