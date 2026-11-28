import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { parseImportWorkbook } from "../../src/modules/foundation/imports/excel-import.js";

function workbook(rows: unknown[][], type: "xlsx" | "xls" = "xlsx") {
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "学生");
  return XLSX.write(book, { type: "buffer", bookType: type });
}

describe("excel import preview", () => {
  it("解析 xlsx 表头、必填项和文件内重复行", () => {
    const result = parseImportWorkbook(
      workbook([
        [
          "学号",
          "姓名",
          "性别",
          "出生日期",
          "证件类型",
          "证件号",
          "班级显示名",
        ],
        [
          "S001",
          "张三",
          "男",
          "2012-01-01",
          "居民身份证",
          "A001",
          "一年级(1)班",
        ],
        ["S001", "", "男", "2012-01-01", "居民身份证", "A002", "一年级(1)班"],
      ]),
      "学生导入.xlsx",
      "student",
    );
    expect(result.total).toBe(2);
    expect(result.valid).toBe(1);
    expect(result.duplicate).toBe(1);
    expect(result.rows[1]?.errors).toContain("姓名不能为空");
    expect(result.rows[1]?.errors).toContain("学号在文件内重复");
  });

  it("同时支持 xls 并拒绝缺少必填列", () => {
    expect(
      parseImportWorkbook(
        workbook([["教学班名称"], ["篮球班"]], "xls"),
        "教学班.xls",
        "teaching-class",
      ).valid,
    ).toBe(1);
    expect(() =>
      parseImportWorkbook(
        workbook([["学号"], ["S001"]]),
        "学生.xlsx",
        "student",
      ),
    ).toThrow("缺少必填列");
  });
});
