import {
  classOptionsSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import {
  ClassesRepository,
  ClassMutationsService,
} from "../../src/modules/school/classes/index.js";
import { schoolDataScopeFixture } from "../helpers/school-data-scope.js";

let f: Awaited<ReturnType<typeof schoolDataScopeFixture>>;
beforeAll(async () => {
  f = await schoolDataScopeFixture();
}, 120000);
afterAll(async () => {
  vi.restoreAllMocks();
  await f?.stop();
}, 30000);
const url = (
  schoolId: string,
  calendar: { academicYearId: string; semesterId: string },
  action = "view",
) =>
  `/schools/${schoolId}/classes/options?${new URLSearchParams({ academicYearId: calendar.academicYearId, semesterId: calendar.semesterId, action })}`;
async function options(
  schoolId: string,
  calendar: { academicYearId: string; semesterId: string },
  action = "view",
  token = f.admin.token,
) {
  const response = await f.request(
    url(schoolId, calendar, action),
    "GET",
    undefined,
    token,
  );
  expect(response.status).toBe(200);
  return successResponseSchema(classOptionsSchema).parse(await response.json())
    .data;
}
it("读取实际五年制与所选学年，初高中年级独立；不要求档案管理权限", async () => {
  const s = await f.school({ "1": 5, "2": 4, "3": 3 }),
    term = await f.calendar(2026),
    previous = await f.calendar(2025);
  const actor = await f.actor(s.schoolId);
  await f.role(actor.identityId, s.schoolId, "all", "manage");
  const current = await options(s.schoolId, term, "view", actor.token);
  expect(current.grades.map((g) => g.code)).toEqual([
    11, 12, 13, 14, 15, 21, 22, 23, 24, 31, 32, 33,
  ]);
  expect(current.grades.find((g) => g.code === 15)).toMatchObject({
    name: "五年级",
    entryYear: 2022,
  });
  expect(current.canCreate).toBe(true);
  expect(
    (await options(s.schoolId, previous, "create", actor.token)).grades.find(
      (g) => g.code === 15,
    )?.entryYear,
  ).toBe(2021);
});
it("全校查看与本年级新增独立，新增候选不依赖查看权限，功能不足403与跨校404", async () => {
  const s = await f.school(),
    other = await f.school(),
    term = await f.calendar(2024),
    actor = await f.actor(s.schoolId),
    dep = await f.department(s.schoolId);
  await f.assign(actor.identityId, dep.id);
  await f.responsibility(dep.id, "grade", "23");
  await f.role(actor.identityId, s.schoolId, "all", "view");
  await f.role(actor.identityId, s.schoolId, "dept", "manage");
  expect(
    (await options(s.schoolId, term, "view", actor.token)).grades.map(
      (g) => g.code,
    ),
  ).toEqual([21, 22, 23]);
  expect(
    (await options(s.schoolId, term, "create", actor.token)).grades.map(
      (g) => g.code,
    ),
  ).toEqual([23]);
  const createOnly = await f.actor(s.schoolId);
  const roleId = await f.role(createOnly.identityId, s.schoolId, "all", "none");
  await f.pool.query(
    "UPDATE public.role_grants SET level='custom',actions=ARRAY['create'] WHERE role_id=$1 AND app_code='school' AND feature_code='class'",
    [roleId],
  );
  expect(
    (await options(s.schoolId, term, "create", createOnly.token)).canCreate,
  ).toBe(true);
  expect(
    (await f.request(url(s.schoolId, term), "GET", undefined, createOnly.token))
      .status,
  ).toBe(403);
  expect(
    (await f.request(url(other.schoolId, term), "GET", undefined, actor.token))
      .status,
  ).toBe(404);
  const none = await f.actor(s.schoolId);
  expect(
    (await f.request(url(s.schoolId, term), "GET", undefined, none.token))
      .status,
  ).toBe(403);
});
it("教师任教只补查看年级，不能凭某个班级新增整个年级；撤权后候选及时清空", async () => {
  const s = await f.school(),
    term = await f.calendar(2022),
    actor = await f.actor(s.schoolId, "teacher");
  await f.role(actor.identityId, s.schoolId, "personal", "manage", "teacher");
  const ids = await f.classes(s, [2022, 2020]),
    teacher = v7();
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
    classId: ids[1] ?? v7(),
    academicYearId: term.academicYearId,
    subject: "pe",
  });
  expect(
    (await options(s.schoolId, term, "view", actor.token)).grades.map(
      (g) => g.code,
    ),
  ).toEqual([23]);
  expect(await options(s.schoolId, term, "create", actor.token)).toEqual({
    grades: [],
    canCreate: false,
  });
  await s.db.delete(s.t.teacherAssignments);
  expect((await options(s.schoolId, term, "view", actor.token)).grades).toEqual(
    [],
  );
});
it("宽限只读可查候选但不可新增，大学新增和独立数据源当前不开放", async () => {
  const s = await f.school({ "4": 4 }),
    term = await f.calendar(2021);
  expect((await options(s.schoolId, term)).grades.map((g) => g.code)).toEqual([
    41, 42, 43, 44,
  ]);
  expect(await options(s.schoolId, term, "create")).toEqual({
    grades: [],
    canCreate: false,
  });
  const unavailable = await f.school({ "1": 5 });
  const supports = vi
    .spyOn(f.app.get(ClassMutationsService), "supports")
    .mockReturnValue(false);
  expect((await options(unavailable.schoolId, term)).canCreate).toBe(false);
  expect(await options(unavailable.schoolId, term, "create")).toEqual({
    grades: [],
    canCreate: false,
  });
  supports.mockRestore();
  const primary = await f.school({ "1": 5 });
  await f.pool.query(
    "UPDATE public.school_subscriptions SET service_end=now()-interval '1 day',grace_days=30 WHERE school_id=$1",
    [primary.schoolId],
  );
  expect((await options(primary.schoolId, term)).canCreate).toBe(false);
  expect((await f.request(url(primary.schoolId, term, "create"))).status).toBe(
    403,
  );
});
it("候选查询期间撤权重算，不返回先前的任教年级；无效日历404", async () => {
  const s = await f.school(),
    term = await f.calendar(2020),
    actor = await f.actor(s.schoolId);
  await f.role(actor.identityId, s.schoolId, "personal", "view");
  await f.personal(actor.identityId, "grade", "23");
  const repo = f.app.get(ClassesRepository),
    original = repo.gradeCandidates.bind(repo);
  vi.spyOn(repo, "gradeCandidates").mockImplementationOnce(async (...args) => {
    await f.pool.query(
      "DELETE FROM public.identity_scopes WHERE identity_id=$1",
      [actor.identityId],
    );
    return original(...args);
  });
  expect((await options(s.schoolId, term, "view", actor.token)).grades).toEqual(
    [],
  );
  const invalid = { ...term, semesterId: v7() };
  expect((await f.request(url(s.schoolId, invalid))).status).toBe(404);
});
