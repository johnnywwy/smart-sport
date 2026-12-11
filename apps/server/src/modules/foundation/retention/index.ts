import type { DataSourceRegistry } from "../../../database/registry.js";
import {
  TenantRepository,
  TenantService,
} from "../../../infra/tenant/index.js";
import {
  ParamsRepository,
  ParamsService,
} from "../../platform/params/index.js";
import { RetentionRepository } from "./retention.repository.js";
import { RetentionService } from "./retention.service.js";

export { RetentionRepository } from "./retention.repository.js";
export { RetentionService } from "./retention.service.js";

/** 非 HTTP worker 的装配入口：只装配保留清理服务，不加载身份上下文。 */
export function createRetentionService(sources: DataSourceRegistry) {
  const db = sources.get().db;
  const tenantRepository = new TenantRepository(db);
  return new RetentionService(
    new RetentionRepository(db),
    new ParamsService(new ParamsRepository(db)),
    new TenantService(tenantRepository, sources),
  );
}
