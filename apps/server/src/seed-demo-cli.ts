import { loadConfig, loadDatabaseConfig } from "@smart-sport/config/env";
import { and, eq, isNull } from "drizzle-orm";
import { v7 } from "uuid";
import { DataSourceRegistry } from "./database/registry.js";
import { MemberCredentials } from "./infra/crypto/member-credentials.js";
import { PasswordHasher } from "./infra/crypto/password-hasher.js";
import {
  TenantMigrator,
  TenantRepository,
  TenantService,
} from "./infra/tenant/index.js";
import {
  academicYears,
  departments,
  identities,
  identityRoles,
  organizations,
  roles,
  schoolProfiles,
  users,
} from "./schema/public.js";
import { studentIndex } from "./schema/student-index.js";

/**
 * 演示种子（spec 14 / T-141，仅开发/测试环境）：教育局三级、代理商、
 * 小学/九年一贯制/大学三校（含档案、学校库、班级与师生样本）、
 * 各身份演示账号（密码 123456）与一个多身份账号。
 * 按组织编码、用户名与自然键幂等跳过；生产环境直接拒绝执行。
 */
const DEMO_PASSWORD = "123456";

type Db = import("drizzle-orm/node-postgres").NodePgDatabase;

type DemoSeedConfig = {
  NODE_ENV: string;
  FIELD_ENCRYPTION_KEY: string;
  FIELD_ENCRYPTION_KEY_VERSION: number;
  FIELD_ENCRYPTION_KEYS_JSON?: Record<string, string> | undefined;
  STUDENT_HMAC_KEY: string;
};

/** 演示种子本体：按自然键幂等建数，返回各演示账号身份与组织清单供调用方断言。 */
export async function runDemoSeed(
  registry: DataSourceRegistry,
  config: DemoSeedConfig,
) {
  const db = registry.get().db;
  const credentials = new MemberCredentials(config as never);
  const hasher = new PasswordHasher();
  const log = (m: string) => console.log(m);

  const [currentYear] = await db
    .select({
      id: academicYears.id,
      startDate: academicYears.startDate,
    })
    .from(academicYears)
    .where(
      and(eq(academicYears.isCurrent, true), isNull(academicYears.deletedAt)),
    )
    .limit(1);
  if (!currentYear) throw new Error("未找到当前学年，请先执行 cli:init");
  const entryYear = currentYear.startDate.getFullYear();

  const province = await ensureOrg(db, {
    type: "bureau",
    name: "北京市教育委员会",
    code: "DEMO_BUREAU_PROVINCE",
    regionCode: "110000",
  });
  const city = await ensureOrg(db, {
    type: "bureau",
    name: "北京市教育局",
    code: "DEMO_BUREAU_CITY",
    regionCode: "110100",
  });
  const district = await ensureOrg(db, {
    type: "bureau",
    name: "东城区教育委员会",
    code: "DEMO_BUREAU_DISTRICT",
    regionCode: "110101",
  });
  void province;
  void city;
  const agent = await ensureOrg(db, {
    type: "agent",
    name: "演示代理商有限公司",
    code: "DEMO_AGENT",
    regionCode: null,
  });
  await ensureDepartment(db, agent.id, "运营部", "DEMO_AGENT_OPS");
  log(`演示组织就绪：区教育局=${district.id} 代理商=${agent.id}`);

  const migrator = new TenantMigrator(registry, new TenantRepository(db));
  const tenants = new TenantService(new TenantRepository(db), registry);
  const schools = [
    {
      name: "演示东城小学",
      code: "DEMO_SCHOOL_PRIMARY",
      schoolCode: "1101010001",
      stages: [1],
      stageYears: { "1": 6 },
      regionCode: "110101",
    },
    {
      name: "演示九年一贯制学校",
      code: "DEMO_SCHOOL_NINE",
      schoolCode: "1101010002",
      stages: [1, 2],
      stageYears: { "1": 6, "2": 3 },
      regionCode: "110101",
    },
    {
      name: "演示体育大学",
      code: "DEMO_SCHOOL_UNIVERSITY",
      schoolCode: "1101010003",
      stages: [4],
      stageYears: { "4": 4 },
      regionCode: "110101",
    },
  ] as const;
  for (const spec of schools) {
    const school = await ensureOrg(db, {
      type: "school",
      name: spec.name,
      code: spec.code,
      regionCode: spec.regionCode,
    });
    await ensureSchoolProfile(db, credentials, school.id, spec);
    const provision = await migrator.provisionSchool(school.id);
    if (provision.status !== "active")
      throw new Error(`学校 ${spec.name} 建库失败`);
    await ensureDepartment(db, school.id, "体育组", "DEMO_SCHOOL_PE");
    const schoolDb = await tenants.forSchool(school.id);
    const classId = await ensureClass(
      schoolDb,
      spec.stages[0] ?? 1,
      entryYear,
      1,
    );
    await ensureStudentSample(
      db,
      schoolDb,
      credentials,
      classId,
      currentYear.id,
    );

    log(`演示学校就绪：${spec.name}（${school.id}）`);
  }

  const bureauAdmin = await ensureUserWithIdentity(db, hasher, {
    username: "bureau.admin",
    realName: "演示教育局管理员",
    orgId: district.id,
    type: "bureau",
    title: "局长办公室",
    roleCode: "bureau-admin",
  });
  const agentAdmin = await ensureUserWithIdentity(db, hasher, {
    username: "agent.admin",
    realName: "演示代理商管理员",
    orgId: agent.id,
    type: "agent",
    title: "运营部",
    roleCode: "agent-admin",
  });
  const primary = await orgByCode(db, "DEMO_SCHOOL_PRIMARY");
  const schoolAdmin = await ensureUserWithIdentity(db, hasher, {
    username: "school.admin",
    realName: "演示学校管理员",
    orgId: primary.id,
    type: "school",
    title: "校长办公室",
    roleCode: "school-admin",
  });
  const teacher = await ensureUserWithIdentity(db, hasher, {
    username: "teacher.demo",
    realName: "演示体育教师",
    orgId: primary.id,
    type: "teacher",
    title: "体育组",
    roleCode: "teacher-pe",
  });
  {
    const primaryDb = await tenants.forSchool(primary.id);
    await ensureTeacherProfile(primaryDb, credentials, {
      userId: teacher.user.id,
      identityId: teacher.identityId,
    });
  }
  const multi = await ensureMultiIdentityUser(db, hasher, {
    username: "multi.demo",
    realName: "演示多身份账号",
    memberships: [
      {
        orgId: district.id,
        type: "bureau",
        roleCode: "bureau-officer",
        title: "基教科",
      },
      {
        orgId: primary.id,
        type: "teacher",
        roleCode: "teacher-pe",
        title: "体育组",
      },
    ],
  });
  log(
    `演示账号就绪：bureau.admin=${bureauAdmin.identityId} agent.admin=${agentAdmin.identityId} school.admin=${schoolAdmin.identityId} teacher.demo=${teacher.identityId} multi.demo=${multi}`,
  );
  log("演示种子完成。各账号密码均为 123456；重复执行不会产生重复数据。");
  return {
    districtId: district.id,
    agentId: agent.id,
    accounts: {
      bureauAdmin: bureauAdmin.identityId,
      agentAdmin: agentAdmin.identityId,
      schoolAdmin: schoolAdmin.identityId,
      teacher: teacher.identityId,
      multiFirst: multi,
    },
  };
}

async function main() {
  const config = loadConfig("server");
  if (!config.demoSeedEnabled) {
    console.error("生产环境禁止执行演示种子");
    process.exitCode = 1;
    return;
  }
  const registry = new DataSourceRegistry(loadDatabaseConfig());
  try {
    await runDemoSeed(registry, config);
  } finally {
    await registry.onApplicationShutdown();
  }
}

async function ensureOrg(
  db: Db,
  input: {
    type: string;
    name: string;
    code: string;
    regionCode: string | null;
  },
) {
  const [existing] = await db
    .select()
    .from(organizations)
    .where(
      and(eq(organizations.code, input.code), isNull(organizations.deletedAt)),
    )
    .limit(1);
  if (existing) return existing;
  const [row] = await db
    .insert(organizations)
    .values({
      id: v7(),
      type: input.type,
      name: input.name,
      code: input.code,
      regionCode: input.regionCode,
      status: 1,
    })
    .returning();
  if (!row) throw new Error(`组织 ${input.code} 创建失败`);
  return row;
}

async function orgByCode(db: Db, code: string) {
  const [row] = await db
    .select()
    .from(organizations)
    .where(and(eq(organizations.code, code), isNull(organizations.deletedAt)))
    .limit(1);
  if (!row) throw new Error(`未找到组织 ${code}`);
  return row;
}

async function ensureSchoolProfile(
  db: Db,
  credentials: MemberCredentials,
  schoolId: string,
  spec: {
    schoolCode: string;
    stages: readonly number[];
    stageYears: Record<string, number>;
  },
) {
  const [existing] = await db
    .select({ schoolId: schoolProfiles.schoolId })
    .from(schoolProfiles)
    .where(
      and(
        eq(schoolProfiles.schoolId, schoolId),
        isNull(schoolProfiles.deletedAt),
      ),
    )
    .limit(1);
  if (existing) return;
  await db.insert(schoolProfiles).values({
    schoolId,
    schoolCode: spec.schoolCode,
    stages: [...spec.stages],
    stageYears: spec.stageYears,
    nature: "公办",
    contactName: "演示联系人",
    contactPhone: credentials.encryptPhone("010-12345678"),
    contactPhoneHash: credentials.phoneHash("010-12345678"),
  });
}

async function ensureClass(
  schoolDb: Awaited<ReturnType<TenantService["forSchool"]>>,
  stage: number,
  entryYear: number,
  classNo: number,
) {
  let collegeId: string | null = null;
  let majorId: string | null = null;
  if (stage === 4) {
    const prepared = await ensureCollegeMajor(schoolDb);
    collegeId = prepared.collegeId;
    majorId = prepared.majorId;
  }
  const [existing] = await schoolDb.db
    .select({ id: schoolDb.t.classes.id })
    .from(schoolDb.t.classes)
    .where(
      and(
        eq(schoolDb.t.classes.stage, stage),
        eq(schoolDb.t.classes.entryYear, entryYear),
        eq(schoolDb.t.classes.classNo, classNo),
        isNull(schoolDb.t.classes.deletedAt),
      ),
    )
    .limit(1);
  if (existing) return existing.id;
  const id = v7();
  await schoolDb.db.insert(schoolDb.t.classes).values({
    id,
    stage,
    entryYear,
    classNo,
    collegeId,
    majorId,
    status: 1,
  });
  return id;
}

async function ensureDepartment(
  db: Db,
  orgId: string,
  name: string,
  code: string,
) {
  const [existing] = await db
    .select({ id: departments.id })
    .from(departments)
    .where(
      and(
        eq(departments.orgId, orgId),
        eq(departments.code, code),
        isNull(departments.deletedAt),
      ),
    )
    .limit(1);
  if (existing) return existing.id;
  const id = v7();
  await db.insert(departments).values({
    id,
    orgId,
    parentId: null,
    path: id,
    name,
    code,
    sort: 0,
    isPreset: false,
  });
  return id;
}

async function ensureCollegeMajor(
  schoolDb: Awaited<ReturnType<TenantService["forSchool"]>>,
) {
  const [college] = await schoolDb.db
    .select({ id: schoolDb.t.colleges.id })
    .from(schoolDb.t.colleges)
    .where(
      and(
        eq(schoolDb.t.colleges.name, "演示体育学院"),
        isNull(schoolDb.t.colleges.deletedAt),
      ),
    )
    .limit(1);
  const collegeId = college?.id ?? v7();
  if (!college) {
    await schoolDb.db.insert(schoolDb.t.colleges).values({
      id: collegeId,
      name: "演示体育学院",
      sort: 1,
    });
  }
  const [major] = await schoolDb.db
    .select({ id: schoolDb.t.majors.id })
    .from(schoolDb.t.majors)
    .where(
      and(
        eq(schoolDb.t.majors.name, "运动训练"),
        isNull(schoolDb.t.majors.deletedAt),
      ),
    )
    .limit(1);
  const majorId = major?.id ?? v7();
  if (!major) {
    await schoolDb.db.insert(schoolDb.t.majors).values({
      id: majorId,
      collegeId,
      name: "运动训练",
    });
  }
  return { collegeId, majorId };
}

async function ensureStudentSample(
  db: Db,
  schoolDb: Awaited<ReturnType<TenantService["forSchool"]>>,
  credentials: MemberCredentials,
  classId: string,
  academicYearId: string,
) {
  const studentNo = "DEMO001";
  const idNo = "110101201501011234";
  const [existing] = await schoolDb.db
    .select({ id: schoolDb.t.students.id })
    .from(schoolDb.t.students)
    .where(
      and(
        eq(schoolDb.t.students.studentNo, studentNo),
        isNull(schoolDb.t.students.deletedAt),
      ),
    )
    .limit(1);
  if (existing) return existing.id;
  const studentId = v7();
  const indexId = v7();
  await schoolDb.db.insert(schoolDb.t.students).values({
    id: studentId,
    studentNo,
    name: "演示学生",
    gender: 1,
    birthday: new Date("2015-01-01T00:00:00+08:00"),
    idType: "resident_id",
    idCardEnc: credentials.encryptIdCard(idNo),
    idCardHash: credentials.idCardHash("resident_id", idNo),
    classId,
    status: "studying",
    studentIndexId: indexId,
  });
  await schoolDb.db.insert(schoolDb.t.studentEnrollments).values({
    id: v7(),
    studentId,
    academicYearId,
    classId,
  });
  const idHash = credentials.idCardHash("resident_id", idNo);
  const [indexed] = await db
    .select({ id: studentIndex.id })
    .from(studentIndex)
    .where(eq(studentIndex.idHash, idHash))
    .limit(1);
  if (!indexed) {
    await db.insert(studentIndex).values({
      id: indexId,
      idHash,
      schoolId: schoolDb.schoolId,
      studentId,
      userId: null,
      status: "studying",
      history: [
        {
          schoolId: schoolDb.schoolId,
          studentId,
          status: "studying",
          at: new Date().toISOString(),
        },
      ],
    });
  }
  return studentId;
}

async function ensureTeacherProfile(
  schoolDb: Awaited<ReturnType<TenantService["forSchool"]>>,
  credentials: MemberCredentials,
  input: { userId: string; identityId: string },
) {
  const [existing] = await schoolDb.db
    .select({ id: schoolDb.t.teacherProfiles.id })
    .from(schoolDb.t.teacherProfiles)
    .where(
      and(
        eq(schoolDb.t.teacherProfiles.identityId, input.identityId),
        isNull(schoolDb.t.teacherProfiles.deletedAt),
      ),
    )
    .limit(1);
  if (existing) return existing.id;
  const phone = "13800000001";
  const [row] = await schoolDb.db
    .insert(schoolDb.t.teacherProfiles)
    .values({
      id: v7(),
      identityId: input.identityId,
      userId: input.userId,
      name: "演示体育教师",
      gender: 1,
      phoneEnc: credentials.encryptPhone(phone),
      phoneHash: credentials.phoneHash(phone),
    })
    .returning({ id: schoolDb.t.teacherProfiles.id });
  return row?.id ?? "";
}

async function ensureUser(
  db: Db,
  hasher: PasswordHasher,
  input: { username: string; realName: string },
) {
  const [existing] = await db
    .select()
    .from(users)
    .where(and(eq(users.username, input.username), isNull(users.deletedAt)))
    .limit(1);
  if (existing) return existing;
  const [row] = await db
    .insert(users)
    .values({
      id: v7(),
      username: input.username,
      realName: input.realName,
      passwordHash: await hasher.hash(DEMO_PASSWORD),
      mustChangePassword: false,
      status: 1,
    })
    .returning();
  if (!row) throw new Error(`账号 ${input.username} 创建失败`);
  return row;
}

async function ensureIdentity(
  db: Db,
  input: {
    userId: string;
    orgId: string;
    type: string;
    title: string;
    roleCode: string;
  },
) {
  const [existing] = await db
    .select()
    .from(identities)
    .where(
      and(
        eq(identities.userId, input.userId),
        eq(identities.orgId, input.orgId),
        eq(identities.type, input.type),
        isNull(identities.deletedAt),
      ),
    )
    .limit(1);
  const identity =
    existing ??
    (
      await db
        .insert(identities)
        .values({
          id: v7(),
          userId: input.userId,
          orgId: input.orgId,
          type: input.type,
          title: input.title,
          status: 1,
          sort: 0,
        })
        .returning()
    )[0];
  if (!identity) throw new Error("演示身份创建失败");
  const [role] = await db
    .select({ id: roles.id })
    .from(roles)
    .where(
      and(
        eq(roles.code, input.roleCode),
        eq(roles.kind, "preset"),
        isNull(roles.deletedAt),
      ),
    )
    .limit(1);
  if (!role)
    throw new Error(`未找到内置角色 ${input.roleCode}，请先执行 cli:init`);
  await db
    .insert(identityRoles)
    .values({ identityId: identity.id, roleId: role.id })
    .onConflictDoNothing();
  return identity;
}

async function ensureUserWithIdentity(
  db: Db,
  hasher: PasswordHasher,
  input: {
    username: string;
    realName: string;
    orgId: string;
    type: string;
    title: string;
    roleCode: string;
  },
) {
  const user = await ensureUser(db, hasher, input);
  const identity = await ensureIdentity(db, {
    userId: user.id,
    ...input,
  });
  await db
    .update(users)
    .set({ lastIdentityId: identity.id, updatedAt: new Date() })
    .where(eq(users.id, user.id));
  return { user, identityId: identity.id };
}

async function ensureMultiIdentityUser(
  db: Db,
  hasher: PasswordHasher,
  input: {
    username: string;
    realName: string;
    memberships: {
      orgId: string;
      type: string;
      roleCode: string;
      title: string;
    }[];
  },
) {
  const user = await ensureUser(db, hasher, input);
  let firstIdentityId: string | undefined;
  for (const membership of input.memberships) {
    const identity = await ensureIdentity(db, {
      userId: user.id,
      orgId: membership.orgId,
      type: membership.type,
      title: membership.title,
      roleCode: membership.roleCode,
    });
    firstIdentityId ??= identity.id;
  }
  return firstIdentityId ?? "";
}

try {
  await main();
} catch (error) {
  console.error(
    error instanceof Error ? error.message : "演示种子执行失败，请检查日志",
  );
  process.exitCode = 1;
}
