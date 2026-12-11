import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { eq } from "drizzle-orm";
import pg from "pg";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it } from "vitest";
import { migratePublic } from "../../src/database/migrate.js";
import { migrateOutbox } from "../../src/database/migrate-outbox.js";
import { DataSourceRegistry } from "../../src/database/registry.js";
import { PasswordHasher } from "../../src/infra/crypto/password-hasher.js";
import {
  TenantMigrator,
  TenantRepository,
} from "../../src/infra/tenant/index.js";
import { NumbersRepository } from "../../src/modules/foundation/numbers/numbers.repository.js";
import { syncCatalog } from "../../src/modules/platform/catalog/index.js";
import { DepartmentPresetsService } from "../../src/modules/platform/departments/department-presets.service.js";
import { DepartmentStatisticsRepository } from "../../src/modules/platform/departments/department-statistics.repository.js";
import { DepartmentsRepository } from "../../src/modules/platform/departments/departments.repository.js";
import { DictsRepository } from "../../src/modules/platform/dicts/dicts.repository.js";
import { importRegions } from "../../src/modules/platform/regions/region-importer.js";
import {
  academicYears,
  identities,
  organizations,
  roles,
  users,
} from "../../src/schema/public.js";

/**
 * T-140 空库验收：用一次性空 PostgreSQL 容器按 init-cli 同一顺序执行
 * 迁移→目录→区划已由 reviewedRegions 测试覆盖（此处只验幂等核心链路：
 * 公司/超管/部门/当前学年），连续跑两遍断言无重复行。
 */
let container: Awaited<ReturnType<typeof PostgreSqlContainer.prototype.start>>;
let pool: pg.Pool;
let sources: DataSourceRegistry;

beforeAll(async () => {
  container = await new PostgreSqlContainer("postgres:17-alpine")
    .withDatabase("smart_sport_init")
    .withUsername("smart_sport")
    .start();
  const uri = container.getConnectionUri();
  pool = new pg.Pool({ connectionString: uri });
  sources = new DataSourceRegistry({
    DATABASE_URL: uri,
    EXTRA_DATASOURCES: {},
  });
}, 180000);
afterAll(async () => {
  await sources?.onApplicationShutdown();
  await pool?.end();
  await container?.stop();
}, 60000);

async function runInit() {
  const db = sources.get().db;
  await migratePublic(pool);
  await migrateOutbox(pool);
  const migrator = new TenantMigrator(sources, new TenantRepository(db));
  await migrator.migrateAll();
  await syncCatalog(pool);
  await importRegions(
    pool,
    new URL("../../../../deploy/seed/regions.csv", import.meta.url),
  );
  await new DictsRepository(db).initialize();
  await new NumbersRepository(db).initialize();

  await db.transaction(async (tx) => {
    let [company] = await tx
      .select()
      .from(organizations)
      .where(eq(organizations.code, "ORG_PLATFORM"))
      .limit(1);
    if (!company) {
      [company] = await tx
        .insert(organizations)
        .values({
          id: v7(),
          type: "company",
          name: "智慧体育云平台",
          code: "ORG_PLATFORM",
          status: 1,
        })
        .returning();
    }
    if (!company) throw new Error("公司创建失败");
    const [existing] = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.username, "admin"))
      .limit(1);
    if (!existing) {
      const hash = await new PasswordHasher().hash("123456");
      const [admin] = await tx
        .insert(users)
        .values({
          id: v7(),
          username: "admin",
          realName: "超级管理员",
          passwordHash: hash,
          mustChangePassword: false,
          status: 1,
        })
        .returning();
      if (!admin) throw new Error("超管创建失败");
      const [identity] = await tx
        .insert(identities)
        .values({
          id: v7(),
          userId: admin.id,
          orgId: company.id,
          type: "company",
          title: "平台超级管理员",
          status: 1,
          sort: 0,
        })
        .returning();
      if (!identity) throw new Error("身份创建失败");
      const [role] = await tx
        .select({ id: roles.id })
        .from(roles)
        .where(eq(roles.code, "company-super-admin"))
        .limit(1);
      if (!role) throw new Error("角色缺失");
      await tx
        .insert(identities)
        .values({
          id: v7(),
          userId: admin.id,
          orgId: company.id,
          type: "company",
          title: "平台超级管理员",
          status: 1,
          sort: 0,
        })
        .onConflictDoNothing();
    }
  });
  await new DepartmentPresetsService(
    new DepartmentsRepository(db),
    new DepartmentStatisticsRepository(db),
  ).onApplicationBootstrap();

  const [current] = await db
    .select({ id: academicYears.id })
    .from(academicYears)
    .where(eq(academicYears.isCurrent, true))
    .limit(1);
  if (!current) {
    const startYear = new Date().getFullYear();
    await db.insert(academicYears).values({
      id: v7(),
      name: `${startYear}-${startYear + 1}学年`,
      startDate: new Date(`${startYear}-09-01T00:00:00+08:00`),
      endDate: new Date(`${startYear + 1}-08-31T00:00:00+08:00`),
      isCurrent: true,
      status: "current",
    });
  }
}

it("空库按 init 顺序初始化两遍无重复，超管与当前学年唯一", async () => {
  await runInit();
  await runInit();
  const db = sources.get().db;
  const companies = await db
    .select({ id: organizations.id })
    .from(organizations)
    .where(eq(organizations.code, "ORG_PLATFORM"));
  expect(companies).toHaveLength(1);
  const admins = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.username, "admin"));
  expect(admins).toHaveLength(1);
  const years = await db
    .select({ id: academicYears.id })
    .from(academicYears)
    .where(eq(academicYears.isCurrent, true));
  expect(years).toHaveLength(1);
  const { rows } = await pool.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM public.departments WHERE code LIKE 'PRESET_%'",
  );
  expect(rows[0]?.n).toBe(4);
  const { rows: regionRows } = await pool.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM public.regions",
  );
  expect(regionRows[0]?.n ?? 0).toBeGreaterThan(0);
});
