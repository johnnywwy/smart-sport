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
  guardianLinks,
  identities,
  identityRoles,
  notifications,
  organizations,
  roles,
  ropePkParticipants,
  ropePkRooms,
  schoolProfiles,
  semesters,
  studentLogins,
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

  const [currentSemester] = await db
    .select({ id: semesters.id })
    .from(semesters)
    .where(
      and(
        eq(semesters.academicYearId, currentYear.id),
        eq(semesters.isCurrent, true),
        isNull(semesters.deletedAt),
      ),
    )
    .limit(1);
  const currentSemesterId = currentSemester?.id ?? null;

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
  let demoStudent: { studentId: string; studentIndexId: string } | null = null;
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
    const sample = await ensureStudentSample(
      db,
      schoolDb,
      credentials,
      classId,
      currentYear.id,
    );
    if (spec.code === "DEMO_SCHOOL_PRIMARY") {
      demoStudent = sample;
    }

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
    const teacherProfileId = await ensureTeacherProfile(
      primaryDb,
      credentials,
      {
        userId: teacher.user.id,
        identityId: teacher.identityId,
      },
    );
    await ensureTeacherAssignment(primaryDb, {
      teacherProfileId,
      classId: await ensureClass(
        primaryDb,
        1,
        currentYear.startDate.getFullYear(),
        1,
      ),
      academicYearId: currentYear.id,
    });

    if (demoStudent) {
      await ensureDemoStudentLogin(db, hasher, {
        schoolId: primary.id,
        studentNo: "DEMO001",
        studentName: "演示学生",
        studentIndexId: demoStudent.studentIndexId,
      });
      await ensureDemoPersonalRope(primaryDb, demoStudent.studentId);
    }
  }
  const nine = await orgByCode(db, "DEMO_SCHOOL_NINE");
  const multi = await ensureMultiIdentityUser(db, hasher, {
    username: "multi.demo",
    realName: "陈老师",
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
        title: "体育教研组",
      },
      {
        orgId: primary.id,
        type: "parent",
        roleCode: "parent",
        title: "家长",
      },
      {
        orgId: primary.id,
        type: "student",
        roleCode: "student",
        title: "学生",
      },
    ],
  });
  await enrichMultiDemoH5(db, tenants, credentials, {
    primaryOrg: primary,
    nineOrg: nine,
    academicYearId: currentYear.id,
    semesterId: currentSemesterId,
    entryYear,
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
  if (existing) {
    const [studentRow] = await schoolDb.db
      .select({ studentIndexId: schoolDb.t.students.studentIndexId })
      .from(schoolDb.t.students)
      .where(eq(schoolDb.t.students.id, existing.id))
      .limit(1);
    return {
      studentId: existing.id,
      studentIndexId: studentRow?.studentIndexId ?? "",
    };
  }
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
  return { studentId, studentIndexId: indexId };
}

async function ensureTeacherProfile(
  schoolDb: Awaited<ReturnType<TenantService["forSchool"]>>,
  credentials: MemberCredentials,
  input: { userId: string; identityId: string; name?: string; phone?: string },
) {
  const targetName = input.name ?? "张明远";
  const [existing] = await schoolDb.db
    .select({
      id: schoolDb.t.teacherProfiles.id,
      name: schoolDb.t.teacherProfiles.name,
    })
    .from(schoolDb.t.teacherProfiles)
    .where(
      and(
        eq(schoolDb.t.teacherProfiles.identityId, input.identityId),
        isNull(schoolDb.t.teacherProfiles.deletedAt),
      ),
    )
    .limit(1);
  if (existing) {
    if (existing.name !== targetName) {
      await schoolDb.db
        .update(schoolDb.t.teacherProfiles)
        .set({ name: targetName, updatedAt: new Date() })
        .where(eq(schoolDb.t.teacherProfiles.id, existing.id));
    }
    return existing.id;
  }
  const phone = input.phone ?? "13800000001";
  const [row] = await schoolDb.db
    .insert(schoolDb.t.teacherProfiles)
    .values({
      id: v7(),
      identityId: input.identityId,
      userId: input.userId,
      name: targetName,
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
  if (existing) {
    if (existing.realName !== input.realName) {
      const [updated] = await db
        .update(users)
        .set({ realName: input.realName, updatedAt: new Date() })
        .where(eq(users.id, existing.id))
        .returning();
      return updated ?? existing;
    }
    return existing;
  }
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

async function ensureDemoStudentLogin(
  db: Db,
  hasher: PasswordHasher,
  input: {
    schoolId: string;
    studentNo: string;
    studentName: string;
    studentIndexId: string;
  },
) {
  const [existingLogin] = await db
    .select({ userId: studentLogins.userId })
    .from(studentLogins)
    .where(
      and(
        eq(studentLogins.schoolId, input.schoolId),
        eq(studentLogins.studentNo, input.studentNo),
        isNull(studentLogins.deletedAt),
      ),
    )
    .limit(1);
  if (existingLogin) return existingLogin.userId;
  const username = "stu_demo001";
  const user = await ensureUser(db, hasher, {
    username,
    realName: input.studentName,
  });
  await ensureIdentity(db, {
    userId: user.id,
    orgId: input.schoolId,
    type: "student",
    title: "学生",
    roleCode: "student",
  });
  await db
    .update(studentIndex)
    .set({ userId: user.id, updatedAt: new Date() })
    .where(eq(studentIndex.id, input.studentIndexId));
  await db
    .insert(studentLogins)
    .values({
      id: v7(),
      schoolId: input.schoolId,
      studentNo: input.studentNo,
      userId: user.id,
      studentIndexId: input.studentIndexId,
      syncState: "ready",
    })
    .onConflictDoNothing();
  return user.id;
}

async function ensureDemoPersonalRope(
  schoolDb: Awaited<ReturnType<TenantService["forSchool"]>>,
  studentId: string,
) {
  const deviceSn = "SR-DEMO-PERSONAL-01";
  const [existing] = await schoolDb.db
    .select({ id: schoolDb.t.ropeDevices.id })
    .from(schoolDb.t.ropeDevices)
    .where(
      and(
        eq(schoolDb.t.ropeDevices.deviceSn, deviceSn),
        isNull(schoolDb.t.ropeDevices.deletedAt),
      ),
    )
    .limit(1);
  if (existing) return existing.id;
  const [row] = await schoolDb.db
    .insert(schoolDb.t.ropeDevices)
    .values({
      id: v7(),
      deviceSn,
      qrToken: "demo-qr-personal-01",
      deviceKind: "phone_sim",
      ownership: "personal",
      ownerStudentId: studentId,
      dockStatus: "undocked",
      status: "idle",
      battery: 88,
    })
    .returning({ id: schoolDb.t.ropeDevices.id });
  return row?.id ?? "";
}

async function ensureTeacherAssignment(
  schoolDb: Awaited<ReturnType<TenantService["forSchool"]>>,
  input: {
    teacherProfileId: string;
    classId: string;
    academicYearId: string;
  },
) {
  const [existing] = await schoolDb.db
    .select({ id: schoolDb.t.teacherAssignments.id })
    .from(schoolDb.t.teacherAssignments)
    .where(
      and(
        eq(
          schoolDb.t.teacherAssignments.teacherProfileId,
          input.teacherProfileId,
        ),
        eq(schoolDb.t.teacherAssignments.classKind, "admin"),
        eq(schoolDb.t.teacherAssignments.classId, input.classId),
        eq(schoolDb.t.teacherAssignments.academicYearId, input.academicYearId),
        isNull(schoolDb.t.teacherAssignments.deletedAt),
      ),
    )
    .limit(1);
  if (existing) return existing.id;
  const [row] = await schoolDb.db
    .insert(schoolDb.t.teacherAssignments)
    .values({
      id: v7(),
      teacherProfileId: input.teacherProfileId,
      classKind: "admin",
      classId: input.classId,
      academicYearId: input.academicYearId,
      semesterId: null,
      subject: "体育",
      isHead: false,
    })
    .returning({ id: schoolDb.t.teacherAssignments.id });
  return row?.id ?? "";
}

async function enrichMultiDemoH5(
  db: Db,
  tenants: TenantService,
  credentials: MemberCredentials,
  input: {
    primaryOrg: { id: string; name: string };
    nineOrg: { id: string; name: string };
    academicYearId: string;
    semesterId: string | null;
    entryYear: number;
  },
) {
  const [multiUser] = await db
    .select()
    .from(users)
    .where(and(eq(users.username, "multi.demo"), isNull(users.deletedAt)))
    .limit(1);
  if (!multiUser) return;

  const multiIdentities = await db
    .select()
    .from(identities)
    .where(
      and(eq(identities.userId, multiUser.id), isNull(identities.deletedAt)),
    );
  const teacherIdentity = multiIdentities.find(
    (i) => i.orgId === input.primaryOrg.id && i.type === "teacher",
  );
  if (!teacherIdentity) return;

  const primaryDb = await tenants.forSchool(input.primaryOrg.id);
  const nineDb = await tenants.forSchool(input.nineOrg.id);

  // 1. 教师档案 + 2 个行政班任教（优先选学生最多的现有班级，不足则补第 2 班）
  const teacherProfileId = await ensureTeacherProfile(primaryDb, credentials, {
    userId: multiUser.id,
    identityId: teacherIdentity.id,
    name: "陈老师",
    phone: "13800000008",
  });
  await ensureClass(primaryDb, 1, input.entryYear, 1);
  await ensureClass(primaryDb, 1, input.entryYear, 2);
  const allPrimaryClasses = await primaryDb.db
    .select()
    .from(primaryDb.t.classes)
    .where(isNull(primaryDb.t.classes.deletedAt));
  allPrimaryClasses.sort(
    (a, b) => a.entryYear - b.entryYear || a.classNo - b.classNo,
  );
  const classA = allPrimaryClasses[0];
  const classB = allPrimaryClasses[1] ?? allPrimaryClasses[0];
  if (!classA || !classB) return;

  await ensureTeacherAssignment(primaryDb, {
    teacherProfileId,
    classId: classA.id,
    academicYearId: input.academicYearId,
  });
  if (classB.id !== classA.id) {
    await ensureTeacherAssignment(primaryDb, {
      teacherProfileId,
      classId: classB.id,
      academicYearId: input.academicYearId,
    });
  }
  await primaryDb.db
    .update(primaryDb.t.teacherAssignments)
    .set({ subject: "体育", updatedAt: new Date() })
    .where(
      and(
        eq(primaryDb.t.teacherAssignments.teacherProfileId, teacherProfileId),
        isNull(primaryDb.t.teacherAssignments.deletedAt),
      ),
    );

  // 取本班全部在读学生（若空库仅 1 人也不报错，真实库有 42 人）
  const classAStudents = await primaryDb.db
    .select()
    .from(primaryDb.t.students)
    .where(
      and(
        eq(primaryDb.t.students.classId, classA.id),
        isNull(primaryDb.t.students.deletedAt),
      ),
    );
  const classBStudents =
    classB.id === classA.id
      ? classAStudents
      : await primaryDb.db
          .select()
          .from(primaryDb.t.students)
          .where(
            and(
              eq(primaryDb.t.students.classId, classB.id),
              isNull(primaryDb.t.students.deletedAt),
            ),
          );

  // 2. 关联 multi.demo 的学生身份与家长双孩绑定 + 个人自购跳绳
  const primaryStudent = classAStudents[0];
  if (primaryStudent?.studentIndexId) {
    const [idxRow] = await db
      .select({ id: studentIndex.id })
      .from(studentIndex)
      .where(eq(studentIndex.id, primaryStudent.studentIndexId))
      .limit(1);
    if (idxRow) {
      await db
        .update(studentIndex)
        .set({ userId: multiUser.id, updatedAt: new Date() })
        .where(eq(studentIndex.id, primaryStudent.studentIndexId));

      const [existingLogin] = await db
        .select({ id: studentLogins.id })
        .from(studentLogins)
        .where(eq(studentLogins.studentIndexId, primaryStudent.studentIndexId))
        .limit(1);
      if (existingLogin) {
        await db
          .update(studentLogins)
          .set({
            userId: multiUser.id,
            schoolId: input.primaryOrg.id,
            studentNo: primaryStudent.studentNo ?? "20210101",
            syncState: "ready",
            deletedAt: null,
            updatedAt: new Date(),
          })
          .where(eq(studentLogins.id, existingLogin.id));
      } else {
        await db
          .insert(studentLogins)
          .values({
            id: v7(),
            schoolId: input.primaryOrg.id,
            studentNo: primaryStudent.studentNo ?? "20210101",
            userId: multiUser.id,
            studentIndexId: primaryStudent.studentIndexId,
            syncState: "ready",
          })
          .onConflictDoNothing();
      }

      const studentIdentity = multiIdentities.find(
        (i) => i.orgId === input.primaryOrg.id && i.type === "student",
      );
      if (studentIdentity && primaryStudent.name) {
        await db
          .update(identities)
          .set({ title: primaryStudent.name, updatedAt: new Date() })
          .where(eq(identities.id, studentIdentity.id));
      }

      await db
        .insert(guardianLinks)
        .values({
          id: v7(),
          userId: multiUser.id,
          studentIndexId: primaryStudent.studentIndexId,
          relation: "other",
          verifiedAt: new Date(),
        })
        .onConflictDoNothing();
    }

    const [existingPersonalRope] = await primaryDb.db
      .select({ id: primaryDb.t.ropeDevices.id })
      .from(primaryDb.t.ropeDevices)
      .where(
        and(
          eq(primaryDb.t.ropeDevices.ownerStudentId, primaryStudent.id),
          isNull(primaryDb.t.ropeDevices.deletedAt),
        ),
      )
      .limit(1);
    if (!existingPersonalRope) {
      await primaryDb.db
        .insert(primaryDb.t.ropeDevices)
        .values({
          id: v7(),
          deviceSn: "SmartRope-S2 #4821",
          qrToken: `demo-qr-${primaryStudent.id.slice(-8)}`,
          deviceKind: "hardware",
          ownership: "personal",
          ownerStudentId: primaryStudent.id,
          dockStatus: "undocked",
          status: "idle",
          battery: 86,
        })
        .onConflictDoNothing();
    }
  }

  const nineStudents = await nineDb.db
    .select()
    .from(nineDb.t.students)
    .where(isNull(nineDb.t.students.deletedAt))
    .limit(5);
  for (const candidate of nineStudents) {
    if (!candidate.studentIndexId) continue;
    const [idxRow2] = await db
      .select({ id: studentIndex.id })
      .from(studentIndex)
      .where(eq(studentIndex.id, candidate.studentIndexId))
      .limit(1);
    if (!idxRow2) continue;
    await db
      .insert(guardianLinks)
      .values({
        id: v7(),
        userId: multiUser.id,
        studentIndexId: candidate.studentIndexId,
        relation: "other",
        verifiedAt: new Date(),
      })
      .onConflictDoNothing();
    break;
  }

  if (!input.semesterId) return;

  // 3. 教学班（跳绳提高班）+ 任教分配
  let [teachingCls] = await primaryDb.db
    .select()
    .from(primaryDb.t.teachingClasses)
    .where(
      and(
        eq(primaryDb.t.teachingClasses.name, "跳绳提高班"),
        eq(primaryDb.t.teachingClasses.semesterId, input.semesterId),
        isNull(primaryDb.t.teachingClasses.deletedAt),
      ),
    )
    .limit(1);
  if (!teachingCls) {
    const [created] = await primaryDb.db
      .insert(primaryDb.t.teachingClasses)
      .values({
        id: v7(),
        academicYearId: input.academicYearId,
        semesterId: input.semesterId,
        name: "跳绳提高班",
        sportItemCode: "rope-skipping",
        status: 1,
      })
      .returning();
    teachingCls = created;
    if (teachingCls) {
      for (const stu of classAStudents.slice(0, 28)) {
        await primaryDb.db
          .insert(primaryDb.t.teachingClassStudents)
          .values({
            id: v7(),
            teachingClassId: teachingCls.id,
            studentId: stu.id,
          })
          .onConflictDoNothing();
      }
    }
  }
  if (teachingCls) {
    const [existingTa] = await primaryDb.db
      .select({ id: primaryDb.t.teacherAssignments.id })
      .from(primaryDb.t.teacherAssignments)
      .where(
        and(
          eq(primaryDb.t.teacherAssignments.teacherProfileId, teacherProfileId),
          eq(primaryDb.t.teacherAssignments.classKind, "teaching"),
          eq(primaryDb.t.teacherAssignments.classId, teachingCls.id),
          isNull(primaryDb.t.teacherAssignments.deletedAt),
        ),
      )
      .limit(1);
    if (!existingTa) {
      await primaryDb.db.insert(primaryDb.t.teacherAssignments).values({
        id: v7(),
        teacherProfileId,
        classKind: "teaching",
        classId: teachingCls.id,
        academicYearId: input.academicYearId,
        semesterId: input.semesterId,
        subject: "体育",
        isHead: false,
      });
    }
  }

  // 4. 随堂练习场次 + 考勤 + 真实跳绳成绩记录
  const classGradeOrdinal = Math.max(1, input.entryYear - classA.entryYear + 1);
  const gradeNames = ["一", "二", "三", "四", "五", "六"];
  const classALabel = `${gradeNames[classGradeOrdinal - 1] ?? "六"}年级(${classA.classNo})班`;

  const practiceTitle = `${classALabel} · 1分钟跳绳课堂练习`;
  let [practiceSession] = await primaryDb.db
    .select()
    .from(primaryDb.t.ropeSessions)
    .where(
      and(
        eq(primaryDb.t.ropeSessions.title, practiceTitle),
        isNull(primaryDb.t.ropeSessions.deletedAt),
      ),
    )
    .limit(1);
  if (!practiceSession) {
    const [created] = await primaryDb.db
      .insert(primaryDb.t.ropeSessions)
      .values({
        id: v7(),
        academicYearId: input.academicYearId,
        semesterId: input.semesterId,
        sessionType: "practice",
        title: practiceTitle,
        mode: "countdown_60",
        classIds: [classA.id],
        competitionRule: {},
        status: "ready",
        createdBy: teacherIdentity.id,
      })
      .returning();
    practiceSession = created;
    if (practiceSession) {
      for (let i = 0; i < classAStudents.length; i++) {
        const stu = classAStudents[i];
        if (!stu) continue;
        const attStatus = i === 4 ? "leave" : i === 9 ? "absent" : "present";
        await primaryDb.db
          .insert(primaryDb.t.ropeSessionAttendances)
          .values({
            id: v7(),
            sessionId: practiceSession.id,
            studentId: stu.id,
            status: attStatus,
            method: "manual",
            confirmedBy: teacherIdentity.id,
          })
          .onConflictDoNothing();
        if (attStatus === "present") {
          const jumps = 132 + ((i * 11) % 52);
          await primaryDb.db
            .insert(primaryDb.t.ropeSessionRecords)
            .values({
              id: v7(),
              sessionId: practiceSession.id,
              studentId: stu.id,
              jumps,
              trips: (i % 3) + 1,
              durationSec: 60,
              rpmAvg: jumps,
              rpmPeak: jumps + 14,
            })
            .onConflictDoNothing();
        }
      }
    }
  }

  // 5. 跨校春季跳绳对抗赛场次 + 活跃 6 位码连麦 PK 房间（2 支参赛队：本校房主 + 实验中学兄弟班）
  const pkTitle = "跨校春季跳绳对抗赛";
  let [pkRoom] = await db
    .select()
    .from(ropePkRooms)
    .where(
      and(eq(ropePkRooms.inviteCode, "652918"), isNull(ropePkRooms.deletedAt)),
    )
    .limit(1);

  let [pkSession] = await primaryDb.db
    .select()
    .from(primaryDb.t.ropeSessions)
    .where(
      and(
        eq(primaryDb.t.ropeSessions.title, pkTitle),
        isNull(primaryDb.t.ropeSessions.deletedAt),
      ),
    )
    .limit(1);

  if (!pkSession) {
    const [created] = await primaryDb.db
      .insert(primaryDb.t.ropeSessions)
      .values({
        id: v7(),
        academicYearId: input.academicYearId,
        semesterId: input.semesterId,
        sessionType: "competition",
        title: pkTitle,
        mode: "countdown_60",
        classIds: [classA.id],
        competitionRule: {},
        status: "ready",
        createdBy: teacherIdentity.id,
      })
      .returning();
    pkSession = created;
  }

  const nineClasses = await nineDb.db
    .select()
    .from(nineDb.t.classes)
    .where(isNull(nineDb.t.classes.deletedAt))
    .limit(1);
  const nineClassId = nineClasses[0]?.id ?? classB.id;
  let [guestPkSession] = await nineDb.db
    .select()
    .from(nineDb.t.ropeSessions)
    .where(
      and(
        eq(nineDb.t.ropeSessions.title, pkTitle),
        isNull(nineDb.t.ropeSessions.deletedAt),
      ),
    )
    .limit(1);
  if (!guestPkSession) {
    const [createdGuest] = await nineDb.db
      .insert(nineDb.t.ropeSessions)
      .values({
        id: v7(),
        academicYearId: input.academicYearId,
        semesterId: input.semesterId,
        sessionType: "competition",
        title: pkTitle,
        mode: "countdown_60",
        classIds: [nineClassId],
        competitionRule: {},
        status: "ready",
      })
      .returning();
    guestPkSession = createdGuest;
  }

  if (!pkRoom && pkSession && guestPkSession) {
    const roomId = v7();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 30 * 24 * 3600 * 1000);
    const [createdRoom] = await db
      .insert(ropePkRooms)
      .values({
        id: roomId,
        createdAt: now,
        updatedAt: now,
        inviteCode: "652918",
        inviteExpiresAt: expiresAt,
        hostSchoolId: input.primaryOrg.id,
        hostIdentityId: teacherIdentity.id,
        mode: "countdown_60",
        scoringMode: "avg_jumps",
        status: "waiting",
        createdBy: teacherIdentity.id,
      })
      .returning();
    pkRoom = createdRoom;
  }

  if (pkSession) {
    const existingPkAtt = await primaryDb.db
      .select({ id: primaryDb.t.ropeSessionAttendances.id })
      .from(primaryDb.t.ropeSessionAttendances)
      .where(eq(primaryDb.t.ropeSessionAttendances.sessionId, pkSession.id))
      .limit(1);
    if (existingPkAtt.length === 0) {
      for (const stu of classAStudents) {
        await primaryDb.db
          .insert(primaryDb.t.ropeSessionAttendances)
          .values({
            id: v7(),
            sessionId: pkSession.id,
            studentId: stu.id,
            status: "present",
            method: "manual",
            confirmedBy: teacherIdentity.id,
          })
          .onConflictDoNothing();
      }
    }
  }

  if (pkRoom && pkSession && guestPkSession) {
    const baseTime = Math.max(pkRoom.createdAt.getTime(), Date.now());
    await db
      .update(ropePkRooms)
      .set({
        hostSchoolId: input.primaryOrg.id,
        hostIdentityId: teacherIdentity.id,
        status: "waiting",
        inviteExpiresAt: new Date(baseTime + 30 * 24 * 3600 * 1000),
        updatedAt: new Date(baseTime),
      })
      .where(eq(ropePkRooms.id, pkRoom.id));
    await primaryDb.db
      .update(primaryDb.t.ropeSessions)
      .set({ pkRoomId: pkRoom.id, updatedAt: new Date() })
      .where(eq(primaryDb.t.ropeSessions.id, pkSession.id));
    await nineDb.db
      .update(nineDb.t.ropeSessions)
      .set({ pkRoomId: pkRoom.id, updatedAt: new Date() })
      .where(eq(nineDb.t.ropeSessions.id, guestPkSession.id));

    await db
      .delete(ropePkParticipants)
      .where(eq(ropePkParticipants.roomId, pkRoom.id));
    await db.insert(ropePkParticipants).values([
      {
        id: v7(),
        roomId: pkRoom.id,
        schoolId: input.primaryOrg.id,
        schoolName: input.primaryOrg.name,
        sessionId: pkSession.id,
        classDisplayName: classALabel,
        side: "red",
        ready: false,
        participantCount: Math.max(1, classAStudents.length),
        totalJumps: 0,
        avgJumps: 0,
        isWinner: false,
      },
      {
        id: v7(),
        roomId: pkRoom.id,
        schoolId: input.nineOrg.id,
        schoolName: input.nineOrg.name,
        sessionId: guestPkSession.id,
        classDisplayName: "初二(1)班",
        side: "blue",
        ready: true,
        participantCount: 41,
        totalJumps: 0,
        avgJumps: 0,
        isWinner: false,
      },
    ]);
  }

  // 6. multi.demo 教师发布的 2 条跳绳作业 + 学生完成明细
  const existingTasks = await primaryDb.db
    .select({ id: primaryDb.t.sportTasks.id })
    .from(primaryDb.t.sportTasks)
    .where(
      and(
        eq(primaryDb.t.sportTasks.creatorIdentityId, teacherIdentity.id),
        isNull(primaryDb.t.sportTasks.deletedAt),
      ),
    );
  if (existingTasks.length === 0) {
    const homeworkSpecs = [
      {
        label: "1分钟跳绳 × 3 组（≥140次）",
        target: 140,
        cls: classA,
        students: classAStudents,
        doneRatio: 0.85,
        hoursAhead: 9,
      },
      {
        label: "2分钟耐力跳 × 2 组（≥260次）",
        target: 260,
        cls: classB,
        students: classBStudents,
        doneRatio: 0.74,
        hoursAhead: 33,
      },
    ];
    for (const hw of homeworkSpecs) {
      const taskId = v7();
      const deliveryId = v7();
      await primaryDb.db.insert(primaryDb.t.sportTasks).values({
        id: taskId,
        academicYearId: input.academicYearId,
        semesterId: input.semesterId,
        sportItemCode: "rope-skipping",
        requirementType: "count",
        requirementValue: hw.target,
        label: hw.label,
        deadline: new Date(Date.now() + hw.hoursAhead * 3600 * 1000),
        status: "active",
        creatorIdentityId: teacherIdentity.id,
        creatorName: "陈老师",
      });
      await primaryDb.db.insert(primaryDb.t.sportTaskDeliveries).values({
        id: deliveryId,
        taskId,
        classKind: "admin",
        classId: hw.cls.id,
        expectedCount: hw.students.length,
      });
      const doneLimit = Math.floor(hw.students.length * hw.doneRatio);
      for (let i = 0; i < doneLimit; i++) {
        const stu = hw.students[i];
        if (!stu) continue;
        await primaryDb.db.insert(primaryDb.t.sportSubmissions).values({
          id: v7(),
          taskId,
          deliveryId,
          studentId: stu.id,
          value: hw.target + 6 + (i % 24),
          idempotencyKey: `demo-sub-${taskId}-${stu.id}`,
          submittedAt: new Date(Date.now() - (i + 1) * 600 * 1000),
        });
      }
    }
  }

  // 7. 家长/学生站内消息通知
  const existingNotifs = await db
    .select({ id: notifications.id })
    .from(notifications)
    .where(
      and(
        eq(notifications.userId, multiUser.id),
        eq(notifications.client, "mobile"),
        isNull(notifications.deletedAt),
      ),
    );
  if (existingNotifs.length === 0) {
    await db.insert(notifications).values([
      {
        id: v7(),
        userId: multiUser.id,
        client: "mobile" as const,
        category: "task" as const,
        title: "新跳绳作业：1分钟跳绳 × 3 组",
        content: `陈老师为${classALabel}布置了 1 分钟跳绳达标作业（≥140 次 × 3 组），请在截止时间前完成打卡。`,
        readAt: null,
        dedupeKey: `demo-msg-1-${multiUser.id}`,
      },
      {
        id: v7(),
        userId: multiUser.id,
        client: "mobile" as const,
        category: "system" as const,
        title: "今日课堂跳绳记录已同步",
        content: `孩子今日在「${practiceTitle}」已完成跳绳练习，可在「记录」页查看单场跳数与断绳明细。`,
        readAt: null,
        dedupeKey: `demo-msg-2-${multiUser.id}`,
      },
      {
        id: v7(),
        userId: multiUser.id,
        client: "mobile" as const,
        category: "system" as const,
        title: "跨校跳绳 PK 赛邀请已就绪",
        content:
          "本校将与兄弟学校开展 1 分钟跳绳连麦友谊赛，仅广播班级总次数与人均次数，保护学生隐私。",
        readAt: new Date(),
        dedupeKey: `demo-msg-3-${multiUser.id}`,
      },
    ]);
  }
}

try {
  await main();
} catch (error) {
  console.error(
    error instanceof Error ? error.message : "演示种子执行失败，请检查日志",
  );
  process.exitCode = 1;
}
