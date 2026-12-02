import type { ImportPreviewRow } from "@smart-sport/contracts";
import * as XLSX from "xlsx";

export type ImportFailure = {
  row: number;
  values: Record<string, string>;
  reason: string;
};

/**
 * 失败行文件沿用原表头并追加“错误原因”列，用户修改后可直接重新上传；
 * 只包含本批未能写入的行，不包含已成功导入的数据。
 */
export function buildFailureWorkbook(
  rows: readonly ImportPreviewRow[],
  failures: readonly ImportFailure[],
): Buffer {
  const headers: string[] = [];
  for (const row of rows)
    for (const header of Object.keys(row.values))
      if (!headers.includes(header)) headers.push(header);
  const data: string[][] = [["原行号", ...headers, "错误原因"]];
  for (const failure of failures)
    data.push([
      String(failure.row),
      ...headers.map((header) => failure.values[header] ?? ""),
      failure.reason,
    ]);
  const sheet = XLSX.utils.aoa_to_sheet(data);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "失败行");
  return XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
