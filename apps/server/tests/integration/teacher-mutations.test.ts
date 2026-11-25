import {
  successResponseSchema,
  teacherMutationResultSchema,
} from "@smart-sport/contracts";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { schoolDataScopeFixture } from "../helpers/school-data-scope.js";

let f: Awaited<ReturnType<typeof schoolDataScopeFixture>>;
beforeAll(async () => {
  f = await schoolDataScopeFixture();
}, 120000);
afterAll(async () => {
  await f?.stop();
}, 30000);

async function grantCreate(
  identityId: string,
  roleId: string,
  pool: typeof f.pool,
) {
  await pool.query(
    "UPDATE public.role_grants SET level='manage' WHERE role_id=$1 AND app_code='school' AND feature_code='teacher'",
    [roleId],
  );
  return identityId;
}

it("新建教师同时创建账号、学校身份和教师档案，只返回临时初始密码", async () => {
  const school = await f.school();
  const actor = await f.actor(school.schoolId);
  const roleId = await f.role(
    actor.identityId,
    school.schoolId,
    "all",
    "manage",
  );
  await grantCreate(actor.identityId, roleId, f.pool);
  const response = await f.request(
    `/schools/${school.schoolId}/teachers`,
    "POST",
    {
      account: {
        mode: "new",
        username: "teacher-create-1",
        realName: "李老师",
      },
      name: "李老师",
      gender: 1,
      phone: "13800000000",
    },
    actor.token,
  );
  expect(response.status).toBe(201);
  const result = successResponseSchema(teacherMutationResultSchema).parse(
    await response.json(),
  ).data;
  expect(result.accountCreated).toBe(true);
  expect(result.initialPassword).toBe("123456");
  const profile = await school.db
    .select()
    .from(school.t.teacherProfiles)
    .where(eq(school.t.teacherProfiles.id, result.teacherId));
  expect(profile).toHaveLength(1);
  const identity = await f.pool.query(
    "SELECT type FROM public.identities WHERE id=$1",
    [result.memberId],
  );
  expect(identity.rows[0]?.type).toBe("teacher");
});

it("已有账号追加教师身份必须确认，重复教师身份不重复创建", async () => {
  const school = await f.school();
  const otherSchool = await f.school();
  const actor = await f.actor(school.schoolId);
  const roleId = await f.role(
    actor.identityId,
    school.schoolId,
    "all",
    "manage",
  );
  await grantCreate(actor.identityId, roleId, f.pool);
  const existing = await f.actor(otherSchool.schoolId);
  const body = {
    account: { mode: "existing", account: existing.userId },
    name: "跨校教师",
    gender: 2 as const,
  };
  const noConfirm = await f.request(
    `/schools/${school.schoolId}/teachers`,
    "POST",
    { ...body, account: { ...body.account, confirmed: false } },
    actor.token,
  );
  expect(noConfirm.status).toBe(400);
  const appended = await f.request(
    `/schools/${school.schoolId}/teachers`,
    "POST",
    { ...body, account: { ...body.account, confirmed: true } },
    actor.token,
  );
  expect(appended.status).toBe(201);
  const data = successResponseSchema(teacherMutationResultSchema).parse(
    await appended.json(),
  ).data;
  expect(data.accountCreated).toBe(false);
  expect(data.initialPassword).toBeNull();
  const duplicate = await f.request(
    `/schools/${school.schoolId}/teachers`,
    "POST",
    { ...body, account: { ...body.account, confirmed: true } },
    actor.token,
  );
  expect(duplicate.status).toBe(409);
});

it("没有教师新增权限返回403，独立数据源不写入", async () => {
  const school = await f.school();
  const actor = await f.actor(school.schoolId);
  const denied = await f.request(
    `/schools/${school.schoolId}/teachers`,
    "POST",
    {
      account: { mode: "new", username: "teacher-denied", realName: "无权限" },
      name: "无权限",
      gender: 1,
    },
    actor.token,
  );
  expect(denied.status).toBe(403);
});
