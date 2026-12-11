import {
  administrativeClassListSchema,
  administrativeClassSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { eq } from "drizzle-orm";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { ClassesRepository } from "../../src/modules/school/classes/index.js";
import { schoolDataScopeFixture } from "../helpers/school-data-scope.js";

let f: Awaited<ReturnType<typeof schoolDataScopeFixture>>;
beforeAll(async () => {
  f = await schoolDataScopeFixture();
}, 120000);
afterAll(async () => {
  vi.restoreAllMocks();
  await f?.stop();
}, 30000);
const query = (
  term: { academicYearId: string; semesterId: string },
  extra: Record<string, string> = {},
) =>
  new URLSearchParams({
    academicYearId: term.academicYearId,
    semesterId: term.semesterId,
    ...extra,
  }).toString();
async function list(
  schoolId: string,
  term: { academicYearId: string; semesterId: string },
  token = f.admin.token,
  extra: Record<string, string> = {},
) {
  const response = await f.request(
    `/schools/${schoolId}/classes?${query(term, extra)}`,
    "GET",
    undefined,
    token,
  );
  expect(response.status).toBe(200);
  return successResponseSchema(administrativeClassListSchema).parse(
    await response.json(),
  ).data;
}
it("年级随所选学年及五年制变化，显示名支持搜索、筛选和稳定分页", async () => {
  const s = await f.school({ "1": 5 });
  const term = await f.calendar(2026),
    previous = await f.calendar(2025);
  const ids = [v7(), v7(), v7()];
  await s.db.insert(s.t.classes).values([
    { id: ids[0], stage: 1, entryYear: 2022, classNo: 1 },
    { id: ids[1], stage: 1, entryYear: 2021, classNo: 2 },
    { id: ids[2], stage: 1, entryYear: 2027, classNo: 3, name: "特色_%班" },
  ]);
  const current = await list(s.schoolId, term);
  expect(current.items.find((row) => row.id === ids[0])).toMatchObject({
    gradeName: "五年级",
    displayName: "五年级(1)班",
    gradeCode: 15,
  });
  expect(current.items.find((row) => row.id === ids[1])).toMatchObject({
    gradeStatus: "graduated",
    gradeName: "已毕业",
  });
  expect(current.items.find((row) => row.id === ids[2])).toMatchObject({
    gradeStatus: "not-enrolled",
    displayName: "特色_%班",
  });
  expect(
    (await list(s.schoolId, previous)).items.find((row) => row.id === ids[0])
      ?.gradeName,
  ).toBe("四年级");
  expect(
    (await list(s.schoolId, term, undefined, { grade: "15" })).items.map(
      (row) => row.id,
    ),
  ).toEqual([ids[0]]);
  expect(
    (await list(s.schoolId, term, undefined, { keyword: "五年级(1)" })).total,
  ).toBe(1);
  expect(
    (await list(s.schoolId, term, undefined, { keyword: "_%" })).items.map(
      (row) => row.id,
    ),
  ).toEqual([ids[2]]);
  const page = await list(s.schoolId, term, undefined, {
    pageSize: "1",
    page: "2",
  });
  expect(page).toMatchObject({ total: 3, page: 2, pageSize: 1 });
  expect(page.items.map((row) => row.id)).toEqual([ids[0]]);
});
it("全校查看与本年级编辑按行分开，撤销负责范围后详情404，跨校与无功能拒绝", async () => {
  const s = await f.school(),
    other = await f.school(),
    term = await f.calendar(2024);
  const actor = await f.actor(s.schoolId),
    dep = await f.department(s.schoolId);
  await f.assign(actor.identityId, dep.id);
  await f.responsibility(dep.id, "grade", "23");
  await f.role(actor.identityId, s.schoolId, "all", "view");
  await f.role(actor.identityId, s.schoolId, "dept", "manage");
  const ids = await f.classes(s, [2024, 2022]);
  const rows = (await list(s.schoolId, term, actor.token)).items;
  expect(rows.find((row) => row.id === ids[0])?.allowedActions).toEqual([]);
  expect(rows.find((row) => row.id === ids[1])?.allowedActions).toEqual([
    "update",
    "delete",
  ]);
  const personal = await f.actor(s.schoolId);
  await f.role(personal.identityId, s.schoolId, "personal");
  await f.personal(personal.identityId, "grade", "23");
  const url = `/schools/${s.schoolId}/classes/${ids[1]}?${query(term)}`;
  const detail = await f.request(url, "GET", undefined, personal.token);
  expect(detail.status).toBe(200);
  expect(
    successResponseSchema(administrativeClassSchema).parse(await detail.json())
      .data.id,
  ).toBe(ids[1]);
  await f.pool.query(
    "DELETE FROM public.identity_scopes WHERE identity_id=$1",
    [personal.identityId],
  );
  expect((await f.request(url, "GET", undefined, personal.token)).status).toBe(
    404,
  );
  expect(
    (
      await f.request(
        `/schools/${other.schoolId}/classes?${query(term)}`,
        "GET",
        undefined,
        actor.token,
      )
    ).status,
  ).toBe(404);
  const none = await f.actor(s.schoolId);
  expect(
    (
      await f.request(
        `/schools/${s.schoolId}/classes?${query(term)}`,
        "GET",
        undefined,
        none.token,
      )
    ).status,
  ).toBe(403);
  expect((await f.request(url, "GET", undefined, actor.account)).status).toBe(
    401,
  );
});
it("学生数按学年学籍而非当前班级统计，任课只含同学年有效行政班记录", async () => {
  const s = await f.school(),
    term = await f.calendar(2023),
    old = await f.calendar(2022);
  const ids = await f.classes(s, [2023, 2022]);
  const a = ids[0],
    b = ids[1];
  if (!a || !b) throw new Error("缺班级");
  const students = await f.students(s, term.academicYearId, [a, a, b]);
  await s.db
    .update(s.t.students)
    .set({ classId: b })
    .where(eq(s.t.students.id, students[0] as string));
  await s.db
    .update(s.t.students)
    .set({ deletedAt: new Date() })
    .where(eq(s.t.students.id, students[1] as string));
  const teacher = v7();
  await s.db.insert(s.t.teacherProfiles).values({
    id: teacher,
    identityId: v7(),
    userId: v7(),
    name: "王老师",
    gender: 1,
  });
  await s.db.insert(s.t.teacherAssignments).values([
    {
      id: v7(),
      teacherProfileId: teacher,
      classKind: "admin",
      classId: a,
      academicYearId: term.academicYearId,
      isHead: true,
    },
    {
      id: v7(),
      teacherProfileId: teacher,
      classKind: "admin",
      classId: b,
      academicYearId: old.academicYearId,
    },
  ]);
  const rows = (await list(s.schoolId, term)).items;
  expect(rows.find((row) => row.id === a)).toMatchObject({
    studentCount: 1,
    teachers: [{ id: teacher, name: "王老师", subject: "pe", isHead: true }],
  });
  expect(rows.find((row) => row.id === b)).toMatchObject({
    studentCount: 1,
    teachers: [],
  });
});
it("错误日历与参数拒绝，查询期间撤权不返回旧班级结果", async () => {
  const s = await f.school(),
    term = await f.calendar(2021),
    wrong = await f.calendar(2020);
  await f.classes(s, [2021]);
  expect(
    (
      await f.request(
        `/schools/${s.schoolId}/classes?${query({ ...term, semesterId: wrong.semesterId })}`,
      )
    ).status,
  ).toBe(404);
  expect(
    (
      await f.request(
        `/schools/${s.schoolId}/classes?${query(term, { stage: "1", grade: "23" })}`,
      )
    ).status,
  ).toBe(400);
  const actor = await f.actor(s.schoolId);
  await f.role(actor.identityId, s.schoolId, "personal");
  await f.personal(actor.identityId, "grade", "21");
  const repository = f.app.get(ClassesRepository),
    original = repository.list.bind(repository);
  const change = vi
    .spyOn(repository, "list")
    .mockImplementationOnce(async (...args) => {
      const rows = await original(...args);
      await f.pool.query(
        "DELETE FROM public.identity_scopes WHERE identity_id=$1",
        [actor.identityId],
      );
      return rows;
    });
  try {
    expect((await list(s.schoolId, term, actor.token)).items).toEqual([]);
  } finally {
    change.mockRestore();
  }
});

it("教师只见本学年任教行政班，大学班级返回本校学院专业且不泄露软删除名称", async () => {
  const s = await f.school(),
    term = await f.calendar(2019),
    ids = await f.classes(s, [2019, 2018]);
  const actor = await f.actor(s.schoolId, "teacher");
  await f.role(actor.identityId, s.schoolId, "personal", "view", "teacher");
  const teacher = v7();
  await s.db.insert(s.t.teacherProfiles).values({
    id: teacher,
    identityId: actor.identityId,
    userId: actor.userId,
    name: "体育老师",
    gender: 1,
  });
  await s.db.insert(s.t.teacherAssignments).values({
    id: v7(),
    teacherProfileId: teacher,
    classKind: "admin",
    classId: ids[0] as string,
    academicYearId: term.academicYearId,
  });
  expect(
    (await list(s.schoolId, term, actor.token)).items.map((row) => row.id),
  ).toEqual([ids[0]]);
  expect(
    (
      await f.request(
        `/schools/${s.schoolId}/classes/${ids[1]}?${query(term)}`,
        "GET",
        undefined,
        actor.token,
      )
    ).status,
  ).toBe(404);
  const uni = await f.school({ "4": 4 }),
    college = v7(),
    major = v7(),
    id = v7();
  await uni.db.insert(uni.t.colleges).values({ id: college, name: "体育学院" });
  await uni.db
    .insert(uni.t.majors)
    .values({ id: major, collegeId: college, name: "运动训练" });
  await uni.db.insert(uni.t.classes).values({
    id,
    stage: 4,
    entryYear: 2019,
    classNo: 1,
    collegeId: college,
    majorId: major,
  });
  expect((await list(uni.schoolId, term)).items[0]).toMatchObject({
    gradeName: "大一",
    college: { id: college, name: "体育学院" },
    major: { id: major, name: "运动训练" },
  });
  await uni.db.update(uni.t.majors).set({ deletedAt: new Date() });
  expect((await list(uni.schoolId, term)).items[0]?.major).toBeNull();
});
it("学校学制外年级筛选为空，缺失详情404，宽限期查询可用但不授予写动作", async () => {
  const s = await f.school({ "1": 5 }),
    term = await f.calendar(2017);
  await s.db
    .insert(s.t.classes)
    .values({ id: v7(), stage: 1, entryYear: 2012, classNo: 1 });
  expect((await list(s.schoolId, term, undefined, { grade: "16" })).total).toBe(
    0,
  );
  expect(
    (await f.request(`/schools/${s.schoolId}/classes/${v7()}?${query(term)}`))
      .status,
  ).toBe(404);
  const { calendarDays, shanghaiDate, shanghaiInstant } = await import(
    "@smart-sport/domain"
  );
  const today = shanghaiDate(new Date());
  await f.pool.query(
    "UPDATE public.school_subscriptions SET service_start=$2,service_end=$3,grace_days=2 WHERE school_id=$1",
    [
      s.schoolId,
      shanghaiInstant(calendarDays(today, -30)),
      shanghaiInstant(calendarDays(today, -1)),
    ],
  );
  expect((await list(s.schoolId, term)).items[0]?.allowedActions).toEqual([]);
});
