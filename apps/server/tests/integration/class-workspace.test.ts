import {
  administrativeClassListSchema,
  classWorkspaceOptionsSchema,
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
type School = Awaited<ReturnType<typeof f.school>>;
async function structure(s: School) {
  const colleges = [
    { id: v7(), name: "体育学院" },
    { id: v7(), name: "文学院" },
  ] as const;
  const makeMajor = (c: (typeof colleges)[number]) => ({
    id: v7(),
    name: `${c.name}专业`,
    collegeId: c.id,
  });
  const majors = [makeMajor(colleges[0]), makeMajor(colleges[1])] as const;
  await s.db.insert(s.t.colleges).values([...colleges]);
  await s.db.insert(s.t.majors).values([...majors]);
  return { colleges, majors };
}
const url = (
  schoolId: string,
  term: { academicYearId: string; semesterId: string },
  action = "view",
) =>
  `/schools/${schoolId}/classes/workspace-options?${new URLSearchParams({ academicYearId: term.academicYearId, semesterId: term.semesterId, action })}`;
async function options(
  s: School,
  term: Parameters<typeof url>[1],
  action = "view",
  token = f.admin.token,
) {
  const r = await f.request(
    url(s.schoolId, term, action),
    "GET",
    undefined,
    token,
  );
  expect(r.status).toBe(200);
  return successResponseSchema(classWorkspaceOptionsSchema).parse(
    await r.json(),
  ).data;
}
it("大学新增年级使用真实五年制与日历，院系筛选有范围和归属校验，写入仍独立鉴权", async () => {
  const s = await f.school({ "4": 5 }),
    term = await f.calendar(2026);
  const { colleges, majors } = await structure(s);
  const actor = await f.actor(s.schoolId),
    dep = await f.department(s.schoolId);
  await f.assign(actor.identityId, dep.id);
  await f.responsibility(dep.id, "college", colleges[0].id);
  await f.role(actor.identityId, s.schoolId, "all", "view");
  await f.role(actor.identityId, s.schoolId, "dept", "manage");
  const candidates = await options(s, term, "create", actor.token);
  expect(candidates.grades.map((g) => g.code)).toEqual([41, 42, 43, 44, 45]);
  expect(candidates.grades[4]?.entryYear).toBe(2022);
  expect(candidates.colleges).toEqual([
    { ...colleges[0], gradeCodes: [41, 42, 43, 44, 45] },
  ]);
  expect(candidates.majors).toEqual([majors[0]]);
  const base = `/schools/${s.schoolId}/classes?${new URLSearchParams({ academicYearId: term.academicYearId, semesterId: term.semesterId })}`;
  const payload = (i: 0 | 1) => ({
    stage: 4,
    entryYear: 2026,
    classNo: 1,
    name: null,
    collegeId: colleges[i].id,
    majorId: majors[i].id,
    status: 1,
  });
  expect(
    (await f.request(base, "POST", payload(0), actor.token, v7())).status,
  ).toBe(201);
  expect(
    (await f.request(base, "POST", payload(1), actor.token, v7())).status,
  ).toBe(404);
  expect(
    (
      await f.request(
        `${base}&collegeId=${colleges[0].id}&majorId=${majors[0].id}`,
        "GET",
        undefined,
        actor.token,
      )
    ).status,
  ).toBe(200);
  const empty = await f.request(
    `${base}&majorId=${majors[1].id}`,
    "GET",
    undefined,
    actor.token,
  );
  expect(
    successResponseSchema(administrativeClassListSchema).parse(
      await empty.json(),
    ).data.total,
  ).toBe(0);
  expect(
    (
      await f.request(
        `${base}&collegeId=${colleges[0].id}&majorId=${majors[1].id}`,
        "GET",
        undefined,
        actor.token,
      )
    ).status,
  ).toBe(404);
  expect(
    (
      await f.request(
        `${base}&collegeId=${v7()}`,
        "GET",
        undefined,
        actor.token,
      )
    ).status,
  ).toBe(404);
  const limited = await f.actor(s.schoolId);
  await f.role(limited.identityId, s.schoolId, "personal", "view");
  await f.personal(limited.identityId, "college", colleges[0].id);
  expect(
    (
      await f.request(
        `${base}&collegeId=${colleges[1].id}`,
        "GET",
        undefined,
        limited.token,
      )
    ).status,
  ).toBe(404);
});
it("年级与学院的并集只能组合合法新增，空学院专业不伪造新增能力", async () => {
  const s = await f.school({ "4": 4 }),
    term = await f.calendar(2025);
  expect((await options(s, term, "create")).canCreate).toBe(false);
  const { colleges, majors } = await structure(s);
  const actor = await f.actor(s.schoolId);
  await f.role(actor.identityId, s.schoolId, "personal", "manage");
  await f.personal(actor.identityId, "college", colleges[0].id);
  await f.personal(actor.identityId, "grade", "42");
  const result = await options(s, term, "create", actor.token);
  expect(
    result.colleges.find((c) => c.id === colleges[0].id)?.gradeCodes,
  ).toEqual([41, 42, 43, 44]);
  expect(
    result.colleges.find((c) => c.id === colleges[1].id)?.gradeCodes,
  ).toEqual([42]);
  expect(result.canCreate).toBe(true);
  const base = `/schools/${s.schoolId}/classes?${new URLSearchParams({
    academicYearId: term.academicYearId,
    semesterId: term.semesterId,
  })}`;
  const fields = {
    stage: 4,
    entryYear: 2025,
    classNo: 1,
    collegeId: colleges[1].id,
    majorId: majors[1].id,
  };
  expect((await f.request(base, "POST", fields, actor.token)).status).toBe(404);
  expect(
    (await f.request(base, "POST", { ...fields, entryYear: 2024 }, actor.token))
      .status,
  ).toBe(201);
});
it("直接任教只返回可见班级关联，不扩为学院维护或新增整个学院", async () => {
  const s = await f.school({ "4": 4 }),
    term = await f.calendar(2024);
  const { colleges, majors } = await structure(s);
  const extraMajor = {
    id: v7(),
    name: "未任教专业",
    collegeId: colleges[0].id,
  };
  await s.db.insert(s.t.majors).values(extraMajor);
  const row = {
    id: v7(),
    stage: 4,
    entryYear: 2023,
    classNo: 1,
    collegeId: colleges[0].id,
    majorId: majors[0].id,
  };
  await s.db.insert(s.t.classes).values(row);
  const actor = await f.actor(s.schoolId, "teacher"),
    teacherId = v7();
  await f.role(actor.identityId, s.schoolId, "personal", "manage", "teacher");
  await s.db.insert(s.t.teacherProfiles).values({
    id: teacherId,
    identityId: actor.identityId,
    userId: actor.userId,
    name: "任课教师",
    gender: 1,
  });
  await s.db.insert(s.t.teacherAssignments).values({
    id: v7(),
    teacherProfileId: teacherId,
    classKind: "admin",
    classId: row.id,
    academicYearId: term.academicYearId,
    subject: "pe",
  });
  const view = await options(s, term, "view", actor.token);
  expect(view.grades.map((g) => g.code)).toEqual([42]);
  expect(view.colleges.map((c) => c.id)).toEqual([colleges[0].id]);
  expect(view.majors.map((m) => m.id)).toEqual([majors[0].id]);
  const create = await options(s, term, "create", actor.token);
  expect(create.canCreate).toBe(false);
  expect(create.colleges).toEqual([]);
});
it("班级候选不要求院系查看权限，按具体动作鉴权；跨校与无效日历404，无功能403", async () => {
  const s = await f.school({ "4": 4 }),
    other = await f.school(),
    term = await f.calendar(2022);
  await structure(s);
  const actor = await f.actor(s.schoolId);
  const roleId = await f.role(actor.identityId, s.schoolId, "all", "none");
  await f.pool.query(
    "UPDATE public.role_grants SET level='custom',actions=ARRAY['create'] WHERE role_id=$1 AND app_code='school' AND feature_code='class'",
    [roleId],
  );
  expect((await options(s, term, "create", actor.token)).canCreate).toBe(true);
  expect(
    (await f.request(url(s.schoolId, term), "GET", undefined, actor.token))
      .status,
  ).toBe(403);
  expect(
    (
      await f.request(
        url(other.schoolId, term, "create"),
        "GET",
        undefined,
        actor.token,
      )
    ).status,
  ).toBe(404);
  expect(
    (
      await f.request(
        url(s.schoolId, { ...term, semesterId: v7() }, "create"),
        "GET",
        undefined,
        actor.token,
      )
    ).status,
  ).toBe(404);
});
it("宽限、独立数据源不可写不提供新增；候选查询期间撤权重新计算", async () => {
  const s = await f.school({ "4": 4 }),
    term = await f.calendar(2021);
  const { colleges } = await structure(s);
  const actor = await f.actor(s.schoolId);
  await f.role(actor.identityId, s.schoolId, "personal", "manage");
  await f.personal(actor.identityId, "college", colleges[0].id);
  const repo = f.app.get(ClassesRepository),
    original = repo.structure.bind(repo);
  vi.spyOn(repo, "structure").mockImplementationOnce(async (...args) => {
    await f.pool.query(
      "DELETE FROM public.identity_scopes WHERE identity_id=$1",
      [actor.identityId],
    );
    return original(...args);
  });
  expect((await options(s, term, "create", actor.token)).canCreate).toBe(false);
  vi.restoreAllMocks();
  const unavailable = vi
    .spyOn(f.app.get(ClassMutationsService), "supports")
    .mockReturnValue(false);
  expect((await options(s, term)).canCreate).toBe(false);
  expect((await options(s, term, "create")).grades).toEqual([]);
  unavailable.mockRestore();
  await f.pool.query(
    "UPDATE public.school_subscriptions SET service_end=now()-interval '1 day',grace_days=30 WHERE school_id=$1",
    [s.schoolId],
  );
  expect((await options(s, term)).canCreate).toBe(false);
  expect((await f.request(url(s.schoolId, term, "create"))).status).toBe(403);
});
