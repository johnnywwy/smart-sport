import * as XLSX from "xlsx";

export type ExportCell = string | number | null;

/**
 * 导出文件沿用列表列定义，首行写入导出人、时间与组织作为可追溯水印，
 * 第二行说明本文件是否含明文敏感信息，表头之后才是数据。
 */
export function buildExportWorkbook(input: {
  sheetName: string;
  watermark: readonly string[];
  note: string;
  headers: readonly string[];
  rows: readonly (readonly ExportCell[])[];
}): Buffer {
  const data: ExportCell[][] = [
    [input.watermark.join("    ")],
    [input.note],
    [],
    [...input.headers],
    ...input.rows.map((row) => [...row]),
  ];
  const sheet = XLSX.utils.aoa_to_sheet(data);
  const widths = input.headers.map((header, column) => {
    let width = String(header).length;
    for (const row of input.rows)
      width = Math.max(width, String(row[column] ?? "").length);
    return { wch: Math.min(Math.max(width + 2, 6), 40) };
  });
  sheet["!cols"] = widths;
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    book,
    sheet,
    input.sheetName.slice(0, 31) || "导出数据",
  );
  return XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
