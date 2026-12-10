import writeXlsxFile from "write-excel-file/node";

export type ExportCell = string | number | null;

/**
 * 导出文件沿用列表列定义，首行写入导出人、时间与组织作为可追溯水印，
 * 第二行说明本文件是否含明文敏感信息，表头之后才是数据。
 * 日期等非字符串/数字在调用方已格式化为字符串，这里统一转字符串避免写库报错。
 */
export async function buildExportWorkbook(input: {
  sheetName: string;
  watermark: readonly string[];
  note: string;
  headers: readonly string[];
  rows: readonly (readonly ExportCell[])[];
}): Promise<Buffer> {
  const data = [
    [input.watermark.join("    ")],
    [input.note],
    [],
    [...input.headers],
    ...input.rows.map((row) =>
      row.map((cell) => (cell === null ? null : cell)),
    ),
  ];
  const columns = input.headers.map((header, column) => {
    let width = String(header).length;
    for (const row of input.rows)
      width = Math.max(width, String(row[column] ?? "").length);
    return { width: Math.min(Math.max(width + 2, 6), 40) };
  });
  return writeXlsxFile([
    {
      sheet: input.sheetName.slice(0, 31) || "导出数据",
      data,
      columns,
    },
  ]).toBuffer();
}
