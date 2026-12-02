import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import type { ImportSkippedRow, OutboxReference } from "@smart-sport/contracts";
import {
  type IdentityContext,
  IdentityContextService,
} from "../../platform/identity-context/index.js";
import { OutboxConsumerService } from "../outbox/index.js";
import { ImportUndoApplier } from "./import-undo-applier.js";
import {
  type ImportBatchRow,
  ImportsRepository,
  type ImportTransaction,
} from "./imports.repository.js";

/**
 * 导入撤销的 worker 执行器：请求线程只把批次置为 undoing 并投递事件，
 * 这里在目标事务内逐条软删除本批新增记录，并把批次收敛到终态。
 */
@Injectable()
export class ImportsUndoExecutionService {
  constructor(
    @Inject(ImportsRepository) private readonly batches: ImportsRepository,
    @Inject(ImportUndoApplier) private readonly applier: ImportUndoApplier,
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService,
    @Inject(OutboxConsumerService)
    private readonly consumer: OutboxConsumerService,
  ) {}

  async execute(reference: OutboxReference) {
    if (reference.datasource !== "default") throw new Error("导入事件来源无效");
    const event = await this.consumer.read("import.undo.requested", reference);
    const batchId = event.payload.recordId;
    const batch = await this.batches.byId(batchId);
    if (batch?.status !== "undoing" || !batch.schoolId)
      return { skipped: true };
    const actor = await this.contexts.load(batch.identityId, "admin");
    try {
      return await this.consumer.consume(
        "default",
        "import.undo.finish",
        event.topic,
        reference,
        async (tx) => {
          const locked = await this.batches.lockById(tx, batchId);
          if (locked?.status !== "undoing") return { skipped: true };
          const skipped: ImportSkippedRow[] = [];
          const undoneCount = await this.applier.apply(
            tx,
            locked,
            actor,
            skipped,
          );
          const finished = await this.batches.finishUndo(tx, {
            id: locked.id,
            identityId: locked.identityId,
            orgId: locked.orgId,
            version: locked.version,
            undoneCount,
            skipped,
          });
          if (!finished) throw new Error("导入批次状态已变化");
          await this.audit(tx, locked, actor, undoneCount, skipped);
          return { undoneCount, skippedCount: skipped.length };
        },
      );
    } catch (error) {
      // 事务已回滚，把批次退回 done 让用户可以再次发起撤销。
      await this.batches.revertUndo(batchId, batch.identityId).catch(() => {});
      throw error;
    }
  }

  private audit(
    tx: ImportTransaction,
    batch: ImportBatchRow,
    actor: IdentityContext,
    undoneCount: number,
    skipped: ImportSkippedRow[],
  ) {
    return this.batches.audit(tx, {
      id: randomUUID(),
      userId: actor.userId,
      identityId: batch.identityId,
      orgId: batch.orgId,
      schoolId: batch.schoolId,
      action: "import.undo",
      targetType: "import_batch",
      targetId: batch.id,
      changes: {
        feature: batch.feature,
        undoneCount,
        skipped: skipped.map((row) => row.id),
      },
      ip: "import",
      userAgent: "import",
      traceId: randomUUID(),
      createdAt: new Date(),
    });
  }
}
