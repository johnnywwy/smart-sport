import { randomBytes } from "node:crypto";
import type { ServerConfig } from "@smart-sport/config/env";
import { eq } from "drizzle-orm";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it } from "vitest";
import { DataSourceRegistry } from "../../src/database/registry.js";
import { MemberCredentials } from "../../src/infra/crypto/member-credentials.js";
import { createFieldEncryptionService } from "../../src/modules/foundation/field-encryption/index.js";
import { schoolDataScopeFixture } from "../helpers/school-data-scope.js";

let f: Awaited<ReturnType<typeof schoolDataScopeFixture>>;
let sources: DataSourceRegistry;

const oldKey = randomBytes(32).toString("base64");
const newKey = randomBytes(32).toString("base64");
const oldConfig = {
  NODE_ENV: "test",
  FIELD_ENCRYPTION_KEY: oldKey,
  FIELD_ENCRYPTION_KEY_VERSION: 1,
  STUDENT_HMAC_KEY: randomBytes(32).toString("base64"),
} as ServerConfig;
const rotatedConfig: ServerConfig = {
  ...oldConfig,
  FIELD_ENCRYPTION_KEY: newKey,
  FIELD_ENCRYPTION_KEY_VERSION: 2,
  FIELD_ENCRYPTION_KEYS_JSON: { v1: oldKey, v2: newKey },
};
const oldCredentials = new MemberCredentials(oldConfig);
const rotatedCredentials = new MemberCredentials(rotatedConfig);

beforeAll(async () => {
  f = await schoolDataScopeFixture();
  const connectionString = f.pool.options.connectionString;
  if (!connectionString) throw new Error("缺少测试数据库");
  sources = new DataSourceRegistry({
    DATABASE_URL: connectionString,
    EXTRA_DATASOURCES: {},
  });
}, 120000);
afterAll(async () => {
  await sources?.onApplicationShutdown();
  await f?.stop();
}, 30000);

it("公开库旧版本密文重加密到当前版本，当前版本零更新，坏密文与软删行不动", async () => {
  const legacyUser = v7();
  const currentUser = v7();
  const brokenUser = v7();
  const deletedUser = v7();
  const deletedPhone = oldCredentials.encryptPhone("13600009999");
  const legacyPhone = oldCredentials.encryptPhone("13800001234");
  const currentPhone = rotatedCredentials.encryptPhone("13900005678");
  await f.pool.query(
    `INSERT INTO public.users(id,username,real_name,password_hash,phone,phone_hash)
     VALUES($1,$2,'加密测试','x',$3,$4),($5,$6,'加密测试','x',$7,$8),($9,$10,'加密测试','x','v1:bad:bad:bad',$11),($12,$13,'加密测试','x',$14,$15)`,
    [
      legacyUser,
      legacyUser,
      legacyPhone,
      rotatedCredentials.phoneHash("13800001234"),
      currentUser,
      currentUser,
      currentPhone,
      rotatedCredentials.phoneHash("13900005678"),
      brokenUser,
      brokenUser,
      rotatedCredentials.phoneHash("broken"),
      deletedUser,
      deletedUser,
      deletedPhone,
      rotatedCredentials.phoneHash("13600009999"),
    ],
  );
  await f.pool.query("UPDATE public.users SET deleted_at=now() WHERE id=$1", [
    deletedUser,
  ]);

  const service = createFieldEncryptionService(sources, rotatedConfig);
  const result = await service.reconcile();
  expect(result.failedSchools).toEqual([]);
  expect(result.public["users.phone"]).toBe(1);
  expect(result.publicFailed).toBe(1);

  const rows = (
    await f.pool.query(
      "SELECT id, phone, version FROM public.users WHERE id = ANY($1)",
      [[legacyUser, currentUser, brokenUser, deletedUser]],
    )
  ).rows as { id: string; phone: string; version: number }[];
  const byId = new Map(rows.map((r) => [r.id, r]));
  expect(byId.get(legacyUser)?.phone.startsWith("v2:")).toBe(true);
  expect(byId.get(legacyUser)?.version).toBe(1);
  expect(
    rotatedCredentials.decryptPhone(byId.get(legacyUser)?.phone ?? null),
  ).toBe("13800001234");
  expect(byId.get(currentUser)?.phone).toBe(currentPhone);
  expect(byId.get(currentUser)?.version).toBe(0);
  expect(byId.get(brokenUser)?.phone).toBe("v1:bad:bad:bad");
  expect(byId.get(deletedUser)?.phone).toBe(deletedPhone);

  const audits = (
    await f.pool.query(
      "SELECT changes FROM public.audit_logs WHERE action='fieldEncryption.reencrypted' AND target_type='field_encryption'",
    )
  ).rows as { changes: Record<string, number> }[];
  expect(audits.some((a) => a.changes["users.phone"] === 1)).toBe(true);
  expect(JSON.stringify(audits)).not.toContain("13800001234");

  // 重复运行：已无旧版本可处理，坏行仍计数但不新增更新
  const again = await service.reconcile();
  expect(again.public["users.phone"]).toBeUndefined();
  expect(again.publicFailed).toBe(1);
});

it("学校库学生与教师旧密文重加密，软删行不动并回写学校审计", async () => {
  const school = await f.school();
  const collegeId = v7();
  const classId = v7();
  const studentId = v7();
  const teacherId = v7();
  const identityId = v7();
  const userId = v7();
  await school.db
    .insert(school.t.colleges)
    .values({ id: collegeId, name: "体育学院" });
  // 行政班最简行：只填位置约束必填的列，其余用表默认值探查兜底
  await school.db.insert(school.t.classes).values({
    id: classId,
    academicYearId: v7(),
    stage: 2,
    entryYear: 2024,
    classNo: 1,
    name: "测试班",
  } as never);
  const legacyCard = oldCredentials.encryptIdCard("33010220120101123X");
  const legacyPhone = oldCredentials.encryptPhone("13700001111");
  await school.db.insert(school.t.students).values({
    id: studentId,
    studentNo: "T001",
    name: "测试学生",
    gender: 1,
    birthday: new Date("2014-01-01T00:00:00+08:00"),
    idType: "resident_id",
    idCardEnc: legacyCard,
    idCardHash: rotatedCredentials.idCardHash(
      "resident_id",
      "33010220120101123x",
    ),
    classId,
    status: "studying",
    studentIndexId: v7(),
  });
  await school.db.insert(school.t.teacherProfiles).values({
    id: teacherId,
    identityId,
    userId,
    name: "测试教师",
    gender: 2,
    phoneEnc: legacyPhone,
    phoneHash: rotatedCredentials.phoneHash("13700001111"),
  });
  const goneStudentId = v7();
  await school.db.insert(school.t.students).values({
    id: goneStudentId,
    studentNo: "T002",
    name: "已删学生",
    gender: 2,
    birthday: new Date("2014-02-01T00:00:00+08:00"),
    idType: "resident_id",
    idCardEnc: legacyCard,
    idCardHash: rotatedCredentials.idCardHash(
      "resident_id",
      "33010220120101123x",
    ),
    classId,
    status: "studying",
    studentIndexId: v7(),
    deletedAt: new Date(),
  } as never);

  const service = createFieldEncryptionService(sources, rotatedConfig);
  const result = await service.reconcile();
  expect(result.failedSchools).toEqual([]);
  expect(result.schoolFields["students.id_card_enc"]).toBe(1);
  expect(result.schoolFields["teacher_profiles.phone_enc"]).toBe(1);

  const studentRows = await school.db
    .select({ idCardEnc: school.t.students.idCardEnc })
    .from(school.t.students)
    .where(eq(school.t.students.id, studentId));
  const student = studentRows[0];
  expect(student?.idCardEnc.startsWith("v2:")).toBe(true);
  expect(rotatedCredentials.decryptIdCard(student?.idCardEnc ?? "")).toBe(
    "33010220120101123X",
  );
  const teacherRows = await school.db
    .select({ phoneEnc: school.t.teacherProfiles.phoneEnc })
    .from(school.t.teacherProfiles)
    .where(eq(school.t.teacherProfiles.id, teacherId));
  const teacher = teacherRows[0];
  expect(teacher?.phoneEnc?.startsWith("v2:")).toBe(true);
  const goneRows = await school.db
    .select({ idCardEnc: school.t.students.idCardEnc })
    .from(school.t.students)
    .where(eq(school.t.students.id, goneStudentId));
  const gone = goneRows[0];
  expect(gone?.idCardEnc).toBe(legacyCard);

  const audits = (
    await f.pool.query(
      "SELECT changes FROM public.audit_logs WHERE action='fieldEncryption.reencrypted' AND school_id=$1",
      [school.schoolId],
    )
  ).rows as { changes: Record<string, number> }[];
  expect(audits).toHaveLength(1);
  expect(audits[0]?.changes["students.id_card_enc"]).toBe(1);
});
