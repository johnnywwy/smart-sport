/**
 * biome-ignore-all lint/performance/useDomNodeTextContent: 验收需要读取渲染后的可见文本进行断言。
 * biome-ignore-all lint/suspicious/noUndeclaredEnvVars: E2E 环境变量仅供测试工程读取。
 * T-180 主流程端到端测试（正式 Playwright 工程）。
 *
 * 覆盖：登录 → 选择模块 → 模块工作台 → 学校开通六步（试用）→
 * 新管理员首次改密并进入新学校工作台 → 导入行政班 → 导入学生并回列表断言。
 * 若库里还没有当前学年，先用平台管理员在“学年学期”页面真实新建并设为当前，
 * 不直写数据库。导入 .xlsx 由 apps/server 已锁定的 write-excel-file 在 Node 侧生成。
 *
 * 本地运行（需先起隔离服务栈，见 playwright.config.ts 的 webServer 与
 * scripts/e2e-stack.sh）：pnpm exec playwright test
 * CI 运行：.github/workflows/ci.yml 的 e2e job 自备空库服务端到端。
 */
import { expect, test } from "@playwright/test";
import writeXlsxFile from "../../apps/server/node_modules/write-excel-file/node/index.js";

const adminAccount = process.env.E2E_ADMIN_ACCOUNT ?? "admin";
const adminPassword = process.env.E2E_ADMIN_PASSWORD ?? "123456";

const stamp = String(Date.now());
const suffix = stamp.slice(-6);
const schoolName = `主流程测试学校${suffix}`;
const schoolCode = `9${stamp.slice(-9)}`;
const adminName = `主流程管理员${suffix}`;
const newAdminAccount = `e2eadmin${suffix}`;
const newAdminPassword = "E2eReview123";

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

async function makeWorkbook(rows, sheetName) {
  const headers = Object.keys(rows[0]);
  const data = [
    [...headers],
    ...rows.map((row) => headers.map((key) => row[key])),
  ];
  // toBuffer() 返回标准 Buffer；必须 await 后再投递，Promise 本身会被序列化坏。
  return Buffer.from(
    await writeXlsxFile([{ sheet: sheetName, data }]).toBuffer(),
  );
}

test.describe.configure({ mode: "serial" });

test("主流程：登录、开通学校、新管理员改密、导入班级与学生", async ({
  page,
}) => {
  test.setTimeout(600_000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("response", (r) => {
    if (r.status() >= 500) errors.push(`http ${r.status()} ${r.url()}`);
  });
  await page.setViewportSize({ width: 1440, height: 900 });

  async function shot(name) {
    await page.waitForTimeout(400);
    await page
      .screenshot({
        path: `test-results/t180-${name}.png`,
        fullPage: true,
      })
      .catch(() => undefined);
    return page
      .locator("body")
      .innerText()
      .catch(() => "");
  }
  function assert(condition, message) {
    expect(condition, message).toBeTruthy();
  }
  async function waitForBodyText(text, timeout = 60000) {
    await page.waitForFunction(
      (expected) => document.body?.innerText.includes(expected),
      text,
      { timeout },
    );
  }
  async function runImportWizard({ title, filename, rows, sheetName }) {
    await page.locator('input[aria-label="选择导入文件"]').setInputFiles({
      name: filename,
      mimeType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer: await makeWorkbook(rows, sheetName),
    });
    await page.waitForTimeout(1200);
    const afterSelect = await page.locator("body").innerText();
    assert(
      afterSelect.includes(filename),
      `${title}：未显示已选文件 ${filename}`,
    );
    await page.getByRole("button", { name: "上传并核对数据" }).click();
    await waitForBodyText("确认导入可用的 1 行", 120000);
    await page.getByRole("button", { name: "确认导入可用的 1 行" }).click();
    await page.waitForFunction(
      () =>
        document.body?.innerText.includes("完成") &&
        !document.body?.innerText.includes("正在导入…"),
      undefined,
      { timeout: 180000 },
    );
    const resultText = await page.locator("body").innerText();
    assert(resultText.includes(`${title}完成`), `${title}：结果页未显示完成`);
    await page.getByRole("button", { name: "返回列表" }).first().click();
    await page.waitForTimeout(2500);
  }
  await page.goto(`/login`, {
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
  await page.goto(`/m/platform-admin/academic-years`, {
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
  // 学年行直接标注“当前学年”，不能靠“学年名 第一学期”字符串判断（列是分开渲染的）。
  const alreadyCurrent = academicText.includes("当前学年");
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
  await page.goto(`/m/platform-admin/school-onboarding`, {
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
  // 仍保留平台管理员会话时访问 /login 会被重定向到模块页，必须先真实退出。
  // 工作台顶栏是头像下拉菜单项，模块页有独立按钮；先回模块页再点按钮。
  await page.goto(`/modules`, {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });
  await page.waitForTimeout(2000);
  await page.getByRole("button", { name: "退出登录" }).click();
  await page.waitForTimeout(2500);
  await page.goto(`/login`, {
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
  // 先在班级管理导入一个行政班：名称直接用“{入学年}级(1)班”，
  // 与服务端学生导入按显示名匹配一致。
  await page.goto(`/m/base/classes`, {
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
  await page.goto(`/m/base/students`, {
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
  expect(errors, `页面错误：${errors.join(" | ")}`).toEqual([]);
});
