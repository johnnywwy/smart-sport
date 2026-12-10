import { loadConfig, loadDatabaseConfig } from "@smart-sport/config/env";
import { and, eq, isNull } from "drizzle-orm";
import { v7 } from "uuid";
import { migratePublic } from "./database/migrate.js";
import { migrateOutbox } from "./database/migrate-outbox.js";
import { DataSourceRegistry } from "./database/registry.js";
import { PasswordHasher } from "./infra/crypto/password-hasher.js";
import { TenantMigrator, TenantRepository } from "./infra/tenant/index.js";
import { NumbersRepository } from "./modules/foundation/numbers/numbers.repository.js";
import { syncCatalog } from "./modules/platform/catalog/catalog-sync.js";
import { DepartmentPresetsService } from "./modules/platform/departments/department-presets.service.js";
import { DepartmentStatisticsRepository } from "./modules/platform/departments/department-statistics.repository.js";
import { DepartmentsRepository } from "./modules/platform/departments/departments.repository.js";
import { DictsRepository } from "./modules/platform/dicts/dicts.repository.js";
import { importRegions } from "./modules/platform/regions/region-importer.js";
import {
  academicYears,
  identities,
  identityRoles,
  organizations,
  roles,
  semesters,
  users,
} from "./schema/public.js";

/**
 * 系统初始化（spec 14 / T-140）：空库一键完成公开迁移、目录同步、
 * 区划导入、内置字典与编号规则、公司与预置部门、超级管理员、当前学年。
 * 每步幂等：已存在的数据跳过，重复执行不产生重复行。
 * 运动项目库与评分标准尚无对应表，随其业务任务接入，不在本命令伪造数据。
 */
async function main() {
  const config = loadConfig("server");
  const registry = new DataSourceRegistry(loadDatabaseConfig());
  const log = (message: string) => console.log(message);
  try {
    const pool = registry.get().pool;
    const db = registry.get().db;

    const applied = await migratePublic(pool);
    log(
      applied.length
        ? `1/7 public 迁移完成：新增 ${applied.length} 个`
        : "1/7 public 迁移已是最新",
    );
    for (const key of registry.keys()) {
      await migrateOutbox(registry.get(key).pool);
    }
    const migrator = new TenantMigrator(registry, new TenantRepository(db));
    const schools = await migrator.migrateAll();
    const failures = schools.filter((s) => s.status === "failed");
    log(`学校库迁移：共 ${schools.length} 所，失败 ${failures.length} 所`);
    if (failures.length) process.exitCode = 1;

    const counts = await syncCatalog(pool);
    log(
      `2/7 目录同步完成：应用 ${counts.apps}，功能 ${counts.features}，菜单 ${counts.menus}，内置角色 ${counts.roles}`,
    );

    const regionCount = await importRegions(
      pool,
      new URL("../../../deploy/seed/regions.csv", import.meta.url),
    );
    log(`3/7 区划导入完成：${regionCount} 条`);

    await new DictsRepository(db).initialize();
    log("4/7 内置字典同步完成");
    await new NumbersRepository(db).initialize();
    log("5/7 编号规则预置完成");

    const company = await ensureCompanyAndAdmin(db, config);
    log(`6/7 平台公司与超级管理员就绪：${company}`);
    await new DepartmentPresetsService(
      new DepartmentsRepository(db),
      new DepartmentStatisticsRepository(db),
    ).onApplicationBootstrap();
    log("预置部门同步完成");

    await ensureCurrentYear(db);
    log("7/7 当前学年已就绪");
    log(
      "初始化完成。可用超级管理员登录；生产环境请通过 INIT_ADMIN_* 注入账号。",
    );
  } finally {
    await registry.onApplicationShutdown();
  }
}

type Db = import("drizzle-orm/node-postgres").NodePgDatabase;

async function ensureCompanyAndAdmin(db: Db, config: { NODE_ENV: string }) {
  return db.transaction(async (tx) => {
    let [company] = await tx
      .select()
      .from(organizations)
      .where(
        and(
          eq(organizations.type, "company"),
          eq(organizations.code, "ORG_PLATFORM"),
          isNull(organizations.deletedAt),
        ),
      )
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
    if (!company) throw new Error("平台公司创建失败");

    const username = process.env.INIT_ADMIN_USERNAME ?? "admin";
    const password =
      process.env.INIT_ADMIN_PASSWORD ??
      (config.NODE_ENV === "production" ? undefined : "123456");
    const realName = process.env.INIT_ADMIN_NAME ?? "超级管理员";
    if (!password)
      throw new Error(
        "生产环境必须通过 INIT_ADMIN_PASSWORD 注入超级管理员密码",
      );
    let [admin] = await tx
      .select()
      .from(users)
      .where(and(eq(users.username, username), isNull(users.deletedAt)))
      .limit(1);
    if (!admin) {
      const hash = await new PasswordHasher().hash(password);
      [admin] = await tx
        .insert(users)
        .values({
          id: v7(),
          username,
          realName,
          passwordHash: hash,
          mustChangePassword: config.NODE_ENV === "production",
          status: 1,
        })
        .returning();
      if (!admin) throw new Error("超级管理员创建失败");
    }
    let [identity] = await tx
      .select()
      .from(identities)
      .where(
        and(
          eq(identities.userId, admin.id),
          eq(identities.orgId, company.id),
          eq(identities.type, "company"),
          isNull(identities.deletedAt),
        ),
      )
      .limit(1);
    if (!identity) {
      [identity] = await tx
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
    }
    if (!identity) throw new Error("超级管理员身份创建失败");
    const [superAdminRole] = await tx
      .select({ id: roles.id })
      .from(roles)
      .where(
        and(
          eq(roles.code, "company-super-admin"),
          eq(roles.kind, "preset"),
          isNull(roles.deletedAt),
        ),
      )
      .limit(1);
    if (!superAdminRole) throw new Error("未找到超级管理员角色，请先同步目录");
    await tx
      .insert(identityRoles)
      .values({ identityId: identity.id, roleId: superAdminRole.id })
      .onConflictDoNothing();
    await tx
      .update(users)
      .set({ lastIdentityId: identity.id, updatedAt: new Date() })
      .where(eq(users.id, admin.id));
    return `company=${company.id} identity=${identity.id}`;
  });
}

/** 按当前日期推算学年：9 月起算新学年；已有当前学年则跳过。 */
async function ensureCurrentYear(db: Db) {
  const [current] = await db
    .select({ id: academicYears.id })
    .from(academicYears)
    .where(
      and(eq(academicYears.isCurrent, true), isNull(academicYears.deletedAt)),
    )
    .limit(1);
  if (current) return;
  const now = new Date();
  const septemberFirst = new Date(now.getFullYear(), 8, 1);
  const startYear =
    now.getTime() >= septemberFirst.getTime()
      ? now.getFullYear()
      : now.getFullYear() - 1;
  const start = new Date(`${startYear}-09-01T00:00:00+08:00`);
  const end = new Date(`${startYear + 1}-08-31T00:00:00+08:00`);
  const [existing] = await db
    .select({ id: academicYears.id })
    .from(academicYears)
    .where(
      and(eq(academicYears.startDate, start), isNull(academicYears.deletedAt)),
    )
    .limit(1);
  const yearId = existing?.id ?? v7();
  if (!existing) {
    await db.insert(academicYears).values({
      id: yearId,
      name: `${startYear}-${startYear + 1}学年`,
      startDate: start,
      endDate: end,
      isCurrent: true,
      status: "current",
    });
  } else {
    await db
      .update(academicYears)
      .set({ isCurrent: true, status: "current", updatedAt: new Date() })
      .where(eq(academicYears.id, yearId));
  }
  const [semester] = await db
    .select({ id: semesters.id })
    .from(semesters)
    .where(eq(semesters.academicYearId, yearId))
    .limit(1);
  if (!semester) {
    await db.insert(semesters).values([
      {
        id: v7(),
        academicYearId: yearId,
        term: 1,
        name: "第一学期",
        startDate: start,
        endDate: new Date(`${startYear + 1}-01-31T00:00:00+08:00`),
        isCurrent: true,
      },
      {
        id: v7(),
        academicYearId: yearId,
        term: 2,
        name: "第二学期",
        startDate: new Date(`${startYear + 1}-02-01T00:00:00+08:00`),
        endDate: end,
        isCurrent: false,
      },
    ]);
  }
}

try {
  await main();
} catch (error) {
  console.error(
    error instanceof Error ? error.message : "系统初始化失败，请检查配置与日志",
  );
  process.exitCode = 1;
}
