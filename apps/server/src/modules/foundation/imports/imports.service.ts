import { Inject, Injectable } from "@nestjs/common";
import {
  type ImportBatch,
  type ImportCapabilities,
  type ImportConfirm,
  type ImportFeature,
  type ImportMutationResult,
  type ImportPreview,
  importBatchSchema,
  importCapabilitiesSchema,
  importMutationResultSchema,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { ApiException } from "../../../api-response.js";
import { ObjectStorage } from "../../../infra/storage/object-storage.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { FileAccessService, FilesRepository } from "../files/index.js";
import { NumbersService } from "../numbers/index.js";
import { OutboxService } from "../outbox/index.js";
import { TasksService } from "../tasks/index.js";
import { parseImportWorkbook } from "./excel-import.js";
import { importPermissionFor } from "./import-features.js";
import {
  type ImportBatchRow,
  ImportsRepository,
} from "./imports.repository.js";

const undoWindowMs = 24 * 60 * 60 * 1000;

@Injectable()
export class ImportsService {
  constructor(
    @Inject(FileAccessService) private readonly access: FileAccessService,
    @Inject(FilesRepository) private readonly files: FilesRepository,
    @Inject(ObjectStorage) private readonly storage: ObjectStorage,
    @Inject(ImportsRepository) private readonly batches: ImportsRepository,
    @Inject(NumbersService) private readonly numbers: NumbersService,
    @Inject(TasksService) private readonly tasks: TasksService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
  ) {}

  /**
   * 列表页据此决定是否展示导入入口；与预览、确认使用同一份功能级权限映射。
   * 只返回布尔值，不泄漏范围外的任何信息。
   */
  async capabilities(
    actor: IdentityContext,
    feature: ImportFeature,
  ): Promise<ImportCapabilities> {
    return importCapabilitiesSchema.parse({
      canImport: actor.permissions.has(importPermissionFor[feature]),
    });
  }

  async preview(
    actor: IdentityContext,
    schoolId: string,
    feature: ImportFeature,
    fileId: string,
  ): Promise<ImportPreview> {
    if (!actor.permissions.has(importPermissionFor[feature]))
      throw new ApiException(11101);
    const { context } = await this.access.snapshot(actor, schoolId);
    const file = await this.files.ownedById(
      fileId.toLowerCase(),
      context.identityId,
      context.orgId,
      schoolId.toLowerCase(),
    );
    if (!file) throw new ApiException(90004);
    const buffer = await this.storage.read(file.objectKey);
    return parseImportWorkbook(buffer, file.filename, feature);
  }

  /** 批次详情供导入向导轮询确认进度与失败行文件。 */
  async detail(
    actor: IdentityContext,
    schoolId: string,
    id: string,
  ): Promise<ImportBatch> {
    const { context } = await this.access.snapshot(actor, schoolId);
    const row = await this.batches.owned(
      id.toLowerCase(),
      context.identityId,
      context.orgId,
    );
    if (!row) throw new ApiException(90004);
    if (!actor.permissions.has(importPermissionFor[row.feature]))
      throw new ApiException(90004);
    return this.toBatch(row);
  }

  /**
   * 确认导入：请求线程只做权限、归属与文件校验，然后在一个事务内登记
   * 导入批次（importing）、任务中心任务与 outbox 事件；逐行写库由 worker 消费。
   */
  async confirm(
    actor: IdentityContext,
    schoolId: string,
    input: ImportConfirm,
  ): Promise<ImportMutationResult> {
    if (!input.feature || !input.fileId)
      throw new ApiException(90001, {
        fields: { fileId: ["确认导入必须指定文件和类型"] },
      });
    if (input.version !== 0) throw new ApiException(90002);
    const feature = input.feature;
    const fileId = input.fileId;
    if (!actor.permissions.has(importPermissionFor[feature]))
      throw new ApiException(11101);
    const { context } = await this.access.snapshot(actor, schoolId);
    const file = await this.files.ownedById(
      fileId.toLowerCase(),
      context.identityId,
      context.orgId,
      schoolId.toLowerCase(),
    );
    if (!file) throw new ApiException(90004);
    const preview = parseImportWorkbook(
      await this.storage.read(file.objectKey),
      file.filename,
      feature,
    );
    if (preview.invalid > 0 || preview.duplicate > 0)
      throw new ApiException(90001, {
        fields: { rows: ["预览中存在错误或重复行，请修正后重新上传"] },
      });
    if (feature !== "teacher" && (!input.academicYearId || !input.semesterId))
      throw new ApiException(90001, {
        fields: { academicYearId: ["导入必须指定学年和学期"] },
      });
    const now = new Date();
    return this.batches.transaction(async (tx) => {
      const task = await this.tasks.create(
        actor,
        { type: "import", schoolId },
        tx,
      );
      const row = await this.batches.create(
        {
          id: v7(),
          no: await this.numbers.next("import", tx),
          identityId: context.identityId,
          orgId: context.orgId,
          taskId: task.id,
          schoolId: schoolId.toLowerCase(),
          academicYearId:
            feature === "teacher" ? null : (input.academicYearId ?? null),
          semesterId: feature === "teacher" ? null : (input.semesterId ?? null),
          feature,
          fileId: file.id,
          status: "importing",
          total: preview.total,
          createdCount: 0,
          skippedCount: 0,
          createdIds: {},
          resultFileId: null,
          expiresAt: new Date(now.getTime() + undoWindowMs),
          confirmedBy: context.identityId,
          confirmedAt: now,
          createdBy: context.identityId,
          updatedBy: context.identityId,
        },
        tx,
      );
      await this.outbox.append(
        tx,
        {
          topic: "import.confirm.requested",
          schoolId: schoolId.toLowerCase(),
          payload: { recordId: row.id, version: row.version },
        },
        context.identityId,
      );
      return importMutationResultSchema.parse({
        id: row.id,
        version: row.version,
        failedCount: 0,
        resultFileId: null,
      });
    });
  }

  private toBatch(row: ImportBatchRow): ImportBatch {
    const allowed: ImportBatch["allowedActions"] = [];
    if (row.status === "done" && row.expiresAt.getTime() > Date.now())
      allowed.push("undo");
    return importBatchSchema.parse({
      id: row.id,
      no: row.no,
      feature: row.feature,
      fileId: row.fileId,
      status: row.status,
      total: row.total,
      createdCount: row.createdCount,
      updatedCount: row.updatedCount,
      skippedCount: row.skippedCount,
      resultFileId: row.resultFileId,
      expiresAt: row.expiresAt.toISOString(),
      version: row.version,
      allowedActions: allowed,
    });
  }
}
