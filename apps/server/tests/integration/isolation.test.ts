import {
  administrativeClassListSchema,
  agentGrantMutationResultSchema,
  studentListSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { calculateVisibleScope } from "@smart-sport/domain";
import { eq } from "drizzle-orm";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { schoolDataScopeFixture } from "../helpers/school-data-scope.js";

let f: Awaited<ReturnType<typeof schoolDataScopeFixture>>;
beforeAll(async () => {
  f = await schoolDataScopeFixture();
}, 120000);
afterAll(async () => {
  vi.restoreAllMocks();
  await f?.stop();
}, 30000);

const calendar = (term: { academicYearId: string; semesterId: string }) =>
  `?academicYearId=${term.academicYearId}&semesterId=${term.semesterId}`;
async function classesOf(
  schoolId: string,
  term: ReturnType<typeof calendar>,
  token: string,
) {
  const response = await f.request(
    `/schools/${schoolId}/classes${term}`,
    "GET",
    undefined,
    token,
  );
  if (response.status !== 200) return response.status;
  return successResponseSchema(administrativeClassListSchema)
    .parse(await response.json())
    .data.items.map((row) => row.id)
    .sort();
}
async function studentsOf(
  schoolId: string,
  term: ReturnType<typeof calendar>,
  token: string,
) {
  const response = await f.request(
    `/schools/${schoolId}/students${term}`,
    "GET",
    undefined,
    token,
  );
  if (response.status !== 200) return response.status;
  return successResponseSchema(studentListSchema)
    .parse(await response.json())
    .data.items.map((row) => row.id)
    .sort();
}

it("跨校：租户库与接口都不串校，本校身份访问外校返回 404", async () => {
  const a = await f.school(),
    b = await f.school();
  const term = await f.calendar(2030);
  const member = await f.actor(a.schoolId);
  await f.role(member.identityId, a.schoolId, "all", "view");
  const [only] = await f.classes(a, [2030]);
  // 数据层：学校乙的 schema 里没有学校甲的班级，物理行的 id 不会跨越学校表。
  expect(
    await b.db
      .select({ id: b.t.classes.id })
      .from(b.t.classes)
      .where(eq(b.t.classes.id, only as string)),
  ).toEqual([]);
  // 接口层：本校身份读取外校同功能仍返回 404，不因拥有功能权限而放宽。
  expect(await classesOf(b.schoolId, calendar(term), member.token)).toBe(404);
  expect(await classesOf(a.schoolId, calendar(term), member.token)).toEqual([
    only,
  ]);
});

it("跨部门：本部门只按自身负责的年级过滤，未分配其他部门的数据", async () => {
  const s = await f.school({ "2": 3 });
  const term = await f.calendar(2031);
  const member = await f.actor(s.schoolId),
    outsider = await f.actor(s.schoolId);
  const own = await f.department(s.schoolId),
    peer = await f.department(s.schoolId);
  await f.assign(member.identityId, own.id);
  await f.responsibility(own.id, "grade", "23");
  await f.role(member.identityId, s.schoolId, "dept", "view");
  await f.assign(outsider.identityId, peer.id);
  await f.role(outsider.identityId, s.schoolId, "dept", "view");
  const ids = await f.classes(s, [2031, 2030, 2029]);
  const roster = await f.students(s, term.academicYearId, ids);
  expect(await classesOf(s.schoolId, calendar(term), member.token)).toEqual([
    ids[2],
  ]);
  expect(await studentsOf(s.schoolId, calendar(term), member.token)).toEqual([
    roster[2],
  ]);
  expect(
    (
      await f.request(
        `/schools/${s.schoolId}/classes/${ids[0]}${calendar(term)}`,
        "GET",
        undefined,
        member.token,
      )
    ).status,
  ).toBe(404);
  // 同级但没有负责范围的部门看不到任何行，不会因同校就共享数据。
  expect(await classesOf(s.schoolId, calendar(term), outsider.token)).toEqual(
    [],
  );
});

it("教师班级：只看到自己任教的行政班与其学生，其他班返回 404", async () => {
  const s = await f.school({ "2": 3 });
  const term = await f.calendar(2032);
  const actor = await f.actor(s.schoolId, "teacher");
  await f.role(actor.identityId, s.schoolId, "personal", "view", "teacher");
  const [mine, other] = await f.classes(s, [2032, 2031]);
  const roster = await f.students(s, term.academicYearId, [
    mine as string,
    other as string,
  ]);
  const teacher = v7();
  await s.db.insert(s.t.teacherProfiles).values({
    id: teacher,
    identityId: actor.identityId,
    userId: actor.userId,
    name: "任课教师",
    gender: 1,
  });
  await s.db.insert(s.t.teacherAssignments).values({
    id: v7(),
    teacherProfileId: teacher,
    classKind: "admin",
    classId: mine as string,
    academicYearId: term.academicYearId,
  });
  expect(await classesOf(s.schoolId, calendar(term), actor.token)).toEqual([
    mine,
  ]);
  expect(await studentsOf(s.schoolId, calendar(term), actor.token)).toEqual([
    roster[0],
  ]);
  expect(
    (
      await f.request(
        `/schools/${s.schoolId}/classes/${other}${calendar(term)}`,
        "GET",
        undefined,
        actor.token,
      )
    ).status,
  ).toBe(404);
  // 撤销任课后立即不再可见。
  await s.db
    .update(s.t.teacherAssignments)
    .set({ deletedAt: new Date() })
    .where(eq(s.t.teacherAssignments.teacherProfileId, teacher));
  expect(await classesOf(s.schoolId, calendar(term), actor.token)).toEqual([]);
});

it("代理商撤销：授权期间可见，收回后下一次请求即 404", async () => {
  const s = await f.school({ "2": 3 });
  const term = await f.calendar(2033);
  await f.pool.query(
    "UPDATE public.academic_years SET status='current', is_current=true WHERE id=$1",
    [term.academicYearId],
  );
  const ids = await f.classes(s, [2033, 2032]);
  const agent = await f.seed("agent", null);
  const roleId = v7();
  await f.pool.query(
    "INSERT INTO public.roles(id,kind,identity_type,org_id,code,name,data_scope,base_role_id) SELECT $1,'custom','agent',$2,$1::uuid::text,'隔离测试代理','all',id FROM public.roles WHERE code='agent-admin'",
    [roleId, agent.orgId],
  );
  await f.pool.query(
    "INSERT INTO public.role_grants(role_id,app_code,feature_code,level) SELECT $1,app_code,code,CASE WHEN app_code='school' AND code='class' THEN 'view' ELSE 'none' END FROM public.features",
    [roleId],
  );
  await f.pool.query("INSERT INTO public.identity_roles VALUES($1,$2)", [
    agent.identityId,
    roleId,
  ]);
  const validTo = new Date("2034-08-31T00:00:00+08:00").toISOString();
  const created = await f.request(
    `/schools/${s.schoolId}/agent-grants`,
    "POST",
    {
      agentId: agent.orgId,
      permissions: ["school:class:view"],
      validTo,
      version: 0,
    },
    f.admin.token,
  );
  expect(created.status).toBe(201);
  const granted = successResponseSchema(agentGrantMutationResultSchema).parse(
    await created.json(),
  ).data;
  expect(await classesOf(s.schoolId, calendar(term), agent.token)).toEqual(
    [...ids].sort(),
  );
  expect(
    (
      await f.request(
        `/schools/${s.schoolId}/agent-grants/${granted.id}/revoke`,
        "POST",
        { reason: "隔离回归收回", version: 0 },
        f.admin.token,
      )
    ).status,
  ).toBe(201);
  expect(await classesOf(s.schoolId, calendar(term), agent.token)).toBe(404);
});

it("学生本人：学生/家长范围固定为本人或孩子，额外学校范围不能放宽", async () => {
  const input = {
    option: "all" as const,
    hasDepartment: false,
    department: [],
    departmentAndBelow: [],
    extra: [{ kind: "schools" as const, schoolIds: ["school-a"] }],
  };
  expect(
    calculateVisibleScope({
      ...input,
      identity: { type: "student", studentId: "student-a" },
    }),
  ).toEqual({ kind: "self", studentId: "student-a" });
  expect(
    calculateVisibleScope({
      ...input,
      identity: { type: "parent", studentIds: ["student-b", "student-a"] },
    }),
  ).toEqual({ kind: "children", studentIds: ["student-a", "student-b"] });
});
