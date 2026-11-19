import {
  classMutationResultSchema,
  createClassExample,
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
  ClassMutationsRepository,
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
const input = (entryYear = 2026, classNo = 1) => ({
  ...createClassExample,
  entryYear,
  classNo,
});
const url = (
  schoolId: string,
  term: { academicYearId: string; semesterId: string },
  id?: string,
) =>
  `/schools/${schoolId}/classes${id ? `/${id}` : ""}?${new URLSearchParams({ academicYearId: term.academicYearId, semesterId: term.semesterId })}`;
async function result(response: Response, status = 201) {
  expect(response.status).toBe(status);
  return successResponseSchema(classMutationResultSchema).parse(
    await response.json(),
  ).data;
}
async function rejected(response: Response, status: number, code: number) {
  expect(response.status).toBe(status);
  expect(await response.json()).toMatchObject({ code });
}
it("新增修改软删除带版本、操作者与同事务审计，删除后可重建同名，幂等不重复写", async () => {
  const s = await f.school(),
    term = await f.calendar(2026),
    key = v7();
  const created = await result(
    await f.request(url(s.schoolId, term), "POST", input(), undefined, key),
  );
  expect(created.version).toBe(0);
  await rejected(
    await f.request(url(s.schoolId, term), "POST", input(), undefined, key),
    409,
    90003,
  );
  await rejected(
    await f.request(url(s.schoolId, term), "POST", input()),
    409,
    20101,
  );
  const updated = await result(
    await f.request(url(s.schoolId, term, created.id), "PATCH", {
      ...input(),
      version: 0,
      name: "特色班",
    }),
    200,
  );
  expect(updated.version).toBe(1);
  await rejected(
    await f.request(url(s.schoolId, term, created.id), "PATCH", {
      ...input(),
      version: 0,
    }),
    409,
    90002,
  );
  await rejected(
    await f.request(url(s.schoolId, term, created.id), "DELETE", {
      version: 0,
    }),
    409,
    90002,
  );
  const deleted = await result(
    await f.request(url(s.schoolId, term, created.id), "DELETE", {
      version: 1,
    }),
    200,
  );
  expect(deleted.version).toBe(2);
  const row = (
    await s.db.select().from(s.t.classes).where(eq(s.t.classes.id, created.id))
  )[0];
  expect(row).toMatchObject({
    createdBy: f.admin.identityId,
    updatedBy: f.admin.identityId,
    version: 2,
  });
  expect(row?.deletedAt).toBeInstanceOf(Date);
  expect((await f.request(url(s.schoolId, term, created.id))).status).toBe(404);
  expect(
    (await result(await f.request(url(s.schoolId, term), "POST", input()))).id,
  ).not.toBe(created.id);
  const audits = (
    await f.pool.query(
      "SELECT action,changes FROM public.audit_logs WHERE target_id=$1 ORDER BY created_at",
      [created.id],
    )
  ).rows;
  expect(audits.map((row) => row.action)).toEqual([
    "school.class.create",
    "school.class.update",
    "school.class.delete",
  ]);
  expect(audits[1].changes.name).toEqual([null, "特色班"]);
});
it("查看全校不能扩大增改删，新增与编辑后的年级都受动作范围限制，撤权不能重放", async () => {
  const s = await f.school(),
    other = await f.school(),
    term = await f.calendar(2025);
  const actor = await f.actor(s.schoolId);
  await f.role(actor.identityId, s.schoolId, "all", "view");
  await f.role(actor.identityId, s.schoolId, "personal", "manage");
  await f.personal(actor.identityId, "grade", "23");
  const [outside] = await f.classes(s, [2025]);
  if (!outside) throw new Error("缺少班级");
  const base = url(s.schoolId, term),
    key = v7();
  await rejected(
    await f.request(base, "POST", input(2025, 9), actor.token),
    404,
    90004,
  );
  const created = await result(
    await f.request(base, "POST", input(2023, 9), actor.token, key),
  );
  await rejected(
    await f.request(
      url(s.schoolId, term, outside),
      "PATCH",
      { ...input(2025), version: 0 },
      actor.token,
    ),
    404,
    90004,
  );
  await rejected(
    await f.request(
      url(s.schoolId, term, outside),
      "DELETE",
      { version: 0 },
      actor.token,
    ),
    404,
    90004,
  );
  await rejected(
    await f.request(
      url(s.schoolId, term, created.id),
      "PATCH",
      { ...input(2024, 9), version: 0 },
      actor.token,
    ),
    404,
    90004,
  );
  expect(
    (
      await s.db
        .select()
        .from(s.t.classes)
        .where(eq(s.t.classes.id, created.id))
    )[0]?.entryYear,
  ).toBe(2023);
  await rejected(
    await f.request(
      url(other.schoolId, term),
      "POST",
      input(2023),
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
    await f.request(base, "POST", input(2023, 9), actor.token, key),
    404,
    90004,
  );
  const reader = await f.actor(s.schoolId);
  await f.role(reader.identityId, s.schoolId, "all", "view");
  await rejected(
    await f.request(base, "POST", input(), reader.token),
    403,
    11101,
  );
});
it("在读学生阻止删除，转出后允许软删除，失败不增审计与版本", async () => {
  const s = await f.school(),
    term = await f.calendar(2024);
  const created = await result(
    await f.request(url(s.schoolId, term), "POST", input(2024)),
  );
  const students = await f.students(s, term.academicYearId, [created.id]);
  await rejected(
    await f.request(url(s.schoolId, term, created.id), "DELETE", {
      version: 0,
    }),
    409,
    20102,
  );
  expect(
    (
      await s.db
        .select()
        .from(s.t.classes)
        .where(eq(s.t.classes.id, created.id))
    )[0]?.version,
  ).toBe(0);
  expect(
    (
      await f.pool.query(
        "SELECT count(*)::int AS n FROM public.audit_logs WHERE target_id=$1 AND action='school.class.delete'",
        [created.id],
      )
    ).rows[0].n,
  ).toBe(0);
  await s.db
    .update(s.t.students)
    .set({ status: "transferred_out" })
    .where(eq(s.t.students.id, students[0] as string));
  await result(
    await f.request(url(s.schoolId, term, created.id), "DELETE", {
      version: 0,
    }),
    200,
  );
});
it("大学校验有效本校学院及专业归属，非本校与已删除均404，非法学段与缺版本400", async () => {
  const s = await f.school({ "4": 4 }),
    other = await f.school({ "4": 4 }),
    term = await f.calendar(2023);
  const college = v7(),
    second = v7(),
    major = v7(),
    foreign = v7(),
    foreignMajor = v7();
  await s.db.insert(s.t.colleges).values([
    { id: college, name: "本校学院" },
    { id: second, name: "另一学院" },
  ]);
  await s.db
    .insert(s.t.majors)
    .values({ id: major, collegeId: college, name: "专业" });
  await other.db
    .insert(other.t.colleges)
    .values({ id: foreign, name: "外校学院" });
  await other.db
    .insert(other.t.majors)
    .values({ id: foreignMajor, collegeId: foreign, name: "外校专业" });
  const body = { ...input(2023), stage: 4, collegeId: college, majorId: major };
  await rejected(
    await f.request(url(s.schoolId, term), "POST", {
      ...body,
      collegeId: foreign,
      majorId: foreignMajor,
    }),
    404,
    90004,
  );
  await rejected(
    await f.request(url(s.schoolId, term), "POST", {
      ...body,
      collegeId: second,
    }),
    404,
    90004,
  );
  await result(await f.request(url(s.schoolId, term), "POST", body));
  await s.db.update(s.t.majors).set({ deletedAt: new Date() });
  await rejected(
    await f.request(url(s.schoolId, term), "POST", { ...body, classNo: 2 }),
    404,
    90004,
  );
  await rejected(
    await f.request(url(s.schoolId, term), "POST", input(2023)),
    400,
    90001,
  );
  const basic = await f.school();
  await rejected(
    await f.request(url(basic.schoolId, term), "POST", {
      ...input(),
      stage: 1,
    }),
    400,
    90001,
  );
  await rejected(
    await f.request(url(basic.schoolId, term, v7()), "PATCH", input()),
    400,
    90001,
  );
});
it("审计故障回滚创建修改删除；并发相同版本只成功一次", async () => {
  const s = await f.school(),
    term = await f.calendar(2022),
    repo = f.app.get(ClassMutationsRepository);
  const failure = vi
    .spyOn(repo, "audit")
    .mockRejectedValueOnce(new Error("测试审计故障"));
  try {
    expect(
      (await f.request(url(s.schoolId, term), "POST", input(2022))).status,
    ).toBe(500);
  } finally {
    failure.mockRestore();
  }
  expect(await s.db.select().from(s.t.classes)).toEqual([]);
  const created = await result(
    await f.request(url(s.schoolId, term), "POST", input(2022)),
  );
  for (const method of ["PATCH", "DELETE"]) {
    const fail = vi
      .spyOn(repo, "audit")
      .mockRejectedValueOnce(new Error("测试审计故障"));
    try {
      expect(
        (
          await f.request(
            url(s.schoolId, term, created.id),
            method,
            method === "PATCH"
              ? { ...input(2022), name: "不能保留", version: 0 }
              : { version: 0 },
          )
        ).status,
      ).toBe(500);
    } finally {
      fail.mockRestore();
    }
    expect((await s.db.select().from(s.t.classes))[0]).toMatchObject({
      name: null,
      version: 0,
      deletedAt: null,
    });
  }
  const responses = await Promise.all(
    ["甲班", "乙班"].map((name) =>
      f.request(url(s.schoolId, term, created.id), "PATCH", {
        ...input(2022),
        name,
        version: 0,
      }),
    ),
  );
  expect(responses.map((row) => row.status).sort()).toEqual([200, 409]);
  expect((await s.db.select().from(s.t.classes))[0]?.version).toBe(1);
});
it("宽限禁止写入和成功键重放，未开应用拒绝；独立数据源在跨库审计未接入前安全拒绝", async () => {
  const s = await f.school(),
    term = await f.calendar(2021),
    key = v7();
  await result(
    await f.request(url(s.schoolId, term), "POST", input(2021), undefined, key),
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
  await rejected(
    await f.request(url(s.schoolId, term), "POST", input(2021), undefined, key),
    403,
    13002,
  );
  await f.pool.query(
    "UPDATE public.school_apps SET deleted_at=now() WHERE school_id=$1 AND app_code='school'",
    [s.schoolId],
  );
  await rejected(
    await f.request(url(s.schoolId, term), "POST", input(2021, 2)),
    403,
    13001,
  );
  const remote = await f.school();
  await f.pool.query(
    "UPDATE public.school_tenants SET datasource='separate' WHERE school_id=$1",
    [remote.schoolId],
  );
  expect(
    (await f.request(url(remote.schoolId, term), "POST", input(2021))).status,
  ).toBe(503);
});

it("写事务重新检查守卫后撤销的范围，仅有新增动作也能创建而不借用查看权限", async () => {
  const s = await f.school(),
    term = await f.calendar(2020);
  const actor = await f.actor(s.schoolId),
    role = await f.role(actor.identityId, s.schoolId, "personal", "manage");
  await f.personal(actor.identityId, "grade", "21");
  const mutations = f.app.get(ClassMutationsService),
    original = mutations.create.bind(mutations);
  const revoke = vi
    .spyOn(mutations, "create")
    .mockImplementationOnce(async (...args) => {
      await f.pool.query(
        "DELETE FROM public.identity_scopes WHERE identity_id=$1",
        [actor.identityId],
      );
      return original(...args);
    });
  try {
    await rejected(
      await f.request(url(s.schoolId, term), "POST", input(2020), actor.token),
      404,
      90004,
    );
  } finally {
    revoke.mockRestore();
  }
  expect(await s.db.select().from(s.t.classes)).toEqual([]);
  await f.pool.query("UPDATE public.roles SET data_scope='all' WHERE id=$1", [
    role,
  ]);
  await f.pool.query(
    "UPDATE public.role_grants SET level='custom',actions=ARRAY['create']::text[] WHERE role_id=$1 AND app_code='school' AND feature_code='class'",
    [role],
  );
  await result(
    await f.request(url(s.schoolId, term), "POST", input(2020), actor.token),
  );
  expect(
    (await f.request(url(s.schoolId, term), "GET", undefined, actor.token))
      .status,
  ).toBe(403);
});
