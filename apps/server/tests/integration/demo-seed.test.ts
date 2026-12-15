import { randomBytes } from "node:crypto";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { eq } from "drizzle-orm";
import pg from "pg";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it } from "vitest";
import { migratePublic } from "../../src/database/migrate.js";
import { migrateOutbox } from "../../src/database/migrate-outbox.js";
import { DataSourceRegistry } from "../../src/database/registry.js";
import {
  TenantMigrator,
  TenantRepository,
} from "../../src/infra/tenant/index.js";
import { NumbersRepository } from "../../src/modules/foundation/numbers/numbers.repository.js";
import { syncCatalog } from "../../src/modules/platform/catalog/index.js";
import { DictsRepository } from "../../src/modules/platform/dicts/dicts.repository.js";
import { importRegions } from "../../src/modules/platform/regions/region-importer.js";
import {
  academicYears,
  organizations,
  users,
} from "../../src/schema/public.js";
import { runDemoSeed } from "../../src/seed-demo-cli.js";

/**
 * T-141：在一次性空库上先跑 init 的核心链路，再直接执行演示种子本体两遍，
 * 断言组织、学校与演示账号齐全且无重复；种子入口的 CLI 装配由类型检查覆盖。
 */
let container: Awaited<ReturnType<typeof PostgreSqlContainer.prototype.start>>;
let pool: pg.Pool;
let sources: DataSourceRegistry;

const seedConfig = {
  NODE_ENV: "test",
  FIELD_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
  FIELD_ENCRYPTION_KEY_VERSION: 1,
  STUDENT_HMAC_KEY: randomBytes(32).toString("base64"),
};

beforeAll(async () => {
  container = await new PostgreSqlContainer("postgres:17-alpine")
    .withDatabase("smart_sport_demo")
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

it("演示种子两遍幂等：三级教育局、代理商、三校与五类演示账号齐全", async () => {
  await migratePublic(pool);
  await migrateOutbox(pool);
  const db = sources.get().db;
  await new TenantMigrator(sources, new TenantRepository(db)).migrateAll();
  await syncCatalog(pool);
  await importRegions(
    pool,
    new URL("../../../../deploy/seed/regions.csv", import.meta.url),
  );
  await new DictsRepository(db).initialize();
  await new NumbersRepository(db).initialize();
  await db.insert(academicYears).values({
    id: v7(),
    name: "2026-2027学年",
    startDate: new Date("2026-09-01T00:00:00+08:00"),
    endDate: new Date("2027-08-31T00:00:00+08:00"),
    isCurrent: true,
    status: "current",
  });

  const first = await runDemoSeed(sources, seedConfig);
  const second = await runDemoSeed(sources, seedConfig);
  expect(second.accounts).toEqual(first.accounts);

  const bureaus = await db
    .select({ code: organizations.code })
    .from(organizations)
    .where(eq(organizations.type, "bureau"));
  expect(bureaus.map((r) => r.code).sort()).toEqual([
    "DEMO_BUREAU_CITY",
    "DEMO_BUREAU_DISTRICT",
    "DEMO_BUREAU_PROVINCE",
  ]);
  const schools = await db
    .select({ code: organizations.code })
    .from(organizations)
    .where(eq(organizations.type, "school"));
  expect(schools.map((r) => r.code).sort()).toEqual([
    "DEMO_SCHOOL_NINE",
    "DEMO_SCHOOL_PRIMARY",
    "DEMO_SCHOOL_UNIVERSITY",
  ]);
  const usernames = [
    "bureau.admin",
    "agent.admin",
    "school.admin",
    "teacher.demo",
    "multi.demo",
  ];
  for (const username of usernames) {
    const rows = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.username, username));
    expect(rows, username).toHaveLength(1);
  }
  const { rows: profileRows } = await pool.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM public.school_profiles WHERE deleted_at IS NULL",
  );
  expect(profileRows[0]?.n).toBe(3);
}, 180000);
