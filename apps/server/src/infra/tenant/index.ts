export { MigrationRegistry } from "./migration-registry.js";
export {
  assertSchoolSchemaName,
  schoolSchemaName,
} from "./schema-name.js";
export {
  applySchoolMigrations,
  readSchoolMigrations,
  schoolMigrationDirectory,
} from "./school-migrations.js";
export { createSchoolTables } from "./school-tables.js";
export { TenantRepository } from "./tenant.repository.js";
export { type SchoolDatabase, TenantService } from "./tenant.service.js";
export { TenantMigrator } from "./tenant-migrator.js";
