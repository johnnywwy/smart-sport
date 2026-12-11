import { describe, expect, it } from "vitest";
import writeXlsxFile from "write-excel-file/node";
import { parseImportWorkbook } from "../../src/modules/foundation/imports/excel-import.js";

async function workbook(rows: unknown[][]) {
  return writeXlsxFile([{ sheet: "学生", data: rows as never }]).toBuffer();
}

describe("excel import preview", () => {
  it("解析 xlsx 表头、必填项和文件内重复行", async () => {
    const result = await parseImportWorkbook(
      await workbook([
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

  it("解析学院与专业模板表头并识别重复", async () => {
    const colleges = await parseImportWorkbook(
      await workbook([
        ["学院名称", "排序"],
        ["体育学院", "1"],
        ["体育学院", "2"],
      ]),
      "学院.xlsx",
      "college",
    );
    expect(colleges.valid).toBe(1);
    expect(colleges.duplicate).toBe(1);
    const majors = await parseImportWorkbook(
      await workbook([
        ["专业名称", "所属学院"],
        ["体育教育", "体育学院"],
        ["新专业", ""],
      ]),
      "专业.xlsx",
      "major",
    );
    expect(majors.valid).toBe(1);
    expect(majors.invalid).toBe(1);
    await expect(
      parseImportWorkbook(
        await workbook([["专业名称"], ["体育教育"]]),
        "专业.xlsx",
        "major",
      ),
    ).rejects.toThrow("缺少必填列");
  });

  it("缺少必填列被拒，xls 老格式直接拒绝并提示转存", async () => {
    await expect(
      parseImportWorkbook(
        await workbook([["学号"], ["S001"]]),
        "学生.xlsx",
        "student",
      ),
    ).rejects.toThrow("缺少必填列");
    await expect(
      parseImportWorkbook(
        Buffer.from("d0cf11e0a1b11ae1", "hex"),
        "教学班.xls",
        "teaching-class",
      ),
    ).rejects.toThrow("另存为 .xlsx");
  });
});
