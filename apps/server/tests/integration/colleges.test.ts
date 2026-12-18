import {
  collegeListSchema,
  collegeMutationResultSchema,
  majorListSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import {
  calendarDays,
  shanghaiDate,
  shanghaiInstant,
} from "@smart-sport/domain";
import { eq } from "drizzle-orm";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import {
  CollegeMutationsService,
  CollegesRepository,
} from "../../src/modules/school/colleges/index.js";
import { schoolDataScopeFixture } from "../helpers/school-data-scope.js";

let f: Awaited<ReturnType<typeof schoolDataScopeFixture>>;
beforeAll(async () => {
  f = await schoolDataScopeFixture();
}, 120000);
afterAll(async () => {
  vi.restoreAllMocks();
  await f?.stop();
}, 30000);
const url = (school: string, kind = "colleges", id?: string) =>
  `/schools/${school}/${kind}${id ? `/${id}` : ""}`;
async function result(r: Response, status = 201) {
  expect(r.status).toBe(status);
  return successResponseSchema(collegeMutationResultSchema).parse(
    await r.json(),
  ).data;
}
async function rejected(r: Response, status: number, code: number) {
  expect(r.status).toBe(status);
  expect(await r.json()).toMatchObject({ code });
}
async function create(schoolId: string, name = "体育学院", token?: string) {
  return result(
    await f.request(url(schoolId), "POST", { name, sort: 0 }, token),
  );
}
async function major(
  schoolId: string,
  collegeId: string,
  name = "体育教育",
  token?: string,
) {
  return result(
    await f.request(
      url(schoolId, "majors"),
      "POST",
      { name, collegeId },
      token,
    ),
  );
}
async function list(
  schoolId: string,
  kind = "colleges",
  token?: string,
  query = "",
) {
  const r = await f.request(
    url(schoolId, kind) + query,
    "GET",
    undefined,
    token,
  );
  expect(r.status).toBe(200);
  return successResponseSchema(
    kind === "colleges" ? collegeListSchema : majorListSchema,
  ).parse(await r.json()).data;
}
async function role(
  identityId: string,
  schoolId: string,
  scope: string,
  level = "manage",
) {
  const id = await f.role(identityId, schoolId, scope, "none");
  await f.pool.query(
    "UPDATE public.role_grants SET level=$2 WHERE role_id=$1 AND app_code='school' AND feature_code='college'",
    [id, level],
  );
  return id;
}
it("学院专业真实增改查删、排序分页字面搜索、重复名称校验及幂等不重复写", async () => {
  const s = await f.school({ "4": 4 }),
    key = v7();
  const a = await result(
    await f.request(
      url(s.schoolId),
      "POST",
      { name: "体育%学院", sort: 2 },
      undefined,
      key,
    ),
  );
  await rejected(
    await f.request(
      url(s.schoolId),
      "POST",
      { name: "体育%学院", sort: 2 },
      undefined,
      key,
    ),
    409,
    90003,
  );
  await rejected(
    await f.request(url(s.schoolId), "POST", { name: "体育%学院" }),
    400,
    90001,
  );
  const b = await create(s.schoolId, "文学院");
  expect((await list(s.schoolId)).items.map((r) => r.id)).toEqual([b.id, a.id]);
  expect(
    (await list(s.schoolId, "colleges", undefined, "?keyword=%25")).items.map(
      (r) => r.id,
    ),
  ).toEqual([a.id]);
  expect(
    await list(s.schoolId, "colleges", undefined, "?pageSize=1&page=2"),
  ).toMatchObject({ total: 2, page: 2, items: [{ id: a.id }] });
  const m = await major(s.schoolId, a.id);
  await rejected(
    await f.request(url(s.schoolId, "majors"), "POST", {
      name: "体育教育",
      collegeId: a.id,
    }),
    400,
    90001,
  );
  await major(s.schoolId, b.id);
  const rows = await list(
    s.schoolId,
    "majors",
    undefined,
    `?collegeId=${a.id}`,
  );
  expect(rows.items).toMatchObject([
    {
      id: m.id,
      collegeName: "体育%学院",
      allowedActions: ["update", "delete"],
    },
  ]);
  await result(
    await f.request(url(s.schoolId, "majors", m.id), "PATCH", {
      name: "运动训练",
      collegeId: a.id,
      version: 0,
    }),
    200,
  );
  expect((await f.request(url(s.schoolId, "majors", m.id))).status).toBe(200);
  await result(
    await f.request(url(s.schoolId, "majors", m.id), "PATCH", {
      name: "运动训练",
      collegeId: b.id,
      version: 1,
    }),
    200,
  );
  expect(
    (
      await list(s.schoolId, "majors", undefined, `?collegeId=${b.id}`)
    ).items.some((row) => row.id === m.id),
  ).toBe(true);
  await result(
    await f.request(url(s.schoolId, "majors", m.id), "PATCH", {
      name: "运动训练",
      collegeId: a.id,
      version: 2,
    }),
    200,
  );
  await result(
    await f.request(url(s.schoolId, "majors", m.id), "DELETE", { version: 3 }),
    200,
  );
  await result(
    await f.request(url(s.schoolId, "colleges", a.id), "PATCH", {
      name: "体育学院",
      sort: -1,
      version: 0,
    }),
    200,
  );
  await result(
    await f.request(url(s.schoolId, "colleges", a.id), "DELETE", {
      version: 1,
    }),
    200,
  );
  expect((await f.request(url(s.schoolId, "colleges", a.id))).status).toBe(404);
  expect(
    (
      await s.db.select().from(s.t.colleges).where(eq(s.t.colleges.id, a.id))
    )[0],
  ).toMatchObject({
    version: 2,
    updatedBy: f.admin.identityId,
    deletedAt: expect.any(Date),
  });
  expect(
    (
      await f.pool.query(
        "SELECT action FROM public.audit_logs WHERE target_id=$1 ORDER BY created_at",
        [a.id],
      )
    ).rows.map((r) => r.action),
  ).toEqual([
    "school.college.create",
    "school.college.update",
    "school.college.delete",
  ]);
  await create(s.schoolId, "体育学院");
}, 60000);
it("非大学所有院系接口404，无功能403、跨校和外校父学院404", async () => {
  const s = await f.school(),
    u = await f.school({ "4": 4 }),
    other = await f.school({ "4": 4 });
  const c = await create(u.schoolId),
    foreign = await create(other.schoolId);
  for (const [path, method, body] of [
    [url(s.schoolId), "GET", undefined],
    [url(s.schoolId), "POST", { name: "学院" }],
    [url(s.schoolId, "majors"), "POST", { name: "专业", collegeId: c.id }],
    [
      url(s.schoolId, "colleges", c.id),
      "PATCH",
      { name: "学院", sort: 0, version: 0 },
    ],
    [url(s.schoolId, "colleges", c.id), "DELETE", { version: 0 }],
  ] as const)
    await rejected(await f.request(path, method, body), 404, 90004);
  const actor = await f.actor(u.schoolId);
  await role(actor.identityId, u.schoolId, "all", "view");
  await rejected(
    await f.request(url(u.schoolId), "POST", { name: "无权新增" }, actor.token),
    403,
    11101,
  );
  await rejected(
    await f.request(url(other.schoolId), "GET", undefined, actor.token),
    404,
    90004,
  );
  await rejected(
    await f.request(url(u.schoolId, "majors"), "POST", {
      name: "非法归属",
      collegeId: foreign.id,
    }),
    404,
    90004,
  );
  await rejected(
    await f.request(`${url(u.schoolId, "majors")}?collegeId=${foreign.id}`),
    404,
    90004,
  );
  const none = await f.actor(u.schoolId);
  await rejected(
    await f.request(url(u.schoolId), "GET", undefined, none.token),
    403,
    11101,
  );
  const m = await major(u.schoolId, c.id);
  await rejected(
    await f.request(url(u.schoolId, "majors", m.id), "PATCH", {
      name: "外校",
      collegeId: foreign.id,
      version: 0,
    }),
    404,
    90004,
  );
});
it("全校查看不放大学院增改删，专业迁移验证前后学院，撤销范围不能重放旧成功键", async () => {
  const s = await f.school({ "4": 4 }),
    a = await create(s.schoolId),
    b = await create(s.schoolId, "文学院");
  const actor = await f.actor(s.schoolId);
  await role(actor.identityId, s.schoolId, "all", "view");
  await role(actor.identityId, s.schoolId, "personal");
  await f.personal(actor.identityId, "college", a.id);
  const rows = await list(s.schoolId, "colleges", actor.token);
  expect(rows.items.find((r) => r.id === a.id)?.allowedActions).toEqual([
    "update",
    "delete",
  ]);
  expect(rows.items.find((r) => r.id === b.id)?.allowedActions).toEqual([]);
  await rejected(
    await f.request(url(s.schoolId), "POST", { name: "越权学院" }, actor.token),
    404,
    90004,
  );
  await rejected(
    await f.request(
      url(s.schoolId, "colleges", b.id),
      "DELETE",
      { version: 0 },
      actor.token,
    ),
    404,
    90004,
  );
  await rejected(
    await f.request(
      url(s.schoolId, "colleges", b.id),
      "PATCH",
      { name: "改名", sort: 0, version: 0 },
      actor.token,
    ),
    404,
    90004,
  );
  await rejected(
    await f.request(
      url(s.schoolId, "majors"),
      "POST",
      { name: "越权专业", collegeId: b.id },
      actor.token,
    ),
    404,
    90004,
  );
  const key = v7(),
    data = { name: "授权专业", collegeId: a.id };
  const m = await result(
    await f.request(url(s.schoolId, "majors"), "POST", data, actor.token, key),
  );
  await rejected(
    await f.request(
      url(s.schoolId, "majors", m.id),
      "PATCH",
      { ...data, collegeId: b.id, version: 0 },
      actor.token,
    ),
    404,
    90004,
  );
  await f.pool.query(
    "DELETE FROM public.identity_scopes WHERE identity_id=$1",
    [actor.identityId],
  );
  await rejected(
    await f.request(url(s.schoolId, "majors"), "POST", data, actor.token, key),
    404,
    90004,
  );
  expect(
    (await s.db.select().from(s.t.majors).where(eq(s.t.majors.id, m.id)))[0]
      ?.collegeId,
  ).toBe(a.id);
  const limited = await f.actor(s.schoolId);
  await role(limited.identityId, s.schoolId, "personal", "view");
  await f.personal(limited.identityId, "college", a.id);
  expect(
    (await list(s.schoolId, "colleges", limited.token)).items.map((r) => r.id),
  ).toEqual([a.id]);
  await rejected(
    await f.request(
      url(s.schoolId, "colleges", b.id),
      "GET",
      undefined,
      limited.token,
    ),
    404,
    90004,
  );
  await f.pool.query(
    "DELETE FROM public.identity_scopes WHERE identity_id=$1",
    [limited.identityId],
  );
  expect((await list(s.schoolId, "colleges", limited.token)).items).toEqual([]);
});
it("有专业的学院、有行政班的专业不能删除；版本冲突、缺版本均拒绝", async () => {
  const s = await f.school({ "4": 4 }),
    c = await create(s.schoolId),
    m = await major(s.schoolId, c.id);
  await rejected(
    await f.request(url(s.schoolId, "colleges", c.id), "DELETE", {
      version: 0,
    }),
    409,
    20106,
  );
  const cls = v7();
  await s.db.insert(s.t.classes).values({
    id: cls,
    stage: 4,
    entryYear: 2026,
    classNo: 1,
    collegeId: c.id,
    majorId: m.id,
  });
  await rejected(
    await f.request(url(s.schoolId, "majors", m.id), "DELETE", { version: 0 }),
    409,
    20106,
  );
  const dest = await create(s.schoolId, "其他学院");
  await rejected(
    await f.request(url(s.schoolId, "majors", m.id), "PATCH", {
      name: "专业",
      collegeId: dest.id,
      version: 0,
    }),
    409,
    20106,
  );
  await rejected(
    await f.request(url(s.schoolId, "majors", m.id), "DELETE", {}),
    400,
    90001,
  );
  await rejected(
    await f.request(url(s.schoolId, "majors", m.id), "DELETE", { version: 1 }),
    409,
    90002,
  );
  await s.db
    .update(s.t.classes)
    .set({ deletedAt: new Date() })
    .where(eq(s.t.classes.id, cls));
  // 回收站仍保留复合外键，不能挪动其专业造成恢复后归属损坏。
  await rejected(
    await f.request(url(s.schoolId, "majors", m.id), "PATCH", {
      name: "专业",
      collegeId: dest.id,
      version: 0,
    }),
    409,
    20106,
  );
  await result(
    await f.request(url(s.schoolId, "majors", m.id), "DELETE", { version: 0 }),
    200,
  );
  await result(
    await f.request(url(s.schoolId, "colleges", c.id), "DELETE", {
      version: 0,
    }),
    200,
  );
});
it("审计故障完整回滚学院专业增改删，并发相同版本只成功一次", async () => {
  const s = await f.school({ "4": 4 }),
    repo = f.app.get(CollegesRepository);
  const failure = vi
    .spyOn(repo, "audit")
    .mockRejectedValueOnce(new Error("测试审计故障"));
  try {
    expect(
      (await f.request(url(s.schoolId), "POST", { name: "不应保留" })).status,
    ).toBe(500);
  } finally {
    failure.mockRestore();
  }
  expect((await list(s.schoolId)).items).toEqual([]);
  const c = await create(s.schoolId),
    m = await major(s.schoolId, c.id);
  for (const [path, method, body] of [
    [
      url(s.schoolId, "majors"),
      "POST",
      { name: "回滚新增专业", collegeId: c.id },
    ],
    [
      url(
        s.schoolId,
        "colleges",
        (await create(s.schoolId, "回滚删除学院")).id,
      ),
      "DELETE",
      { version: 0 },
    ],
  ] as const) {
    const fail = vi
      .spyOn(repo, "audit")
      .mockRejectedValueOnce(new Error("测试审计故障"));
    try {
      expect((await f.request(path, method, body)).status).toBe(500);
    } finally {
      fail.mockRestore();
    }
  }
  expect(
    (await list(s.schoolId, "colleges")).items.some(
      (r) => r.name === "回滚删除学院",
    ),
  ).toBe(true);
  expect((await list(s.schoolId, "majors")).items.map((r) => r.name)).toEqual([
    "体育教育",
  ]);
  for (const kind of ["colleges", "majors"])
    for (const method of ["PATCH", "DELETE"]) {
      const id = kind === "colleges" ? c.id : m.id;
      // 学院含专业时正常应阻止删除，故只验证专业删除及两类修改的审计回滚。
      if (kind === "colleges" && method === "DELETE") continue;
      const spy = vi
        .spyOn(repo, "audit")
        .mockRejectedValueOnce(new Error("测试审计故障"));
      try {
        expect(
          (
            await f.request(
              url(s.schoolId, kind, id),
              method,
              method === "DELETE"
                ? { version: 0 }
                : kind === "colleges"
                  ? { name: "改名", sort: 2, version: 0 }
                  : { name: "改名", collegeId: c.id, version: 0 },
            )
          ).status,
        ).toBe(500);
      } finally {
        spy.mockRestore();
      }
      const row = await f.request(url(s.schoolId, kind, id));
      expect(await row.json()).toMatchObject({ data: { version: 0 } });
    }
  const responses = await Promise.all(
    ["甲院", "乙院"].map((name) =>
      f.request(url(s.schoolId, "colleges", c.id), "PATCH", {
        name,
        sort: 0,
        version: 0,
      }),
    ),
  );
  expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
});
it("查询和写事务均重验撤权，仅新增动作无需查看权限", async () => {
  const s = await f.school({ "4": 4 }),
    c = await create(s.schoolId);
  const actor = await f.actor(s.schoolId),
    r = await role(actor.identityId, s.schoolId, "personal");
  await f.personal(actor.identityId, "college", c.id);
  const mutations = f.app.get(CollegeMutationsService),
    original = mutations.write.bind(mutations);
  const revoke = vi
    .spyOn(mutations, "write")
    .mockImplementationOnce(async (...args) => {
      await f.pool.query(
        "DELETE FROM public.identity_scopes WHERE identity_id=$1",
        [actor.identityId],
      );
      return original(...args);
    });
  try {
    await rejected(
      await f.request(
        url(s.schoolId, "majors"),
        "POST",
        { name: "守卫后撤权", collegeId: c.id },
        actor.token,
      ),
      404,
      90004,
    );
  } finally {
    revoke.mockRestore();
  }
  expect(await s.db.select().from(s.t.majors)).toEqual([]);
  await f.personal(actor.identityId, "college", c.id);
  const repo = f.app.get(CollegesRepository),
    originalList = repo.list.bind(repo);
  const readRevoke = vi
    .spyOn(repo, "list")
    .mockImplementationOnce(async (...args) => {
      const result = await originalList(...args);
      await f.pool.query(
        "DELETE FROM public.identity_scopes WHERE identity_id=$1",
        [actor.identityId],
      );
      return result;
    });
  try {
    expect((await list(s.schoolId, "colleges", actor.token)).items).toEqual([]);
  } finally {
    readRevoke.mockRestore();
  }
  await f.pool.query("UPDATE public.roles SET data_scope='all' WHERE id=$1", [
    r,
  ]);
  await f.pool.query(
    "UPDATE public.role_grants SET level='custom',actions=ARRAY['create']::text[] WHERE role_id=$1 AND app_code='school' AND feature_code='college'",
    [r],
  );
  await create(s.schoolId, "仅新增", actor.token);
  await rejected(
    await f.request(url(s.schoolId), "GET", undefined, actor.token),
    403,
    11101,
  );
});
it("宽限只读、应用未开与未配置数据源写入不放行，后台不返回不可用写动作", async () => {
  const s = await f.school({ "4": 4 });
  await create(s.schoolId);
  const today = shanghaiDate(new Date());
  await f.pool.query(
    "UPDATE public.school_subscriptions SET service_start=$2,service_end=$3,grace_days=2 WHERE school_id=$1",
    [
      s.schoolId,
      shanghaiInstant(calendarDays(today, -30)),
      shanghaiInstant(calendarDays(today, -1)),
    ],
  );
  expect((await list(s.schoolId)).items[0]?.allowedActions).toEqual([]);
  await rejected(
    await f.request(url(s.schoolId), "POST", { name: "宽限禁止" }),
    403,
    13002,
  );
  await f.pool.query(
    "UPDATE public.school_apps SET deleted_at=now() WHERE school_id=$1 AND app_code='school'",
    [s.schoolId],
  );
  await rejected(await f.request(url(s.schoolId)), 403, 13001);
  const separate = await f.school({ "4": 4 });
  await f.pool.query(
    "UPDATE public.school_tenants SET datasource='separate' WHERE school_id=$1",
    [separate.schoolId],
  );
  // 未在本注册表配置的数据源必须安全失败（500），不得静默成功或半写。
  expect(
    (await f.request(url(separate.schoolId), "POST", { name: "不可写" }))
      .status,
  ).toBe(500);
});
it("并发新增专业与删除学院、新增行政班与删除专业不留下失效归属", async () => {
  const s = await f.school({ "4": 4 }),
    term = await f.calendar(2031);
  const calendar = new URLSearchParams({
    academicYearId: term.academicYearId,
    semesterId: term.semesterId,
  });
  for (let i = 0; i < 3; i++) {
    const c = await create(s.schoolId, `并发学院${i}`);
    const [added, removed] = await Promise.all([
      f.request(url(s.schoolId, "majors"), "POST", {
        name: "并发专业",
        collegeId: c.id,
      }),
      f.request(url(s.schoolId, "colleges", c.id), "DELETE", { version: 0 }),
    ]);
    expect([
      [201, 409],
      [404, 200],
    ]).toContainEqual([added.status, removed.status]);
    const college = await f.request(url(s.schoolId, "colleges", c.id));
    expect(college.status).toBe(added.status === 201 ? 200 : 404);
    const classParent = await create(s.schoolId, `行政班并发学院${i}`);
    const data = await major(s.schoolId, classParent.id, "行政班并发专业");
    const [cls, deletion] = await Promise.all([
      f.request(`${url(s.schoolId, "classes")}?${calendar}`, "POST", {
        stage: 4,
        entryYear: 2031,
        classNo: i + 1,
        name: null,
        collegeId: classParent.id,
        majorId: data.id,
        status: 1,
      }),
      f.request(url(s.schoolId, "majors", data.id), "DELETE", { version: 0 }),
    ]);
    expect([
      [201, 409],
      [404, 200],
    ]).toContainEqual([cls.status, deletion.status]);
    expect((await f.request(url(s.schoolId, "majors", data.id))).status).toBe(
      cls.status === 201 ? 200 : 404,
    );
  }
});
it("学院部门范围即时生效，任教大学班级不扩大为整个学院管理", async () => {
  const s = await f.school({ "4": 4 }),
    c = await create(s.schoolId),
    b = await create(s.schoolId, "第二学院");
  const m = await major(s.schoolId, c.id);
  const actor = await f.actor(s.schoolId),
    dept = await f.department(s.schoolId);
  await f.assign(actor.identityId, dept.id);
  await role(actor.identityId, s.schoolId, "dept", "view");
  await f.responsibility(dept.id, "college", c.id);
  expect(
    (await list(s.schoolId, "colleges", actor.token)).items.map((r) => r.id),
  ).toEqual([c.id]);
  await f.pool.query(
    "DELETE FROM public.department_scopes WHERE department_id=$1",
    [dept.id],
  );
  await f.responsibility(dept.id, "college", b.id);
  expect(
    (await list(s.schoolId, "colleges", actor.token)).items.map((r) => r.id),
  ).toEqual([b.id]);
  await rejected(
    await f.request(
      url(s.schoolId, "majors", m.id),
      "GET",
      undefined,
      actor.token,
    ),
    404,
    90004,
  );
  const teacher = await f.actor(s.schoolId, "teacher");
  const teacherRole = await f.role(
    teacher.identityId,
    s.schoolId,
    "personal",
    "none",
    "teacher",
  );
  await f.pool.query(
    "UPDATE public.role_grants SET level='view' WHERE role_id=$1 AND app_code='school' AND feature_code='college'",
    [teacherRole],
  );
  const cls = v7(),
    profile = v7(),
    term = await f.calendar(2032);
  await s.db.insert(s.t.classes).values({
    id: cls,
    stage: 4,
    entryYear: 2032,
    classNo: 1,
    collegeId: c.id,
    majorId: m.id,
  });
  await s.db.insert(s.t.teacherProfiles).values({
    id: profile,
    identityId: teacher.identityId,
    userId: teacher.userId,
    name: "任课教师",
    gender: 1,
  });
  await s.db.insert(s.t.teacherAssignments).values({
    teacherProfileId: profile,
    classKind: "admin",
    classId: cls,
    academicYearId: term.academicYearId,
  });
  expect((await list(s.schoolId, "colleges", teacher.token)).items).toEqual([]);
});
it("页面新增能力区分全校查看和负责学院新增，撤权与跨校不放行", async () => {
  const s = await f.school({ "4": 4 }),
    a = await create(s.schoolId),
    b = await create(s.schoolId, "无新增范围的学院");
  const actor = await f.actor(s.schoolId);
  await role(actor.identityId, s.schoolId, "all", "view");
  await role(actor.identityId, s.schoolId, "personal");
  await f.personal(actor.identityId, "college", a.id);
  async function capabilities(id?: string, token = actor.token) {
    const response = await f.request(
      `${url(s.schoolId)}/options${id ? `?collegeId=${id}` : ""}`,
      "GET",
      undefined,
      token,
    );
    expect(response.status).toBe(200);
    return (await response.json()) as {
      data: { canCreateCollege: boolean; canCreateMajor: boolean };
    };
  }
  expect(await capabilities()).toMatchObject({
    data: { canCreateCollege: false, canCreateMajor: false },
  });
  expect(await capabilities(a.id)).toMatchObject({
    data: { canCreateCollege: false, canCreateMajor: true },
  });
  expect(await capabilities(b.id)).toMatchObject({
    data: { canCreateCollege: false, canCreateMajor: false },
  });
  expect(await capabilities(a.id, f.admin.token)).toMatchObject({
    data: { canCreateCollege: true, canCreateMajor: true },
  });
  const foreign = await f.school({ "4": 4 }),
    foreignCollege = await create(foreign.schoolId);
  await rejected(
    await f.request(
      `${url(s.schoolId)}/options?collegeId=${foreignCollege.id}`,
      "GET",
      undefined,
      actor.token,
    ),
    404,
    90004,
  );
  const repo = f.app.get(CollegesRepository),
    original = repo.visible.bind(repo);
  const revoke = vi
    .spyOn(repo, "visible")
    .mockImplementationOnce(async (...args) => {
      const result = await original(...args);
      await f.pool.query(
        "DELETE FROM public.identity_scopes WHERE identity_id=$1",
        [actor.identityId],
      );
      return result;
    });
  try {
    expect(await capabilities(a.id)).toMatchObject({
      data: { canCreateCollege: false, canCreateMajor: false },
    });
  } finally {
    revoke.mockRestore();
  }
});
it("院系页面在宽限只读状态不提供新增能力，中小学不显示菜单", async () => {
  const university = await f.school({ "4": 4 }),
    basic = await f.school({ "1": 6 });
  const a = await create(university.schoolId);
  for (const [school, visible] of [
    [university, true],
    [basic, false],
  ] as const) {
    const actor = await f.actor(school.schoolId);
    await role(actor.identityId, school.schoolId, "all", "view");
    const response = await f.request(
      "/menus/current?module=base",
      "GET",
      undefined,
      actor.token,
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      data: { children: { key: string }[] }[];
    };
    expect(
      body.data.some((group) =>
        group.children.some((menu) => menu.key === "colleges"),
      ),
    ).toBe(visible);
  }
  await rejected(await f.request(`${url(basic.schoolId)}/options`), 404, 90004);
  const today = shanghaiDate(new Date());
  await f.pool.query(
    "UPDATE public.school_subscriptions SET service_start=$2,service_end=$3,grace_days=2 WHERE school_id=$1",
    [
      university.schoolId,
      shanghaiInstant(calendarDays(today, -30)),
      shanghaiInstant(calendarDays(today, -1)),
    ],
  );
  const response = await f.request(
    `${url(university.schoolId)}/options?collegeId=${a.id}`,
  );
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    data: { canCreateCollege: false, canCreateMajor: false },
  });
});
it("回收站按删除范围列出已删学院与专业，恢复成功、撞名冲突与重复恢复被拒", async () => {
  const s = await f.school({ "4": 4 });
  const collegeName = `回收学院-${v7()}`;
  const college = await create(s.schoolId, collegeName);
  const majorName = `回收专业-${v7()}`;
  const majorRow = await major(s.schoolId, college.id, majorName);
  await result(
    await f.request(url(s.schoolId, "majors", majorRow.id), "DELETE", {
      version: majorRow.version,
    }),
    200,
  );
  const deletedMajor = (
    await s.db.select().from(s.t.majors).where(eq(s.t.majors.id, majorRow.id))
  )[0];
  expect(deletedMajor?.deletedAt).toBeInstanceOf(Date);
  const majorBin = await list(
    s.schoolId,
    "majors",
    undefined,
    `?collegeId=${college.id}&deleted=true`,
  );
  expect(majorBin.items[0]).toMatchObject({
    id: majorRow.id,
    allowedActions: ["restore"],
    deletedAt: expect.any(String),
    version: deletedMajor?.version,
  });
  expect(
    (await list(s.schoolId, "majors", undefined, `?collegeId=${college.id}`))
      .total,
  ).toBe(0);
  await rejected(
    await f.request(
      `${url(s.schoolId, "majors", majorRow.id)}/restore`,
      "POST",
      {
        version: (deletedMajor?.version ?? 0) + 99,
      },
    ),
    409,
    90002,
  );
  const restoredMajor = await result(
    await f.request(
      `${url(s.schoolId, "majors", majorRow.id)}/restore`,
      "POST",
      {
        version: deletedMajor?.version,
      },
    ),
    200,
  );
  expect(restoredMajor.version).toBe((deletedMajor?.version ?? 0) + 1);
  expect(
    (
      await list(
        s.schoolId,
        "majors",
        undefined,
        `?collegeId=${college.id}&deleted=true`,
      )
    ).total,
  ).toBe(0);
  await rejected(
    await f.request(
      `${url(s.schoolId, "majors", majorRow.id)}/restore`,
      "POST",
      {
        version: restoredMajor.version,
      },
    ),
    404,
    90004,
  );
  await result(
    await f.request(url(s.schoolId, "majors", majorRow.id), "DELETE", {
      version: restoredMajor.version,
    }),
    200,
  );
  const deletedAgain = (
    await s.db.select().from(s.t.majors).where(eq(s.t.majors.id, majorRow.id))
  )[0];
  const replacement = await major(s.schoolId, college.id, majorName);
  await rejected(
    await f.request(
      `${url(s.schoolId, "majors", majorRow.id)}/restore`,
      "POST",
      {
        version: deletedAgain?.version,
      },
    ),
    400,
    90001,
  );
  expect(replacement.id).not.toBe(majorRow.id);
  // 学院下仍有存活专业时按既有规则不可删，先删存活专业再走学院恢复路径。
  const liveMajor = (
    await s.db
      .select()
      .from(s.t.majors)
      .where(eq(s.t.majors.id, replacement.id))
  )[0];
  await result(
    await f.request(url(s.schoolId, "majors", replacement.id), "DELETE", {
      version: liveMajor?.version,
    }),
    200,
  );
  await result(
    await f.request(url(s.schoolId, "colleges", college.id), "DELETE", {
      version: college.version,
    }),
    200,
  );
  const deletedCollege = (
    await s.db
      .select()
      .from(s.t.colleges)
      .where(eq(s.t.colleges.id, college.id))
  )[0];
  const collegeBin = await list(
    s.schoolId,
    "colleges",
    undefined,
    `?keyword=${encodeURIComponent(collegeName)}&deleted=true`,
  );
  expect(collegeBin.items[0]).toMatchObject({
    id: college.id,
    allowedActions: ["restore"],
    version: deletedCollege?.version,
  });
  const restoredCollege = await result(
    await f.request(
      `${url(s.schoolId, "colleges", college.id)}/restore`,
      "POST",
      {
        version: deletedCollege?.version,
      },
    ),
    200,
  );
  expect(restoredCollege.version).toBe((deletedCollege?.version ?? 0) + 1);
  expect(
    (
      await f.pool.query(
        "SELECT action FROM public.audit_logs WHERE target_id=$1 ORDER BY created_at",
        [majorRow.id],
      )
    ).rows.map((r) => r.action),
  ).toContain("school.major.restore");
  expect(
    (
      await f.pool.query(
        "SELECT action FROM public.audit_logs WHERE target_id=$1 ORDER BY created_at",
        [college.id],
      )
    ).rows.map((r) => r.action),
  ).toContain("school.college.restore");
});

it("有限学院范围账号在回收站看不到范围外专业，过期行不列出且不可恢复", async () => {
  const s = await f.school({ "4": 4 });
  const ownCollege = await create(s.schoolId, `本院学院-${v7()}`);
  const otherCollege = await create(s.schoolId, `外院学院-${v7()}`);
  const ownMajor = await major(s.schoolId, ownCollege.id, `本院专业-${v7()}`);
  const otherMajor = await major(
    s.schoolId,
    otherCollege.id,
    `外院专业-${v7()}`,
  );
  const expireAt = async (kind: "colleges" | "majors", id: string) => {
    await f.pool.query(
      `UPDATE school_${s.schoolId.toLowerCase().replaceAll("-", "")}.${kind} SET deleted_at = now() - interval '400 days' WHERE id = $1`,
      [id],
    );
  };
  await result(
    await f.request(url(s.schoolId, "majors", ownMajor.id), "DELETE", {
      version: ownMajor.version,
    }),
    200,
  );
  await result(
    await f.request(url(s.schoolId, "majors", otherMajor.id), "DELETE", {
      version: otherMajor.version,
    }),
    200,
  );
  const limited = await f.actor(s.schoolId);
  await role(limited.identityId, s.schoolId, "personal", "manage");
  await f.personal(limited.identityId, "college", ownCollege.id);
  const bin = await list(s.schoolId, "majors", limited.token, "?deleted=true");
  expect(bin.items.map((r) => r.id)).toEqual([ownMajor.id]);
  expect(bin.items[0]?.allowedActions).toEqual(["restore"]);
  // 直调范围外已删专业的恢复接口同样拒绝。
  const otherDeleted = (
    await s.db.select().from(s.t.majors).where(eq(s.t.majors.id, otherMajor.id))
  )[0];
  await rejected(
    await f.request(
      `${url(s.schoolId, "majors", otherMajor.id)}/restore`,
      "POST",
      { version: otherDeleted?.version },
      limited.token,
    ),
    404,
    90004,
  );
  // 超过保留期：列表不展示，直调恢复按不存在处理。
  await expireAt("majors", ownMajor.id);
  const stale = (
    await s.db.select().from(s.t.majors).where(eq(s.t.majors.id, ownMajor.id))
  )[0];
  expect(
    (await list(s.schoolId, "majors", limited.token, "?deleted=true")).total,
  ).toBe(0);
  await rejected(
    await f.request(
      `${url(s.schoolId, "majors", ownMajor.id)}/restore`,
      "POST",
      { version: stale?.version },
      limited.token,
    ),
    404,
    90004,
  );
});
