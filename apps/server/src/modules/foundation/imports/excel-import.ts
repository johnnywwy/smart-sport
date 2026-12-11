import {
  type ImportFeature,
  type ImportPreview,
  importPreviewSchema,
  MAX_IMPORT_ROWS,
} from "@smart-sport/contracts";
import readXlsxFile from "read-excel-file/node";

const requiredHeaders: Record<ImportFeature, readonly string[]> = {
  class: ["学段", "入学年份", "班号"],
  student: ["学号", "姓名", "性别", "出生日期", "证件类型", "证件号"],
  teacher: ["姓名", "性别", "手机号", "任教班级"],
  "teaching-class": ["教学班名称"],
  college: ["学院名称"],
  major: ["专业名称", "所属学院"],
  score: ["学号", "姓名", "项目编码", "原始成绩"],
};

const duplicateHeader: Partial<Record<ImportFeature, string>> = {
  class: "班号",
  student: "学号",
  teacher: "姓名",
  "teaching-class": "教学班名称",
  college: "学院名称",
  major: "专业名称",
  // 成绩防重按“学号+项目编码”组合：同一学生不同项目合法，文件名内重复才拦。
  score: "学号\u0001项目编码",
};

function text(value: unknown) {
  return value === null || value === undefined ? "" : String(value).trim();
}

function extension(filename: string): "xlsx" {
  const suffix = filename.toLowerCase().split(".").pop();
  if (suffix === "xls")
    throw new Error(
      "不再支持 .xls 老格式，请在表格软件中另存为 .xlsx 后重新上传",
    );
  if (suffix !== "xlsx") throw new Error("仅支持 .xlsx 文件");
  return suffix;
}

export async function parseImportWorkbook(
  buffer: Buffer,
  filename: string,
  feature: ImportFeature,
): Promise<ImportPreview> {
  extension(filename);
  const sheets = await readXlsxFile(buffer);
  const firstSheet = sheets[0];
  if (!firstSheet) throw new Error("工作簿中没有可读取的工作表");
  const rows: unknown[][] = firstSheet.data.map((row) => [...row]);
  const headerRow = (rows.shift() ?? []).map(text);
  if (headerRow.length === 0 || headerRow.every((value) => value === ""))
    throw new Error("导入文件缺少表头");
  const headerIndex = new Map(
    headerRow.map((header, index) => [header, index] as const),
  );
  const missing = requiredHeaders[feature].filter(
    (header) => !headerIndex.has(header),
  );
  if (
    feature === "student" &&
    !(
      headerIndex.has("班级显示名") ||
      (headerIndex.has("学段") &&
        headerIndex.has("入学年份") &&
        headerIndex.has("班号"))
    )
  )
    throw new Error(
      "缺少必填列：学生导入需提供班级显示名，或学段、入学年份、班号",
    );
  if (missing.length > 0) throw new Error(`缺少必填列：${missing.join("、")}`);
  if (rows.length > MAX_IMPORT_ROWS)
    throw new Error(`导入行数不能超过 ${MAX_IMPORT_ROWS} 行`);

  const duplicateColumn = duplicateHeader[feature];
  const seen = new Set<string>();
  const previewRows = rows.map((raw, index) => {
    const values: Record<string, string> = {};
    for (const [header, column] of headerIndex)
      values[header] = text(raw[column]);
    const errors: string[] = [];
    for (const header of requiredHeaders[feature]) {
      if (!values[header]) errors.push(`${header}不能为空`);
    }
    if (feature === "student") {
      const byName = values.班级显示名 ?? "";
      const byParts = [values.学段, values.入学年份, values.班号].every(
        Boolean,
      );
      if (!byName && !byParts) errors.push("班级信息不能为空");
    }
    if (feature === "score") {
      const raw = values.原始成绩 ?? "";
      if (raw !== "" && (!Number.isFinite(Number(raw)) || Number(raw) < 0))
        errors.push("原始成绩必须是非负数");
      const published = values.是否发布 ?? "";
      if (published !== "" && published !== "是" && published !== "否")
        errors.push("是否发布只能填是或否");
    }
    const duplicateValue = duplicateColumn
      ? duplicateColumn
          .split("\u0001")
          .map((header) => values[header] ?? "")
          .join("\u0001")
      : "";
    const duplicate =
      duplicateValue !== "" && seen.has(duplicateValue.toLowerCase());
    if (duplicate && duplicateColumn)
      errors.push(`${duplicateColumn.split("\u0001").join("+")}在文件内重复`);
    if (duplicateValue !== "") seen.add(duplicateValue.toLowerCase());
    return {
      row: index + 2,
      status:
        errors.length > 0 ? (duplicate ? "duplicate" : "invalid") : "valid",
      values,
      errors,
    } as const;
  });
  const valid = previewRows.filter((row) => row.status === "valid").length;
  const invalid = previewRows.filter((row) => row.status === "invalid").length;
  const duplicate = previewRows.filter(
    (row) => row.status === "duplicate",
  ).length;
  return importPreviewSchema.parse({
    feature,
    filename,
    extension: extension(filename),
    total: previewRows.length,
    valid,
    invalid,
    duplicate,
    rows: previewRows,
  });
}
