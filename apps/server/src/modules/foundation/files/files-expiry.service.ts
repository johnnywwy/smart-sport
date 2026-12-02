import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from "@nestjs/common";
import { ObjectStorage } from "../../../infra/storage/object-storage.js";
import { FilesRepository } from "./files.repository.js";

const batchSize = 200;
const maxBatches = 20;

/**
 * 导出与导入失败行文件都在创建 24 小时后过期。清理任务按小时扫描，先删对象再删元数据；
 * 对象删除失败时保留记录等待下次重试，避免留下无法对账的孤儿对象。
 */
@Injectable()
export class FilesExpiryService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private timer?: ReturnType<typeof setInterval>;
  private pending: Promise<void> | undefined;
  private readonly logger = new Logger(FilesExpiryService.name);
  constructor(
    @Inject(FilesRepository) private readonly repository: FilesRepository,
    @Inject(ObjectStorage) private readonly storage: ObjectStorage,
  ) {}

  onApplicationBootstrap() {
    this.timer = setInterval(
      () => {
        void this.sweep().catch(() =>
          this.logger.error("过期文件清理失败，下一个周期重试"),
        );
      },
      60 * 60 * 1000,
    );
    this.timer.unref();
  }

  async onApplicationShutdown() {
    clearInterval(this.timer);
    await this.pending;
  }

  private sweep() {
    this.pending ??= this.run().finally(() => {
      this.pending = undefined;
    });
    return this.pending;
  }

  private async run() {
    for (let batch = 0; batch < maxBatches; batch += 1) {
      const rows = await this.repository.expired(batchSize);
      if (rows.length === 0) return;
      for (const row of rows) {
        try {
          await this.storage.remove(row.objectKey);
        } catch {
          this.logger.error("过期文件对象待对账清理");
          continue;
        }
        await this.repository.purge(row.id);
      }
      if (rows.length < batchSize) return;
    }
  }
}
