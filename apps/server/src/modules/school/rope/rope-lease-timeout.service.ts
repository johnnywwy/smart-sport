import { Inject, Injectable } from "@nestjs/common";
import { eq } from "drizzle-orm";
import type { DataSourceRegistry } from "../../../database/registry.js";
import {
  TenantRepository,
  TenantService,
} from "../../../infra/tenant/index.js";
import { RopeRepository } from "./rope.repository.js";

/** 跳绳租约超时兜底：逐校隔离扫描过期活跃租约，释放并把无其他租约的设备回 idle。 */
@Injectable()
export class RopeLeaseTimeoutService {
  constructor(
    @Inject(RopeRepository) private readonly repository: RopeRepository,
    @Inject(TenantRepository) private readonly tenantsRepo: TenantRepository,
    @Inject(TenantService) private readonly tenants: TenantService,
  ) {}

  async reconcile(now = new Date()) {
    let affected = 0;
    const schoolIds = await this.tenantsRepo.migrationCandidates();
    for (const schoolId of schoolIds) {
      try {
        const school = await this.tenants.forSchool(schoolId);
        const count = await this.repository.transactionFor(
          school.datasourceKey,
          async (tx) => {
            const schoolTx = await this.tenants.forSchoolTransaction(
              tx,
              schoolId,
            );
            // 逐条锁定后释放；幂等：已释放跳过
            const expired = await this.repository.expiredLeases(
              tx,
              schoolTx,
              now,
            );
            let released = 0;
            for (const lease of expired) {
              const done = await this.repository.releaseLease(
                tx,
                schoolTx,
                lease.id,
                "timeout",
                now,
                null,
              );
              if (!done) continue;
              released++;
              const dev = await tx
                .select()
                .from(schoolTx.t.ropeDevices)
                .where(eq(schoolTx.t.ropeDevices.id, lease.deviceId));
              const row = dev[0];
              if (row && row.status === "in_use") {
                const rest = await this.repository.activeLeaseForDevice(
                  tx,
                  schoolTx,
                  row.id,
                );
                if (!rest)
                  await this.repository.setDeviceStatus(
                    tx,
                    schoolTx,
                    row.id,
                    { status: "idle" },
                    null,
                    now,
                  );
              }
            }
            return released;
          },
        );
        affected += count;
      } catch {
        // 单校失败不阻断其他学校；下个周期重试
      }
    }
    return { released: affected };
  }
}
export function createRopeLeaseTimeoutService(sources: DataSourceRegistry) {
  const repository = new RopeRepository(sources);
  const tenantRepo = new TenantRepository(sources.get().db);
  const tenants = new TenantService(tenantRepo, sources);
  return new RopeLeaseTimeoutService(repository, tenantRepo, tenants);
}
