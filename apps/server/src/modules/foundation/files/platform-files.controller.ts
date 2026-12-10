import { Controller, Get, Header, Inject, UseGuards } from "@nestjs/common";
import {
  fileDownloadSchema,
  fileParamsSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { FileBoundaryGuard } from "./file-boundary.guard.js";
import { FilesService } from "./files.service.js";

/**
 * 平台级导出产物下载：产物没有学校归属，只能由导出本人的非学校身份下载。
 * 复用同一套归属与有效期校验，不另开绕过文件边界的下载路径。
 */
@Controller("api/v1/platform/files")
@UseGuards(FileBoundaryGuard)
export class PlatformFilesController {
  constructor(
    @Inject(FilesService) private readonly service: FilesService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}
  @Header("Cache-Control", "no-store")
  @Get(":id/url")
  @ApiZodResponse(
    200,
    successResponseSchema(fileDownloadSchema),
    "签发平台导出产物临时下载链接",
  )
  download(@ZodRequest("params", fileParamsSchema) params: { id: string }) {
    return this.service.download(
      this.cls.get<IdentityContext>("identityContext"),
      null,
      params.id,
    );
  }
}
