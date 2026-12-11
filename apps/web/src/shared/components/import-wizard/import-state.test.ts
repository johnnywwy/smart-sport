import type { ImportPreview } from "@smart-sport/contracts";
import { expect, it } from "vitest";
import {
  canConfirm,
  confirmBlockedReason,
  IMPORT_MAX_BYTES,
  importFeatureMeta,
  previewRowStatusLabel,
  templateHeaderLine,
  validateImportFile,
} from "./import-state";

const preview = (overrides: Partial<ImportPreview>): ImportPreview => ({
  feature: "student",
  filename: "学生.xlsx",
  extension: "xlsx",
  total: 3,
  valid: 3,
  invalid: 0,
  duplicate: 0,
  rows: [],
  ...overrides,
});

it("上传校验只接受 xlsx、拒绝 xls 老格式且限制 20MB", () => {
  expect(validateImportFile({ name: "学生.xlsx", size: 1024 })).toBeNull();
  expect(validateImportFile({ name: "学生.xls", size: 1024 })).toContain(
    "另存为 .xlsx",
  );
  expect(validateImportFile({ name: "学生.csv", size: 1024 })).toContain(
    ".xlsx",
  );
  expect(
    validateImportFile({ name: "学生.xlsx", size: IMPORT_MAX_BYTES + 1 }),
  ).toContain("20 MB");
  expect(validateImportFile({ name: "学生.xlsx", size: 0 })).toContain("空");
});

it("确认导入只在没有错误和重复行时可用", () => {
  expect(canConfirm(preview({}))).toBe(true);
  expect(canConfirm(preview({ valid: 2, invalid: 1 }))).toBe(false);
  expect(canConfirm(preview({ valid: 2, duplicate: 1 }))).toBe(false);
  expect(canConfirm(preview({ valid: 0, total: 0 }))).toBe(false);
  expect(confirmBlockedReason(preview({}))).toBeNull();
  expect(confirmBlockedReason(preview({ valid: 2, invalid: 1 }))).toContain(
    "1 行",
  );
  expect(confirmBlockedReason(preview({ valid: 0, total: 0 }))).toContain(
    "没有可导入的行",
  );
});

it("每种导入都声明必填列与规则，教学班与学生要求学年学期", () => {
  expect(importFeatureMeta.student.requiresCalendar).toBe(true);
  expect(importFeatureMeta.class.requiresCalendar).toBe(true);
  expect(importFeatureMeta["teaching-class"].requiresCalendar).toBe(true);
  expect(importFeatureMeta.teacher.requiresCalendar).toBe(false);
  expect(templateHeaderLine(importFeatureMeta.student)).toContain("证件号");
  expect(importFeatureMeta.teacher.permission).toBe("school:teacher:import");
  expect(previewRowStatusLabel("duplicate")).toBe("文件内重复");
  expect(previewRowStatusLabel("valid")).toBe("可导入");
});
