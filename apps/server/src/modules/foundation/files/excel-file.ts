import { createHash } from "node:crypto";
import { FileTypeValidator } from "@nestjs/common";
import { MAX_UPLOAD_BYTES } from "@smart-sport/contracts";
import { ApiException, invalidRequest } from "../../../api-response.js";

export type UploadFile = {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
};
const xlsxMime =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const xlsxValidator = new FileTypeValidator({ fileType: xlsxMime });
const bad = () => invalidRequest([{ path: ["file"] }]);

/** 历史 `.xls` 老格式不再接受：当前解析库只支持 `.xlsx`，改后缀的复合文档同样拒绝。 */
function isXls(buffer: Buffer) {
  return (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).toString("hex") === "d0cf11e0a1b11ae1"
  );
}

/** 文件格式检测不信任客户端MIME；此处不解压业务数据、不执行宏或公式。 */
export async function validateExcelFile(file: UploadFile | undefined) {
  if (!file?.buffer?.length || file.size !== file.buffer.length) throw bad();
  if (file.buffer.length > MAX_UPLOAD_BYTES) throw new ApiException(90006);
  const filename = file.originalname.normalize("NFC");
  if (
    !filename ||
    filename.length > 255 ||
    /[/\\]/.test(filename) ||
    [...filename].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)
  )
    throw bad();
  const extension = /\.([^.]+)$/.exec(filename)?.[1]?.toLowerCase();
  if (extension === "xls" || isXls(file.buffer)) {
    throw new ApiException(90001, {
      fields: {
        file: ["不再支持 .xls 老格式，请在表格软件中另存为 .xlsx 后重新上传"],
      },
    });
  }
  if (
    extension !== "xlsx" ||
    ![xlsxMime, "application/octet-stream"].includes(file.mimetype)
  )
    throw bad();
  const valid = await xlsxValidator.isValid(file);
  if (!valid) throw bad();
  return {
    filename,
    buffer: file.buffer,
    contentType: xlsxMime,
    size: file.buffer.length,
    sha256: createHash("sha256").update(file.buffer).digest("hex"),
  };
}
