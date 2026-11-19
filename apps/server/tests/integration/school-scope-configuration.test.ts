import {
  apiResponseSchema,
  departmentScopesSchema,
  identityScopeDetailsSchema,
  identityScopesSchema,
  scopeOptionsSchema,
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
const grade = (value: string) => ({ type: "grade", value });
async function denied(response: Response, status: number, code: number) {
  expect(response.status).toBe(status);
  expect(apiResponseSchema.parse(await response.json()).code).toBe(code);
}
async function candidates(orgId: string, query: string, token = f.admin.token) {
  const response = await f.request(
    `/scope-options?orgId=${orgId}&${query}`,
    "GET",
    undefined,
    token,
  );
  expect(response.status).toBe(200);
  return successResponseSchema(scopeOptionsSchema).parse(await response.json())
    .data;
}
async function readDepartment(id: string, orgId: string) {
  const response = await f.request(`/departments/${id}/scopes?orgId=${orgId}`);
  expect(response.status).toBe(200);
  return successResponseSchema(departmentScopesSchema).parse(
    await response.json(),
  ).data;
}
const setDepartment = (
  id: string,
  orgId: string,
  version: number,
  scopes: unknown[],
  token = f.admin.token,
  key = v7(),
) =>
  f.request(
    `/departments/${id}/scopes${token === f.admin.token ? `?orgId=${orgId}` : ""}`,
    "PUT",
    { version, scopes },
    token,
    key,
  );

it("年级候选读取实际学制、稳定分页和搜索，非大学拒绝学院或校外单位", async () => {
  for (const [stageYears, expected] of [
    [{ "1": 5 }, ["11", "12", "13", "14", "15"]],
    [
      { "1": 6, "2": 4, "3": 3 },
      [
        "11",
        "12",
        "13",
        "14",
        "15",
        "16",
        "21",
        "22",
        "23",
        "24",
        "31",
        "32",
        "33",
      ],
    ],
    [{ "4": 3 }, ["41", "42", "43"]],
    [{ "4": 5 }, ["41", "42", "43", "44", "45"]],
  ] as const) {
    const s = await f.school(stageYears);
    const result = await candidates(s.schoolId, "type=grade&pageSize=100");
    expect(result.items.map((item) => item.value)).toEqual(expected);
    expect(
      result.items.every((item) => item.available && item.parentValue === null),
    ).toBe(true);
    expect(result.allowedTypes).toEqual(
      "4" in stageYears ? ["grade", "college"] : ["grade"],
    );
    expect(
      (await candidates(s.schoolId, "type=grade&page=2&pageSize=2")).items.map(
        (item) => item.value,
      ),
    ).toEqual(expected.slice(2, 4));
    if (!("4" in stageYears))
      await denied(
        await f.request(`/scope-options?orgId=${s.schoolId}&type=college`),
        422,
        12004,
      );
    for (const type of ["region", "school"])
      await denied(
        await f.request(`/scope-options?orgId=${s.schoolId}&type=${type}`),
        422,
        12004,
      );
  }
  const s = await f.school({ "2": 3 });
  expect(
    (await candidates(s.schoolId, "type=grade&keyword=初三")).items,
  ).toMatchObject([{ value: "23", name: "初三" }]);
});

it("大学学院候选走本校schema，分页和字面搜索不泄露其他学校或软删除学院", async () => {
  const s = await f.school({ "4": 4 }),
    other = await f.school({ "4": 4 });
  const first = v7(),
    second = v7(),
    removed = v7(),
    foreign = v7();
  await s.db.insert(s.t.colleges).values([
    { id: first, name: "体育%_学院" },
    { id: second, name: "教育学院" },
    { id: removed, name: "已删学院", deletedAt: new Date() },
  ]);
  await other.db
    .insert(other.t.colleges)
    .values({ id: foreign, name: "外校学院" });
  const result = await candidates(s.schoolId, "type=college&page=2&pageSize=1");
  expect(result.total).toBe(2);
  expect(result.items).toHaveLength(1);
  const all = await candidates(s.schoolId, "type=college");
  expect(all.items.map((item) => item.value).sort()).toEqual(
    [first, second].sort(),
  );
  expect(
    (await candidates(s.schoolId, "type=college&keyword=%25_")).items.map(
      (item) => item.value,
    ),
  ).toEqual([first]);
  const department = await f.department(s.schoolId);
  for (const id of [removed, foreign, v7()])
    await denied(
      await setDepartment(department.id, s.schoolId, 0, [
        { type: "college", value: id },
      ]),
      404,
      90004,
    );
  expect((await readDepartment(department.id, s.schoolId)).version).toBe(0);
});

it("部门年级配置真实保存、重放不重复审计，改动后下次查询立即改变可见班级", async () => {
  const s = await f.school(),
    term = await f.calendar(2026),
    department = await f.department(s.schoolId);
  const admin = await f.seed("school", "school-admin", s.schoolId),
    actor = await f.actor(s.schoolId);
  await f.role(actor.identityId, s.schoolId, "dept");
  await f.assign(actor.identityId, department.id);
  const classIds = await f.classes(s, [2026, 2025, 2024]);
  expect(
    await f.rows(
      s,
      await f.service.resolve(
        actor.identityId,
        "school:class:view",
        s.schoolId,
        term,
      ),
    ),
  ).toEqual([]);
  const key = v7();
  const response = await setDepartment(
    department.id,
    s.schoolId,
    0,
    [grade("23")],
    admin.token,
    key,
  );
  expect(response.status).toBe(200);
  const saved = successResponseSchema(departmentScopesSchema).parse(
    await response.json(),
  ).data;
  expect(saved).toMatchObject({
    version: 1,
    schoolCount: 1,
    allowedTypes: ["grade"],
    scopes: [{ type: "grade", value: "23", name: "初三", available: true }],
  });
  await denied(
    await setDepartment(
      department.id,
      s.schoolId,
      0,
      [grade("23")],
      admin.token,
      key,
    ),
    409,
    90003,
  );
  expect(
    (
      await f.pool.query(
        "SELECT count(*) FROM public.audit_logs WHERE target_id=$1 AND action='department.scopes.update'",
        [department.id],
      )
    ).rows[0].count,
  ).toBe("1");
  expect(
    await f.rows(
      s,
      await f.service.resolve(
        actor.identityId,
        "school:class:view",
        s.schoolId,
        term,
      ),
    ),
  ).toEqual([classIds[2]]);
  expect(
    (
      await setDepartment(
        department.id,
        s.schoolId,
        1,
        [grade("21")],
        admin.token,
      )
    ).status,
  ).toBe(200);
  expect(
    await f.rows(
      s,
      await f.service.resolve(
        actor.identityId,
        "school:class:view",
        s.schoolId,
        term,
      ),
    ),
  ).toEqual([classIds[0]]);
  await expect(
    f.service.requireRow(
      actor.identityId,
      "school:class:view",
      s.schoolId,
      term,
      "class",
      classIds[2] ?? "",
    ),
  ).rejects.toMatchObject({ code: 90004 });
  await denied(
    await setDepartment(
      department.id,
      s.schoolId,
      1,
      [grade("22")],
      admin.token,
    ),
    409,
    90002,
  );
  expect(
    (await readDepartment(department.id, s.schoolId)).scopes.map(
      (s) => s.value,
    ),
  ).toEqual(["21"]);
});

it("教师本人额外年级范围可经成员接口保存、清空并即时用于校内过滤", async () => {
  const s = await f.school(),
    term = await f.calendar(2027),
    actor = await f.actor(s.schoolId, "teacher");
  const admin = await f.seed("school", "school-admin", s.schoolId);
  await f.role(actor.identityId, s.schoolId, "personal", "view", "teacher");
  const ids = await f.classes(s, [2027, 2026, 2025]);
  const path = `/identities/${actor.identityId}/scopes?orgId=${s.schoolId}`;
  const options = await f.request(
    `/identities/${actor.identityId}/scope-options?orgId=${s.schoolId}&type=grade`,
    "GET",
    undefined,
    admin.token,
  );
  expect(options.status).toBe(200);
  expect(
    successResponseSchema(scopeOptionsSchema).parse(await options.json()).data
      .total,
  ).toBe(3);
  const response = await f.request(
    path,
    "PUT",
    {
      version: 0,
      scopes: [grade("22")],
    },
    admin.token,
  );
  expect(response.status).toBe(200);
  expect(
    successResponseSchema(identityScopesSchema).parse(await response.json())
      .data.version,
  ).toBe(1);
  const read = await f.request(path, "GET", undefined, admin.token);
  expect(read.status).toBe(200);
  expect(
    successResponseSchema(identityScopeDetailsSchema).parse(await read.json())
      .data,
  ).toMatchObject({
    allowedTypes: ["grade"],
    scopes: [{ name: "初二", available: true }],
  });
  expect(
    await f.rows(
      s,
      await f.service.resolve(
        actor.identityId,
        "school:class:view",
        s.schoolId,
        term,
      ),
    ),
  ).toEqual([ids[1]]);
  expect(
    (await f.request(path, "PUT", { version: 1, scopes: [] }, admin.token))
      .status,
  ).toBe(200);
  expect(
    await f.rows(
      s,
      await f.service.resolve(
        actor.identityId,
        "school:class:view",
        s.schoolId,
        term,
      ),
    ),
  ).toEqual([]);
});

it("非本校、只读账号及不适用类型均不能配置，失败不改变版本和审计", async () => {
  const s = await f.school({ "1": 5 }),
    other = await f.school();
  const department = await f.department(s.schoolId);
  const local = await f.seed("school", "school-admin", s.schoolId),
    outsider = await f.seed("school", "school-admin", other.schoolId);
  const reader = await f.actor(s.schoolId);
  const role = await f.role(reader.identityId, s.schoolId, "all");
  await f.pool.query(
    "UPDATE public.role_grants SET level='view' WHERE role_id=$1 AND app_code='org' AND feature_code='department'",
    [role],
  );
  expect(
    (
      await f.request(
        `/departments/${department.id}/scopes`,
        "GET",
        undefined,
        reader.token,
      )
    ).status,
  ).toBe(200);
  await denied(
    await setDepartment(
      department.id,
      s.schoolId,
      0,
      [grade("11")],
      outsider.token,
    ),
    404,
    90004,
  );
  await denied(
    await setDepartment(
      department.id,
      s.schoolId,
      0,
      [grade("11")],
      reader.token,
    ),
    403,
    11101,
  );
  await denied(
    await f.request(
      `/scope-options?type=grade`,
      "GET",
      undefined,
      reader.token,
    ),
    403,
    11101,
  );
  for (const value of ["16", "23"])
    await denied(
      await setDepartment(
        department.id,
        s.schoolId,
        0,
        [grade(value)],
        local.token,
      ),
      404,
      90004,
    );
  await denied(
    await setDepartment(
      department.id,
      s.schoolId,
      0,
      [{ type: "school", value: s.schoolId }],
      local.token,
    ),
    422,
    12004,
  );
  expect((await readDepartment(department.id, s.schoolId)).version).toBe(0);
  expect(
    (
      await f.pool.query(
        "SELECT count(*) FROM public.audit_logs WHERE target_id=$1",
        [department.id],
      )
    ).rows[0].count,
  ).toBe("0");
});

it("已选学院删除或学校学制收缩后隐藏失效名称，不能再次保存失效项", async () => {
  const s = await f.school({ "4": 5 }),
    department = await f.department(s.schoolId),
    college = v7();
  await s.db.insert(s.t.colleges).values({ id: college, name: "体育学院" });
  expect(
    (
      await setDepartment(department.id, s.schoolId, 0, [
        grade("45"),
        { type: "college", value: college },
      ])
    ).status,
  ).toBe(200);
  await s.db
    .update(s.t.colleges)
    .set({ deletedAt: new Date() })
    .where(eq(s.t.colleges.id, college));
  await f.pool.query(
    "UPDATE public.school_profiles SET stage_years='{\"4\":4}' WHERE school_id=$1",
    [s.schoolId],
  );
  const read = await readDepartment(department.id, s.schoolId);
  expect(
    read.scopes.every((s) => !s.available && s.name === "已失效的负责范围"),
  ).toBe(true);
  await denied(
    await setDepartment(department.id, s.schoolId, 1, [grade("45")]),
    404,
    90004,
  );
  await denied(
    await setDepartment(department.id, s.schoolId, 1, [
      { type: "college", value: college },
    ]),
    404,
    90004,
  );
  expect((await setDepartment(department.id, s.schoolId, 1, [])).status).toBe(
    200,
  );
});
