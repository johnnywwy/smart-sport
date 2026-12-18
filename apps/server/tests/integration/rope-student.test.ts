import {
  apiResponseSchema,
  ropeGuardianRecordsSchema,
  ropeSessionMutationResultSchema,
  ropeStudentRecordsSchema,
  ropeStudentSessionsSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { eq } from "drizzle-orm";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it } from "vitest";
import { schoolDataScopeFixture } from "../helpers/school-data-scope.js";

let f: Awaited<ReturnType<typeof schoolDataScopeFixture>>;
beforeAll(async () => {
  f = await schoolDataScopeFixture();
}, 120000);
afterAll(async () => {
  await f?.stop();
}, 30000);

const base = (schoolId: string, suffix = "") =>
  `/schools/${schoolId}/rope${suffix}`;

async function openAndGrant(schoolId: string, roleId: string) {
  await f.pool.query(
    "UPDATE public.role_grants SET level='manage' WHERE role_id=$1 AND app_code='rope'",
    [roleId],
  );
  await f.pool.query(
    `INSERT INTO public.school_apps(id,school_id,app_code,start_date,end_date,source)
     SELECT $1,school_id,'rope',service_start,service_end,'contract' FROM public.school_subscriptions WHERE school_id=$2 AND deleted_at IS NULL
     ON CONFLICT(school_id,app_code) WHERE deleted_at IS NULL DO NOTHING`,
    [v7(), schoolId],
  );
}

async function grantMobileRope(
  identityId: string,
  schoolId: string,
  identityType: "student" | "parent",
  actions: string[],
) {
  const id = v7();
  await f.pool.query(
    "INSERT INTO public.roles(id,kind,identity_type,org_id,code,name,data_scope,base_role_id) SELECT $1,'custom',$2,$3,$1::uuid::text,'跳绳测试角色','personal',id FROM public.roles WHERE code=$4",
    [id, identityType, schoolId, identityType],
  );
  await f.pool.query(
    "INSERT INTO public.role_grants(role_id,app_code,feature_code,level,actions) VALUES($1,'rope','session','custom',$2)",
    [id, actions],
  );
  await f.pool.query("INSERT INTO public.identity_roles VALUES($1,$2)", [
    identityId,
    id,
  ]);
}

it("学生只看本班场次可上报，家长只读绑定孩子，未绑定 404", async () => {
  const school = await f.school({ "2": 3 });
  const admin = await f.actor(school.schoolId);
  const roleId = await f.role(
    admin.identityId,
    school.schoolId,
    "all",
    "manage",
  );
  await openAndGrant(school.schoolId, roleId);
  const term = await f.calendar(2050);
  const classA = v7();
  const classB = v7();
  await school.db.insert(school.t.classes).values([
    { id: classA, stage: 2, entryYear: 2024, classNo: 1 },
    { id: classB, stage: 2, entryYear: 2025, classNo: 2 },
  ]);
  const [studentAId] = await f.students(school, term.academicYearId, [classA]);
  const [studentBId] = await f.students(school, term.academicYearId, [classB]);
  const [rowA] = await school.db
    .select({ idx: school.t.students.studentIndexId })
    .from(school.t.students)
    .where(eq(school.t.students.id, studentAId as string));
  const [rowB] = await school.db
    .select({ idx: school.t.students.studentIndexId })
    .from(school.t.students)
    .where(eq(school.t.students.id, studentBId as string));
  const studentIndexA = rowA?.idx as string;
  const studentIndexB = rowB?.idx as string;
  await f.pool.query(
    "INSERT INTO public.student_index(id,id_hash,school_id,student_id,status) VALUES($1,$2,$3,$4,'studying'),($5,$6,$3,$7,'studying') ON CONFLICT (id) DO NOTHING",
    [
      studentIndexA,
      "a".repeat(64),
      school.schoolId,
      studentAId,
      studentIndexB,
      "b".repeat(64),
      studentBId,
    ],
  );

  const studentActor = await f.seedMobile(
    "student",
    "student",
    school.schoolId,
  );
  await grantMobileRope(studentActor.identityId, school.schoolId, "student", [
    "view",
    "submit",
  ]);
  await f.pool.query(
    "INSERT INTO public.student_logins(id,student_index_id,school_id,student_no,user_id,sync_state) VALUES($1,$2,$3,'S001',$4,'ready')",
    [v7(), studentIndexA, school.schoolId, studentActor.userId],
  );
  const parentActor = await f.seedMobile("parent", "parent", school.schoolId);
  await grantMobileRope(parentActor.identityId, school.schoolId, "parent", [
    "view",
  ]);
  await f.pool.query(
    "INSERT INTO public.guardian_links(id,user_id,student_index_id,relation) VALUES($1,$2,$3,'mother')",
    [v7(), parentActor.userId, studentIndexA],
  );

  const sid = school.schoolId;
  async function makeSession(classId: string, title: string) {
    const res = await f.request(
      base(sid, "/sessions"),
      "POST",
      {
        academicYearId: term.academicYearId,
        semesterId: term.semesterId,
        title,
        mode: "countdown_60",
        classIds: [classId],
      },
      admin.token,
      v7(),
    );
    expect(res.status).toBe(201);
    return successResponseSchema(ropeSessionMutationResultSchema).parse(
      await res.json(),
    ).data;
  }
  const sessionA = await makeSession(classA, "A班跳绳课");
  const sessionB = await makeSession(classB, "B班跳绳课");
  await f.request(
    base(sid, `/sessions/${sessionA.id}/control`),
    "POST",
    { command: "START" },
    admin.token,
    v7(),
  );

  // 学生场次只含本班
  const listRes = await f.request(
    base(sid, "/student/sessions"),
    "GET",
    undefined,
    studentActor.token,
  );
  if (listRes.status !== 200)
    throw new Error(
      `student/sessions ${listRes.status} ${await listRes.clone().text()}`,
    );
  expect(listRes.status).toBe(200);
  const list = successResponseSchema(ropeStudentSessionsSchema).parse(
    await listRes.json(),
  ).data;
  expect(list.items.map((i) => i.id)).toContain(sessionA.id);
  expect(list.items.map((i) => i.id)).not.toContain(sessionB.id);
  expect(list.items.find((i) => i.id === sessionA.id)?.canReport).toBe(true);
  expect(list.items.find((i) => i.id === sessionA.id)?.studentId).toBe(
    studentAId,
  );

  // 学生上报本人场次计数
  const tel = await f.request(
    base(sid, `/sessions/${sessionA.id}/telemetry`),
    "POST",
    { studentId: studentAId, jumps: 88, trips: 1, durationSec: 40 },
    studentActor.token,
    v7(),
  );
  expect(tel.status).toBe(200);

  // 学生跨班场次上报应 20707（B班场次未 START 则 20704，先 START 由管理员发令）
  await f.request(
    base(sid, `/sessions/${sessionB.id}/control`),
    "POST",
    { command: "START" },
    admin.token,
    v7(),
  );
  const cross = await f.request(
    base(sid, `/sessions/${sessionB.id}/telemetry`),
    "POST",
    { studentId: studentAId, jumps: 10, trips: 0 },
    studentActor.token,
    v7(),
  );
  expect([400, 403, 404]).toContain(cross.status);

  // 学生历史只含本人
  const recRes = await f.request(
    base(sid, "/student/records?page=1&pageSize=20"),
    "GET",
    undefined,
    studentActor.token,
  );
  expect(recRes.status).toBe(200);
  const recs = successResponseSchema(ropeStudentRecordsSchema).parse(
    await recRes.json(),
  ).data;
  expect(recs.total).toBe(1);
  expect(recs.items[0]?.jumps).toBe(88);

  // 家长只读绑定孩子
  const gRes = await f.request(
    base(
      sid,
      `/guardian/records?studentIndexId=${studentIndexA}&page=1&pageSize=20`,
    ),
    "GET",
    undefined,
    parentActor.token,
  );
  expect(gRes.status).toBe(200);
  const g = successResponseSchema(ropeGuardianRecordsSchema).parse(
    await gRes.json(),
  ).data;
  expect(g.total).toBe(1);
  expect(g.items[0]?.jumps).toBe(88);

  // 家长看未绑定孩子 404；家长上报应被拒（只读）
  const gBad = await f.request(
    base(
      sid,
      `/guardian/records?studentIndexId=${studentIndexB}&page=1&pageSize=20`,
    ),
    "GET",
    undefined,
    parentActor.token,
  );
  expect(gBad.status).toBe(404);
  const parentReport = await f.request(
    base(sid, `/sessions/${sessionA.id}/telemetry`),
    "POST",
    { studentId: studentAId, jumps: 999, trips: 0 },
    parentActor.token,
    v7(),
  );
  expect([400, 403, 404]).toContain(parentReport.status);
  void apiResponseSchema;
});
