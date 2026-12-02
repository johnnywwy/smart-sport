import {
  administrativeClassListSchema,
  studentListSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { and, eq } from "drizzle-orm";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { classScopeFilter } from "../../src/infra/tenant/scope-filter.js";
import { schoolDataScopeFixture } from "../helpers/school-data-scope.js";

const required = (value: string | undefined) => {
  if (!value) throw new Error("缺少测试数据");
  return value;
};

let f: Awaited<ReturnType<typeof schoolDataScopeFixture>>;
beforeAll(async () => {
  f = await schoolDataScopeFixture();
}, 120000);
afterAll(async () => {
  vi.restoreAllMocks();
  await f?.stop();
}, 30000);

it("年级组长按动作区分全校查看和本年级修改，不能跨校或因额外负责获得缺失动作", async () => {
  const s = await f.school(),
    other = await f.school();
  const term = await f.calendar(2026);
  const actor = await f.actor(s.schoolId);
  const dep = await f.department(s.schoolId);
  await f.assign(actor.identityId, dep.id);
  await f.responsibility(dep.id, "grade", "23");
  await f.role(actor.identityId, s.schoolId, "all", "view");
  await f.role(actor.identityId, s.schoolId, "dept", "edit");
  const ids = await f.classes(s, [2026, 2025, 2024]);
  const view = await f.service.resolve(
    actor.identityId,
    "school:class:view",
    s.schoolId,
    term,
  );
  const edit = await f.service.resolve(
    actor.identityId,
    "school:class:update",
    s.schoolId,
    term,
  );
  expect(await f.rows(s, view)).toEqual([...ids].sort());
  expect(await f.rows(s, edit)).toEqual([ids[2]]);
  expect(await f.rows(other, edit)).toEqual([]);
  await f.service.requireRow(
    actor.identityId,
    "school:class:update",
    s.schoolId,
    term,
    "class",
    required(ids[2]),
  );
  await expect(
    f.service.requireRow(
      actor.identityId,
      "school:class:update",
      s.schoolId,
      term,
      "class",
      required(ids[0]),
    ),
  ).rejects.toMatchObject({ code: 90004, status: 404 });
  expect(
    await s.db
      .update(s.t.classes)
      .set({ name: "越权修改" })
      .where(
        and(eq(s.t.classes.id, required(ids[0])), classScopeFilter(s, edit)),
      )
      .returning(),
  ).toEqual([]);
  expect(
    (
      await s.db
        .select({ name: s.t.classes.name })
        .from(s.t.classes)
        .where(eq(s.t.classes.id, required(ids[0])))
    )[0]?.name,
  ).toBeNull();

  await expect(
    f.service.resolve(
      actor.identityId,
      "school:class:update",
      other.schoolId,
      term,
    ),
  ).rejects.toMatchObject({ code: 90004, status: 404 });
  await expect(
    f.service.resolve(
      actor.identityId,
      "school:class:delete",
      s.schoolId,
      term,
    ),
  ).rejects.toMatchObject({ code: 11101, status: 403 });
});

it("本部门及下级并集、本人额外负责与未分配部门均保持边界，撤权立即生效", async () => {
  const s = await f.school();
  const term = await f.calendar(2025);
  const actor = await f.actor(s.schoolId);
  const dep = await f.department(s.schoolId),
    child = await f.department(s.schoolId, dep),
    sibling = await f.department(s.schoolId);
  await f.assign(actor.identityId, dep.id);
  await f.responsibility(dep.id, "grade", "21");
  await f.responsibility(child.id, "grade", "22");
  await f.responsibility(sibling.id, "grade", "23");
  const role = await f.role(actor.identityId, s.schoolId, "dept_and_below");
  const ids = await f.classes(s, [2025, 2024, 2023]);
  const scope = () =>
    f.service.resolve(actor.identityId, "school:class:view", s.schoolId, term);
  expect(await f.rows(s, await scope())).toEqual(ids.slice(0, 2).sort());
  await f.personal(actor.identityId, "grade", "23");
  expect(await f.rows(s, await scope())).toEqual([...ids].sort());
  await f.assign(actor.identityId, null);
  expect(await f.rows(s, await scope())).toEqual([]);
  await f.pool.query(
    "UPDATE public.roles SET data_scope='personal' WHERE id=$1",
    [role],
  );
  expect(await f.rows(s, await scope())).toEqual([ids[2]]);
  await f.pool.query("UPDATE public.roles SET status=0 WHERE id=$1", [role]);
  await expect(scope()).rejects.toMatchObject({ code: 11101 });
});

it("年级随所选学年变化，学生按历史学籍而非当前班级过滤，学制外年级不授权", async () => {
  const s = await f.school({ "1": 5 });
  const current = await f.calendar(2024),
    history = await f.calendar(2023);
  const actor = await f.actor(s.schoolId);
  await f.role(actor.identityId, s.schoolId, "personal");
  await f.personal(actor.identityId, "grade", "15");
  await f.personal(actor.identityId, "grade", "16");
  const ids: [string, string] = [v7(), v7()];
  await s.db.insert(s.t.classes).values([
    { id: ids[0], stage: 1, entryYear: 2020, classNo: 1 },
    { id: ids[1], stage: 1, entryYear: 2019, classNo: 1 },
  ]);
  const students = await f.students(s, current.academicYearId, [
    required(ids[0]),
    required(ids[1]),
  ]);
  await s.db.insert(s.t.studentEnrollments).values([
    {
      id: v7(),
      academicYearId: history.academicYearId,
      studentId: required(students[0]),
      classId: required(ids[1]),
    },
  ]);
  const resolve = (term: typeof current) =>
    f.service.resolve(
      actor.identityId,
      "school:student:view",
      s.schoolId,
      term,
    );
  expect(await f.rows(s, await resolve(current))).toEqual([ids[0]]);
  expect(await f.rows(s, await resolve(current), "student")).toEqual([
    students[0],
  ]);
  expect(await f.rows(s, await resolve(history), "student")).toEqual([
    students[0],
  ]);
  expect(await f.rows(s, await resolve(history))).toEqual([ids[1]]);
  await s.db
    .update(s.t.studentEnrollments)
    .set({ deletedAt: new Date() })
    .where(eq(s.t.studentEnrollments.studentId, required(students[0])));
  expect(await f.rows(s, await resolve(current), "student")).toEqual([]);
});

it("学院选择只在本校大学范围生效，外校及已删除学院和非法年级不扩大范围", async () => {
  const s = await f.school({ "4": 4 }),
    outside = await f.school({ "4": 4 });
  const term = await f.calendar(2022);
  const actor = await f.actor(s.schoolId);
  await f.role(actor.identityId, s.schoolId, "personal");
  const college = v7(),
    major = v7(),
    foreign = v7(),
    cls = v7();
  await s.db.insert(s.t.colleges).values({ id: college, name: "学院" });
  await outside.db
    .insert(outside.t.colleges)
    .values({ id: foreign, name: "外校" });
  await s.db
    .insert(s.t.majors)
    .values({ id: major, collegeId: college, name: "专业" });
  await s.db.insert(s.t.classes).values({
    id: cls,
    stage: 4,
    entryYear: 2022,
    classNo: 1,
    collegeId: college,
    majorId: major,
  });
  await f.personal(actor.identityId, "college", foreign);
  await f.personal(actor.identityId, "grade", "45");
  const scope = () =>
    f.service.resolve(actor.identityId, "school:class:view", s.schoolId, term);
  expect(await f.rows(s, await scope())).toEqual([]);
  await f.personal(actor.identityId, "college", college);
  expect(await f.rows(s, await scope())).toEqual([cls]);
  await s.db
    .update(s.t.colleges)
    .set({ deletedAt: new Date() })
    .where(eq(s.t.colleges.id, college));
  expect(await f.rows(s, await scope())).toEqual([]);
});

it("教师行政班按学年、教学班按学期过滤，教学班只授予成员学生而非整个行政班", async () => {
  const s = await f.school();
  const term = await f.calendar(2021),
    historical = await f.calendar(2020);
  const actor = await f.actor(s.schoolId, "teacher");
  await f.role(actor.identityId, s.schoolId, "personal", "view", "teacher");
  const [admin, other] = await f.classes(s, [2021, 2020]);
  if (!admin || !other) throw new Error("缺少测试班级");
  const students = await f.students(s, term.academicYearId, [
    required(admin),
    required(other),
    required(other),
  ]);
  const teacher = v7(),
    teaching = v7(),
    next = v7(),
    unrelated = v7();
  await s.db.insert(s.t.teacherProfiles).values({
    id: teacher,
    identityId: actor.identityId,
    userId: actor.userId,
    name: "教师",
    gender: 1,
  });
  await s.db.insert(s.t.teachingClasses).values([
    {
      id: teaching,
      academicYearId: term.academicYearId,
      semesterId: term.semesterId,
      name: "本学期",
    },
    {
      id: next,
      academicYearId: term.academicYearId,
      semesterId: term.second,
      name: "下学期",
    },
    {
      id: unrelated,
      academicYearId: term.academicYearId,
      semesterId: term.semesterId,
      name: "他人任教的教学班",
    },
  ]);
  await s.db.insert(s.t.teachingClassStudents).values([
    { id: v7(), teachingClassId: teaching, studentId: required(students[1]) },
    { id: v7(), teachingClassId: next, studentId: required(students[2]) },
    { id: v7(), teachingClassId: unrelated, studentId: required(students[0]) },
  ]);
  await s.db.insert(s.t.teacherAssignments).values([
    {
      id: v7(),
      teacherProfileId: teacher,
      classKind: "admin",
      classId: required(admin),
      academicYearId: term.academicYearId,
    },
    {
      id: v7(),
      teacherProfileId: teacher,
      classKind: "teaching",
      classId: teaching,
      academicYearId: term.academicYearId,
      semesterId: term.semesterId,
    },
    {
      id: v7(),
      teacherProfileId: teacher,
      classKind: "teaching",
      classId: next,
      academicYearId: term.academicYearId,
      semesterId: term.second,
    },
  ]);
  const scope = (calendar = term) =>
    f.service.resolve(
      actor.identityId,
      "school:student:view",
      s.schoolId,
      calendar,
    );
  expect(await f.rows(s, await scope())).toEqual([admin]);
  expect(await f.rows(s, await scope(), "student")).toEqual(
    students.slice(0, 2).sort(),
  );
  expect(await f.rows(s, await scope(), "teaching")).toEqual([teaching]);
  expect(
    await f.rows(
      s,
      await scope({ ...term, semesterId: term.second }),
      "student",
    ),
  ).toEqual([students[0], students[2]].sort());
  expect(await f.rows(s, await scope(historical), "student")).toEqual([]);
  await s.db.update(s.t.teacherProfiles).set({ userId: f.admin.userId });
  expect(await f.rows(s, await scope(), "student")).toEqual([]);
  await s.db.update(s.t.teacherProfiles).set({ userId: actor.userId });
  await s.db.update(s.t.teacherAssignments).set({ deletedAt: new Date() });
  expect(await f.rows(s, await scope(), "student")).toEqual([]);
});

it("公司全校范围仍检查开通服务、学校库、日历归属；代理商尚未开放时拒绝", async () => {
  const s = await f.school();
  const term = await f.calendar(2019),
    wrong = await f.calendar(2018);
  await f.classes(s, [2019]);
  const scope = await f.service.resolve(
    f.admin.identityId,
    "school:class:view",
    s.schoolId,
    term,
  );
  expect((await f.rows(s, scope)).length).toBe(1);
  await expect(
    f.service.resolve(f.admin.identityId, "school:class:view", s.schoolId, {
      ...term,
      semesterId: wrong.semesterId,
    }),
  ).rejects.toMatchObject({ code: 90004 });
  const agent = await f.seed("agent", "agent-admin");
  await expect(
    f.service.resolve(agent.identityId, "school:class:view", s.schoolId, term),
  ).rejects.toMatchObject({ code: 90004 });
  await f.pool.query(
    "UPDATE public.school_apps SET deleted_at=now() WHERE school_id=$1 AND app_code='school'",
    [s.schoolId],
  );
  await expect(
    f.service.resolve(
      f.admin.identityId,
      "school:class:view",
      s.schoolId,
      term,
    ),
  ).rejects.toMatchObject({ code: 13001 });
});

it("计算途中范围改变会重读，连续变更拒绝返回不稳定结果", async () => {
  const s = await f.school();
  const term = await f.calendar(2017);
  const actor = await f.actor(s.schoolId);
  await f.role(actor.identityId, s.schoolId, "personal");
  await f.personal(actor.identityId, "grade", "21");
  const ids = await f.classes(s, [2017, 2016]);
  const original = f.scopeRepository.selections.bind(f.scopeRepository);
  const change = vi
    .spyOn(f.scopeRepository, "selections")
    .mockImplementationOnce(async (...args) => {
      const old = await original(...args);
      await f.pool.query(
        "UPDATE public.identity_scopes SET scope_value='22' WHERE identity_id=$1",
        [actor.identityId],
      );
      return old;
    });
  const scope = await f.service.resolve(
    actor.identityId,
    "school:class:view",
    s.schoolId,
    term,
  );
  expect(await f.rows(s, scope)).toEqual([ids[1]]);
  change.mockRestore();
  const unstable = vi
    .spyOn(f.scopeRepository, "selections")
    .mockImplementation(async (...args) => {
      const value = await original(...args);
      await f.pool.query(
        "UPDATE public.identities SET version=version+1 WHERE id=$1",
        [actor.identityId],
      );
      return value;
    });
  await expect(
    f.service.resolve(actor.identityId, "school:class:view", s.schoolId, term),
  ).rejects.toMatchObject({ status: 503 });
  unstable.mockRestore();
});

it("年级组长通过 HTTP 只看到本年级班级与学生，跨年级详情返回 404", async () => {
  const s = await f.school({ "2": 3 });
  const term = await f.calendar(2035);
  const actor = await f.actor(s.schoolId);
  const dep = await f.department(s.schoolId);
  await f.assign(actor.identityId, dep.id);
  await f.responsibility(dep.id, "grade", "23");
  await f.role(actor.identityId, s.schoolId, "dept", "view");
  const ids = await f.classes(s, [2035, 2034, 2033]);
  const roster = await f.students(s, term.academicYearId, ids);
  const query = `?academicYearId=${term.academicYearId}&semesterId=${term.semesterId}`;
  const listed = successResponseSchema(administrativeClassListSchema).parse(
    await (
      await f.request(
        `/schools/${s.schoolId}/classes${query}`,
        "GET",
        undefined,
        actor.token,
      )
    ).json(),
  ).data;
  expect(listed.items.map((row) => row.id)).toEqual([ids[2]]);
  expect(
    (
      await f.request(
        `/schools/${s.schoolId}/classes/${ids[0]}${query}`,
        "GET",
        undefined,
        actor.token,
      )
    ).status,
  ).toBe(404);
  const students = successResponseSchema(studentListSchema).parse(
    await (
      await f.request(
        `/schools/${s.schoolId}/students${query}`,
        "GET",
        undefined,
        actor.token,
      )
    ).json(),
  ).data;
  expect(students.items.map((row) => row.id)).toEqual([roster[2]]);
});

it("授权代理商经校内过滤看到整校脱敏学生，未授权学校仍拒绝", async () => {
  const s = await f.school({ "2": 3 });
  const other = await f.school({ "2": 3 });
  const term = await f.calendar(2036);
  const ids = await f.classes(s, [2036, 2035, 2034]);
  const roster = await f.students(s, term.academicYearId, ids);
  await f.pool.query(
    "UPDATE public.academic_years SET status='current', is_current=true WHERE id=$1",
    [term.academicYearId],
  );
  const agent = await f.seed("agent", null);
  const roleId = v7();
  await f.pool.query(
    "INSERT INTO public.roles(id,kind,identity_type,org_id,code,name,data_scope,base_role_id) SELECT $1,'custom','agent',$2,$1::uuid::text,'代理范围测试','all',id FROM public.roles WHERE code='agent-admin'",
    [roleId, agent.orgId],
  );
  await f.pool.query(
    "INSERT INTO public.role_grants(role_id,app_code,feature_code,level) SELECT $1,app_code,code,CASE WHEN app_code='school' AND code='student' THEN 'view' ELSE 'none' END FROM public.features",
    [roleId],
  );
  await f.pool.query("INSERT INTO public.identity_roles VALUES($1,$2)", [
    agent.identityId,
    roleId,
  ]);
  const validTo = new Date("2037-08-31T00:00:00+08:00").toISOString();
  const created = await f.request(
    `/schools/${s.schoolId}/agent-grants`,
    "POST",
    {
      agentId: agent.orgId,
      permissions: ["school:student:view"],
      validTo,
      version: 0,
    },
    f.admin.token,
  );
  expect(created.status).toBe(201);
  const query = `?academicYearId=${term.academicYearId}&semesterId=${term.semesterId}`;
  const students = successResponseSchema(studentListSchema).parse(
    await (
      await f.request(
        `/schools/${s.schoolId}/students${query}`,
        "GET",
        undefined,
        agent.token,
      )
    ).json(),
  ).data;
  expect(students.items.map((row) => row.id).sort()).toEqual(
    [...roster].sort(),
  );
  expect(students.items[0]?.maskedIdNo).not.toBe("测试密文");
  // 未授权学校：校外人员即使有角色也被数据范围层拒绝。
  expect(
    (
      await f.request(
        `/schools/${other.schoolId}/students${query}`,
        "GET",
        undefined,
        agent.token,
      )
    ).status,
  ).toBe(404);
});
