import type { ServerConfig } from "@smart-sport/config/env";
import type { DataSourceRegistry } from "../../../database/registry.js";
import { MemberCredentials } from "../../../infra/crypto/member-credentials.js";
import {
  TenantRepository,
  TenantService,
} from "../../../infra/tenant/index.js";
import { FieldEncryptionRepository } from "./field-encryption.repository.js";
import { FieldEncryptionService } from "./field-encryption.service.js";

export { FieldEncryptionRepository } from "./field-encryption.repository.js";
export { FieldEncryptionService } from "./field-encryption.service.js";

/** 非 HTTP worker 的装配入口：只装配字段重加密服务，不加载身份上下文。 */
export function createFieldEncryptionService(
  sources: DataSourceRegistry,
  config: Pick<
    ServerConfig,
    | "FIELD_ENCRYPTION_KEY"
    | "FIELD_ENCRYPTION_KEY_VERSION"
    | "FIELD_ENCRYPTION_KEYS_JSON"
    | "STUDENT_HMAC_KEY"
    | "NODE_ENV"
  >,
) {
  const db = sources.get().db;
  const tenantRepository = new TenantRepository(db);
  return new FieldEncryptionService(
    new FieldEncryptionRepository(db),
    new MemberCredentials(config as ServerConfig),
    new TenantService(tenantRepository, sources),
  );
}
