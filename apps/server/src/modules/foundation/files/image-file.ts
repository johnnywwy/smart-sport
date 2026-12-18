import { createHash } from "node:crypto";
import { ApiException, invalidRequest } from "../../../api-response.js";
import type { UploadFile } from "./excel-file.js";

export const MAX_ATTENDANCE_PHOTO_BYTES = 10 * 1024 * 1024;

const bad = () => invalidRequest([{ path: ["file"] }]);

const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * 只认真实图片魔数（JPEG/PNG/WebP），不信任客户端 MIME 与扩展名；
 * 考勤照片只存本校私有桶留档，不生成公开链接。
 */
function sniff(buffer: Buffer): { contentType: string; ext: string } | null {
  if (
    buffer.length >= 8 &&
    pngSignature.every((value, index) => buffer[index] === value)
  )
    return { contentType: "image/png", ext: "png" };
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8)
    return { contentType: "image/jpeg", ext: "jpg" };
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  )
    return { contentType: "image/webp", ext: "webp" };
  return null;
}

export async function validateAttendancePhoto(file: UploadFile | undefined) {
  if (!file?.buffer?.length || file.size !== file.buffer.length) throw bad();
  if (file.buffer.length > MAX_ATTENDANCE_PHOTO_BYTES)
    throw new ApiException(90006);
  const filename = file.originalname.normalize("NFC");
  if (
    !filename ||
    filename.length > 255 ||
    /[/\\]/.test(filename) ||
    [...filename].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)
  )
    throw bad();
  const detected = sniff(file.buffer);
  if (!detected) throw bad();
  if (
    file.mimetype &&
    ![detected.contentType, "application/octet-stream"].includes(file.mimetype)
  )
    throw bad();
  return {
    filename,
    buffer: file.buffer,
    contentType: detected.contentType,
    size: file.buffer.length,
    sha256: createHash("sha256").update(file.buffer).digest("hex"),
  };
}
