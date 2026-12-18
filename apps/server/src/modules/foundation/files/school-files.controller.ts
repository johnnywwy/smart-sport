import {
  Body,
  Controller,
  Get,
  Header,
  Inject,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { ApiBody, ApiConsumes } from "@nestjs/swagger";
import {
  fileDownloadSchema,
  fileUploadFieldsSchema,
  ropePhotoStoredFileSchema,
  schoolFileParamsSchema,
  schoolFileUploadParamsSchema,
  schoolPhotoUploadFieldsSchema,
  storedFileSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { SchoolScoped } from "../../../core/school-scoped.js";
import { Idempotent } from "../../../idempotency.js";
import {
  ApiZodResponse,
  ZodRequest,
  ZodRoutePipe,
} from "../../../zod-route.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import type { UploadFile } from "./excel-file.js";
import { FileBoundaryGuard } from "./file-boundary.guard.js";
import {
  excelUploadInterceptor,
  fileMultipartBody,
  fileUploadScope,
  photoMultipartBody,
} from "./file-upload.js";
import { FilesService } from "./files.service.js";
@Controller("api/v1/schools/:schoolId/files")
@SchoolScoped({ kind: "own-file" })
@UseGuards(FileBoundaryGuard)
export class SchoolFilesController {
  constructor(
    @Inject(FilesService) private readonly service: FilesService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}
  @Header("Cache-Control", "no-store")
  @Post()
  @Idempotent("files.upload", fileUploadScope)
  @UseInterceptors(excelUploadInterceptor)
  @ApiConsumes("multipart/form-data")
  @ApiBody(fileMultipartBody)
  @ApiZodResponse(
    201,
    successResponseSchema(storedFileSchema),
    "上传本校个人Excel暂存文件",
  )
  upload(
    @ZodRequest("params", schoolFileUploadParamsSchema) params: {
      schoolId: string;
    },
    @Body(new ZodRoutePipe(fileUploadFieldsSchema)) _fields: {
      purpose: "import" | "rope-attendance-photo";
    },
    @UploadedFile() file: UploadFile | undefined,
  ) {
    if (_fields.purpose === "rope-attendance-photo") {
      return this.service.uploadPhoto(
        this.cls.get<IdentityContext>("identityContext"),
        params.schoolId,
        file,
      );
    }
    return this.service.upload(
      this.cls.get<IdentityContext>("identityContext"),
      params.schoolId,
      file,
    );
  }
  /** 考勤照片专用入口：与 Excel 入口分开声明响应契约，避免图片被误走表格校验。 */
  @Post("rope-attendance-photo")
  @Idempotent("files.photo.upload", fileUploadScope)
  @UseInterceptors(excelUploadInterceptor)
  @ApiConsumes("multipart/form-data")
  @ApiBody(photoMultipartBody)
  @ApiZodResponse(
    201,
    successResponseSchema(ropePhotoStoredFileSchema),
    "上传跳绳考勤照片",
  )
  uploadPhoto(
    @ZodRequest("params", schoolFileUploadParamsSchema) params: {
      schoolId: string;
    },
    @Body(new ZodRoutePipe(schoolPhotoUploadFieldsSchema)) _fields: {
      purpose: "rope-attendance-photo";
    },
    @UploadedFile() file: UploadFile | undefined,
  ) {
    return this.service.uploadPhoto(
      this.cls.get<IdentityContext>("identityContext"),
      params.schoolId,
      file,
    );
  }
  @Header("Cache-Control", "no-store")
  @Get(":id/url")
  @ApiZodResponse(
    200,
    successResponseSchema(fileDownloadSchema),
    "签发本校本人文件下载链接",
  )
  download(
    @ZodRequest("params", schoolFileParamsSchema) params: {
      schoolId: string;
      id: string;
    },
  ) {
    return this.service.download(
      this.cls.get<IdentityContext>("identityContext"),
      params.schoolId,
      params.id,
    );
  }
}
