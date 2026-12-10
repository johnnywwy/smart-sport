import "reflect-metadata";
import { generateKeyPairSync } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { APP_FILTER, APP_INTERCEPTOR } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import type { ServerConfig } from "@smart-sport/config/env";
import {
  apiResponseSchema,
  loginResponseSchema,
  schoolSearchResponseSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from "@testcontainers/postgresql";
import { drizzle } from "drizzle-orm/node-postgres";
import { jwtVerify } from "jose";
import { ClsModule, ClsService } from "nestjs-cls";
import pg from "pg";
import { GenericContainer, type StartedTestContainer } from "testcontainers";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it } from "vitest";
import {
  ApiExceptionFilter,
  ApiResponseInterceptor,
} from "../../src/api-response.js";
import { migratePublic } from "../../src/database/migrate.js";
import { migrateOutbox } from "../../src/database/migrate-outbox.js";
import { DataSourceRegistry, DRIZZLE } from "../../src/database/registry.js";
import { AccessTokenSigner } from "../../src/infra/auth/access-token-signer.js";
import { PasswordHasher } from "../../src/infra/crypto/password-hasher.js";
import {
  NotificationsRepository,
  NotificationsService,
} from "../../src/modules/foundation/notifications/index.js";
import { OutboxService } from "../../src/modules/foundation/outbox/index.js";
import { OutboxRepository } from "../../src/modules/foundation/outbox/outbox.repository.js";
import { EmailCodeStore } from "../../src/modules/platform/auth/email-code.store.js";
import {
  AuthRepository,
  AuthService,
} from "../../src/modules/platform/auth/index.js";
import { syncCatalog } from "../../src/modules/platform/catalog/catalog-sync.js";
import {
  IdentitiesRepository,
  IdentitiesService,
} from "../../src/modules/platform/identities/index.js";
import { IdentityContextService } from "../../src/modules/platform/identity-context/index.js";
import {
  MobileAuthController,
  MobileAuthService,
  MobileLoginRepository,
  SchoolSearchRepository,
  StudentLoginFailureStore,
} from "../../src/modules/platform/mobile/index.js";
import {
  ParamsRepository,
  ParamsService,
} from "../../src/modules/platform/params/index.js";
import { importRegions } from "../../src/modules/platform/regions/region-importer.js";
import {
  RolesRepository,
  RolesService,
} from "../../src/modules/platform/roles/index.js";
import {
  SubscriptionRepository,
  SubscriptionStateService,
} from "../../src/modules/platform/subscription/index.js";
import { requestContextMiddleware } from "../../src/request-context.js";
import {
  identities,
  organizations,
  studentLogins,
  users,
} from "../../src/schema/public.js";
import { studentIndex } from "../../src/schema/student-index.js";
import { SERVER_CONFIG } from "../../src/server-config.js";
import { POSTGRES_IMAGE } from "../helpers/postgres-image.js";
import { seedSchoolService } from "../helpers/school-service.js";

let container: StartedPostgreSqlContainer | undefined;
let redisContainer: StartedTestContainer | undefined;
let pool: pg.Pool;
let app: INestApplication;
let base: string;
const pair = generateKeyPairSync("ed25519");
const seedFile = new URL(
  "../../../../deploy/seed/regions.csv",
  import.meta.url,
);
const hasher = new PasswordHasher();
const studentUserId = v7();
const schoolId = v7();
const studentIndexId = v7();
const config = {
  NODE_ENV: "test",
  JWT_PRIVATE_KEY: pair.privateKey
    .export({ format: "der", type: "pkcs8" })
    .toString("base64"),
  JWT_KEY_ID: "mobile-auth-test",
  STUDENT_HMAC_KEY: Buffer.alloc(32, 1).toString("base64"),
  REDIS_URL: "redis://127.0.0.1:6379",
} as ServerConfig;

function studentLogin(
  school: string,
  studentNo: string,
  password = "stu-pass-1",
) {
  return fetch(`${base}/api/v1/mobile/student-login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ schoolId: school, studentNo, password }),
  });
}

beforeAll(async () => {
  redisContainer = await new GenericContainer("redis:8.10.3-alpine3.23")
    .withExposedPorts(6379)
    .start();
  (config as { REDIS_URL: string }).REDIS_URL =
    `redis://${redisContainer.getHost()}:${redisContainer.getMappedPort(6379)}`;
  container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
  pool = new pg.Pool({ connectionString: container.getConnectionUri() });
  await migratePublic(pool);
  await migrateOutbox(pool);
  await importRegions(pool, seedFile);
  await syncCatalog(pool);
  await drizzle(pool).insert(organizations).values({
    id: schoolId,
    type: "school",
    name: "移动登录测试学校",
    code: "MOBILE_AUTH_SCHOOL",
    regionCode: "330106",
  });
  await seedSchoolService(pool, schoolId);
  await drizzle(pool)
    .insert(users)
    .values({
      id: studentUserId,
      username: `stu_${studentUserId.replaceAll("-", "").slice(0, 12)}`,
      realName: "测试学生",
      passwordHash: await hasher.hash("stu-pass-1"),
      mustChangePassword: false,
    });
  await drizzle(pool).insert(identities).values({
    userId: studentUserId,
    orgId: schoolId,
    type: "student",
  });
  await drizzle(pool)
    .insert(studentIndex)
    .values({
      id: studentIndexId,
      idHash: "a".repeat(64),
      schoolId,
      studentId: v7(),
      userId: studentUserId,
      status: "studying",
    });
  await drizzle(pool).insert(studentLogins).values({
    schoolId,
    studentNo: "XM2026001",
    userId: studentUserId,
    studentIndexId,
    syncState: "ready",
  });
  // 第二条映射只给 stale 用例使用，避免与锁定用例的失败计数相互污染。
  const staleIndexId = v7();
  await drizzle(pool)
    .insert(studentIndex)
    .values({
      id: staleIndexId,
      idHash: "b".repeat(64),
      schoolId,
      studentId: v7(),
      userId: studentUserId,
      status: "studying",
    });
  await drizzle(pool).insert(studentLogins).values({
    schoolId,
    studentNo: "XM2026002",
    userId: studentUserId,
    studentIndexId: staleIndexId,
    syncState: "stale",
  });
  const module = await Test.createTestingModule({
    imports: [ClsModule.forRoot({ global: true })],
    controllers: [MobileAuthController],
    providers: [
      ParamsRepository,
      ParamsService,
      AuthRepository,
      AuthService,
      EmailCodeStore,
      MobileLoginRepository,
      SchoolSearchRepository,
      StudentLoginFailureStore,
      MobileAuthService,
      NotificationsService,
      NotificationsRepository,
      OutboxService,
      OutboxRepository,
      { provide: IdentityContextService, useValue: {} },
      IdentitiesService,
      SubscriptionRepository,
      SubscriptionStateService,
      RolesRepository,
      RolesService,
      IdentitiesRepository,
      PasswordHasher,
      AccessTokenSigner,
      {
        provide: DataSourceRegistry,
        useValue: new DataSourceRegistry({
          DATABASE_URL: container.getConnectionUri(),
          EXTRA_DATASOURCES: {},
        } as never),
      },
      { provide: DRIZZLE, useValue: drizzle(pool) },
      { provide: SERVER_CONFIG, useValue: config },
      { provide: APP_FILTER, useClass: ApiExceptionFilter },
      { provide: APP_INTERCEPTOR, useClass: ApiResponseInterceptor },
    ],
  }).compile();
  app = module.createNestApplication();
  app.use(requestContextMiddleware(app.get(ClsService)));
  await app.listen(0, "127.0.0.1");
  base = await app.getUrl();
}, 120000);

afterAll(async () => {
  await app?.close();
  await pool?.end();
  await container?.stop();
  await redisContainer?.stop();
}, 30000);

it("学校搜索只返回服务可用学校且带区县名，无匹配返回空列表", async () => {
  const hit = await fetch(
    `${base}/api/v1/mobile/schools/search?keyword=${encodeURIComponent("移动登录")}`,
  );
  expect(hit.status).toBe(200);
  const body = successResponseSchema(schoolSearchResponseSchema).parse(
    await hit.json(),
  );
  expect(body.data.items).toEqual([
    expect.objectContaining({ schoolId, name: "移动登录测试学校" }),
  ]);
  expect(body.data.items[0]?.regionName.length).toBeGreaterThan(0);
  const miss = await fetch(
    `${base}/api/v1/mobile/schools/search?keyword=${encodeURIComponent("不存在的学校xyz")}`,
  );
  expect(miss.status).toBe(200);
  expect(
    successResponseSchema(schoolSearchResponseSchema).parse(await miss.json())
      .data.items,
  ).toEqual([]);
});

it("学生用学校加学号登录成功：mobile 会话、自动选学生身份、Cookie 分名", async () => {
  const res = await studentLogin(schoolId, "XM2026001");
  expect(res.status).toBe(200);
  const body = successResponseSchema(loginResponseSchema).parse(
    await res.json(),
  );
  const { payload } = await jwtVerify(body.data.accessToken, pair.publicKey);
  expect(payload).toMatchObject({
    sub: studentUserId,
    stage: "identity",
    client: "mobile",
  });
  expect(body.data.selectedIdentity?.type).toBe("student");
  const cookie = res.headers.get("set-cookie") ?? "";
  expect(cookie).toContain("mobile_refresh_token=");
  const token = /mobile_refresh_token=([^;]+)/.exec(cookie)?.[1] ?? "";
  expect(token.length).toBeGreaterThan(10);
  const session = await pool.query(
    "SELECT client, identity_id FROM public.user_sessions WHERE id=$1",
    [payload.sid],
  );
  expect(session.rows[0].client).toBe("mobile");
  expect(session.rows[0].identity_id).toBeTruthy();
});

it("密码错误与学号不存在返回相同错误，失败按学校加学号计数", async () => {
  const wrong = await studentLogin(schoolId, "XM2026001", "wrong-pass");
  const absent = await studentLogin(schoolId, "XM9999999", "stu-pass-1");
  expect(wrong.status).toBe(401);
  expect(absent.status).toBe(401);
  const a = apiResponseSchema.parse(await wrong.json());
  const b = apiResponseSchema.parse(await absent.json());
  expect({ code: a.code, message: a.message, data: a.data }).toEqual({
    code: b.code,
    message: b.message,
    data: b.data,
  });
  expect(a.code).toBe(10001);
  const store = app.get(StudentLoginFailureStore);
  expect(await store.isLocked(schoolId, "XM2026001")).toBe(false);
});

it("同一学生连续失败达阈值后锁定，正确密码也被拒绝", async () => {
  // 前两项已累计 1 次失败；再错 9 次达到阈值 10。
  for (let i = 0; i < 9; i++) {
    const res = await studentLogin(schoolId, "XM2026001", "wrong-again");
    expect(res.status).toBe(401);
  }
  const locked = await studentLogin(schoolId, "XM2026001");
  expect(locked.status).toBe(401);
  expect(apiResponseSchema.parse(await locked.json()).code).toBe(10003);
});

it("映射为 stale 时拒绝登录且不泄漏原因", async () => {
  const res = await studentLogin(schoolId, "XM2026002");
  expect(apiResponseSchema.parse(await res.json()).code).toBe(10001);
});
