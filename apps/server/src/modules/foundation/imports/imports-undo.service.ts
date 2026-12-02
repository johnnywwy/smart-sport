import { Inject, Injectable } from "@nestjs/common";
import {
  type ImportBatch,
  type ImportUndo,
  importBatchStatusSchema,
} from "@smart-sport/contracts";
import { ApiException } from "../../../api-response.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { FileAccessService } from "../files/index.js";
import { OutboxService } from "../outbox/index.js";
import { toImportBatch } from "./import-batch-view.js";
import { importPermissionFor } from "./import-features.js";
import { ImportsRepository } from "./imports.repository.js";

/**
 * 撤销请求：请求线程只校验权限、归属与可撤销窗口，把批次置为 undoing
 * 并写入 outbox 事件；逐条软删除由 worker 消费执行。
 */
@Injectable()
export class ImportsUndoService {
  constructor(
    @Inject(FileAccessService) private readonly access: FileAccessService,
    @Inject(ImportsRepository) private readonly batches: ImportsRepository,
    @Inject(OutboxService) private readonly outbox: OutboxService,
  ) {}

  async request(
    actor: IdentityContext,
    schoolId: string,
    batchId: string,
    input: ImportUndo,
  ): Promise<ImportBatch> {
    const schoolKey = schoolId.toLowerCase();
    const id = batchId.toLowerCase();
    const { context } = await this.access.snapshot(actor, schoolKey);
    const batch = await this.batches.owned(
      id,
      context.identityId,
      context.orgId,
    );
    if (!batch || batch.schoolId !== schoolKey) throw new ApiException(90004);
    if (!actor.permissions.has(importPermissionFor[batch.feature]))
      throw new ApiException(11101);
    assertUndoable(batch.status, batch.expiresAt, batch.version, input.version);

    return this.batches.transaction(async (tx) => {
      const locked = await this.batches.lockOwned(
        tx,
        id,
        context.identityId,
        context.orgId,
      );
      if (!locked || locked.schoolId !== schoolKey)
        throw new ApiException(90004);
      assertUndoable(
        locked.status,
        locked.expiresAt,
        locked.version,
        input.version,
      );
      const marked = await this.batches.markUndoing(tx, {
        id,
        identityId: context.identityId,
        orgId: context.orgId,
        version: locked.version,
      });
      if (!marked) throw new ApiException(20302);
      await this.outbox.append(
        tx,
        {
          topic: "import.undo.requested",
          schoolId: schoolKey,
          payload: { recordId: marked.id, version: marked.version },
        },
        context.identityId,
      );
      return toImportBatch(marked);
    });
  }
}

function assertUndoable(
  status: string,
  expiresAt: Date,
  version: number,
  inputVersion: number,
) {
  const parsed = importBatchStatusSchema.safeParse(status);
  if (!parsed.success || parsed.data === "undone" || parsed.data === "undoing")
    throw new ApiException(20302);
  if (parsed.data !== "done") throw new ApiException(20302);
  if (expiresAt.getTime() < Date.now()) throw new ApiException(20301);
  if (version !== inputVersion) throw new ApiException(90002);
}
