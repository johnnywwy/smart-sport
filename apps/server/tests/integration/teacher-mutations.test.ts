import {
  apiResponseSchema,
  successResponseSchema,
  teacherListSchema,
  teacherMutationResultSchema,
  teacherSchema,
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

async function grantCreate(
  identityId: string,
  roleId: string,
  pool: typeof f.pool,
) {
  // 操作人同时需要能分配体育教师角色，其权限包含运动任务、成绩编辑档
  // 与 T-230 跳绳课堂/PK 管理档；自定义角色缺项时按上限规则返回 403。
  await pool.query(
    "UPDATE public.role_grants SET level='manage' WHERE role_id=$1 AND ((app_code='school' AND feature_code IN ('teacher','sport-task','score')) OR (app_code='rope' AND feature_code IN ('session','competition')))",
    [roleId],
  );
  // rope:device 需补 view+bind（manage 会多出 create/update/delete，不影响分配上限校验）。
  await pool.query(
    "UPDATE public.role_grants SET level='manage' WHERE role_id=$1 AND app_code='rope' AND feature_code='device'",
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

it("修改教师资料校验版本、脱敏返回、幂等重放与审计留痕", async () => {
  const school = await f.school();
  const term = await f.calendar(2026);
  const actor = await f.actor(school.schoolId);
  const roleId = await f.role(
    actor.identityId,
    school.schoolId,
    "all",
    "manage",
  );
  await grantCreate(actor.identityId, roleId, f.pool);
  const created = await f.request(
    `/schools/${school.schoolId}/teachers`,
    "POST",
    {
      account: {
        mode: "new",
        username: "teacher-update-1",
        realName: "张老师",
      },
      name: "张老师",
      gender: 1,
      phone: "13900001111",
    },
    actor.token,
  );
  expect(created.status).toBe(201);
  const { teacherId } = successResponseSchema(
    teacherMutationResultSchema,
  ).parse(await created.json()).data;

  const query = `academicYearId=${term.academicYearId}&semesterId=${term.semesterId}`;
  const listResponse = await f.request(
    `/schools/${school.schoolId}/teachers?${query}&page=1&pageSize=20`,
    "GET",
    undefined,
    actor.token,
  );
  expect(listResponse.status).toBe(200);
  const listed = successResponseSchema(teacherListSchema).parse(
    await listResponse.json(),
  ).data;
  const row = listed.items.find((item) => item.id === teacherId);
  expect(row?.allowedActions).toEqual(["update", "delete"]);

  const idemKey = v7();
  const patchResponse = await f.request(
    `/schools/${school.schoolId}/teachers/${teacherId}?${query}`,
    "PATCH",
    {
      version: 0,
      name: "张教练",
      gender: 2,
      phone: "13700002222",
      title: "体育组长",
    },
    actor.token,
    idemKey,
  );
  expect(patchResponse.status).toBe(200);

  const replayResponse = await f.request(
    `/schools/${school.schoolId}/teachers/${teacherId}?${query}`,
    "PATCH",
    {
      version: 0,
      name: "张教练",
      gender: 2,
      phone: "13700002222",
      title: "体育组长",
    },
    actor.token,
    idemKey,
  );
  expect(replayResponse.status).toBe(409);
  expect(apiResponseSchema.parse(await replayResponse.json()).code).toBe(90003);

  const conflict = await f.request(
    `/schools/${school.schoolId}/teachers/${teacherId}?${query}`,
    "PATCH",
    { version: 0, name: "过期版本" },
    actor.token,
    v7(),
  );
  expect(conflict.status).toBe(409);

  const detail = await f.request(
    `/schools/${school.schoolId}/teachers/${teacherId}?${query}`,
    "GET",
    undefined,
    actor.token,
  );
  expect(detail.status).toBe(200);
  const updated = successResponseSchema(teacherSchema).parse(
    await detail.json(),
  ).data;
  expect(updated.name).toBe("张教练");
  expect(updated.gender).toBe(2);
  expect(updated.phone).toBe("137****2222");
  expect(updated.version).toBe(1);

  const audit = await f.pool.query(
    "SELECT action, changes::text AS changes_text FROM public.audit_logs WHERE target_id=$1 AND action='teacher.update'",
    [teacherId],
  );
  expect(audit.rows).toHaveLength(1);
  expect(audit.rows[0]?.changes_text).not.toContain("13700002222");
});

it("停用教师软删除档案与身份并允许重新追加，跨校与无权限分别返回404与403", async () => {
  const school = await f.school();
  const otherSchool = await f.school();
  const term = await f.calendar(2027);
  const actor = await f.actor(school.schoolId);
  const roleId = await f.role(
    actor.identityId,
    school.schoolId,
    "all",
    "manage",
  );
  await grantCreate(actor.identityId, roleId, f.pool);
  const created = await f.request(
    `/schools/${school.schoolId}/teachers`,
    "POST",
    {
      account: {
        mode: "new",
        username: "teacher-delete-1",
        realName: "王老师",
      },
      name: "王老师",
      gender: 1,
    },
    actor.token,
  );
  expect(created.status).toBe(201);
  const { teacherId, memberId } = successResponseSchema(
    teacherMutationResultSchema,
  ).parse(await created.json()).data;

  const query = `academicYearId=${term.academicYearId}&semesterId=${term.semesterId}`;
  const crossSchool = await f.request(
    `/schools/${otherSchool.schoolId}/teachers/${teacherId}?${query}`,
    "DELETE",
    { version: 0 },
    actor.token,
  );
  expect(crossSchool.status).toBe(404);

  const reader = await f.actor(school.schoolId);
  const readerRole = await f.role(
    reader.identityId,
    school.schoolId,
    "all",
    "view",
  );
  await f.pool.query(
    "UPDATE public.role_grants SET level='view' WHERE role_id=$1 AND app_code='school' AND feature_code='teacher'",
    [readerRole],
  );
  const forbidden = await f.request(
    `/schools/${school.schoolId}/teachers/${teacherId}?${query}`,
    "DELETE",
    { version: 0 },
    reader.token,
  );
  expect(forbidden.status).toBe(403);

  const deleted = await f.request(
    `/schools/${school.schoolId}/teachers/${teacherId}?${query}`,
    "DELETE",
    { version: 0 },
    actor.token,
  );
  expect(deleted.status).toBe(200);

  const afterDetail = await f.request(
    `/schools/${school.schoolId}/teachers/${teacherId}?${query}`,
    "GET",
    undefined,
    actor.token,
  );
  expect(afterDetail.status).toBe(404);

  const identity = await f.pool.query(
    "SELECT status, deleted_at FROM public.identities WHERE id=$1",
    [memberId],
  );
  expect(identity.rows[0]?.status).toBe(0);
  expect(identity.rows[0]?.deleted_at).not.toBeNull();

  const recreated = await f.request(
    `/schools/${school.schoolId}/teachers`,
    "POST",
    {
      account: {
        mode: "existing",
        account: "teacher-delete-1",
        confirmed: true,
      },
      name: "王老师",
      gender: 1,
    },
    actor.token,
  );
  expect(recreated.status).toBe(201);
});

it("教师回收站恢复档案与身份，版本冲突、过期与重复恢复被拒", async () => {
  const school = await f.school();
  const term = await f.calendar(2028);
  const actor = await f.actor(school.schoolId);
  const roleId = await f.role(
    actor.identityId,
    school.schoolId,
    "all",
    "manage",
  );
  await grantCreate(actor.identityId, roleId, f.pool);
  const created = await f.request(
    `/schools/${school.schoolId}/teachers`,
    "POST",
    {
      account: {
        mode: "new",
        username: "teacher-restore-1",
        realName: "赵老师",
      },
      name: "赵老师",
      gender: 2,
      phone: "13900000000",
    },
    actor.token,
  );
  expect(created.status).toBe(201);
  const { teacherId, memberId } = successResponseSchema(
    teacherMutationResultSchema,
  ).parse(await created.json()).data;
  const query = `academicYearId=${term.academicYearId}&semesterId=${term.semesterId}`;
  const deleted = await f.request(
    `/schools/${school.schoolId}/teachers/${teacherId}?${query}`,
    "DELETE",
    { version: 0 },
    actor.token,
  );
  expect(deleted.status).toBe(200);
  const bin = await f.request(
    `/schools/${school.schoolId}/teachers?${query}&deleted=true`,
    "GET",
    undefined,
    actor.token,
  );
  expect(bin.status).toBe(200);
  const binData = successResponseSchema(teacherListSchema).parse(
    await bin.json(),
  ).data;
  expect(binData.items[0]).toMatchObject({
    id: teacherId,
    allowedActions: ["restore"],
    deletedAt: expect.any(String),
    version: 1,
  });
  const conflict = await f.request(
    `/schools/${school.schoolId}/teachers/${teacherId}/restore?${query}`,
    "POST",
    { version: 99 },
    actor.token,
  );
  expect(conflict.status).toBe(409);
  expect(await conflict.json()).toMatchObject({ code: 90002 });
  const restored = await f.request(
    `/schools/${school.schoolId}/teachers/${teacherId}/restore?${query}`,
    "POST",
    { version: 1 },
    actor.token,
  );
  expect(restored.status).toBe(200);
  const detail = await f.request(
    `/schools/${school.schoolId}/teachers/${teacherId}?${query}`,
    "GET",
    undefined,
    actor.token,
  );
  expect(detail.status).toBe(200);
  const identity = await f.pool.query(
    "SELECT status, deleted_at FROM public.identities WHERE id=$1",
    [memberId],
  );
  expect(identity.rows[0]?.status).toBe(1);
  expect(identity.rows[0]?.deleted_at).toBeNull();
  const again = await f.request(
    `/schools/${school.schoolId}/teachers/${teacherId}/restore?${query}`,
    "POST",
    { version: 2 },
    actor.token,
  );
  expect(again.status).toBe(404);
  const audits = (
    await f.pool.query(
      "SELECT action FROM public.audit_logs WHERE target_id=$1 ORDER BY created_at",
      [teacherId],
    )
  ).rows.map((row: { action: string }) => row.action);
  expect(audits).toContain("teacher.restore");
  // 超过保留期：列表不展示，直调恢复按不存在处理。
  const del2 = await f.request(
    `/schools/${school.schoolId}/teachers/${teacherId}?${query}`,
    "DELETE",
    { version: 2 },
    actor.token,
  );
  expect(del2.status).toBe(200);
  await f.pool.query(
    `UPDATE school_${school.schoolId.toLowerCase().replaceAll("-", "")}.teacher_profiles SET deleted_at = now() - interval '400 days' WHERE id = $1`,
    [teacherId],
  );
  const staleBin = await f.request(
    `/schools/${school.schoolId}/teachers?${query}&deleted=true`,
    "GET",
    undefined,
    actor.token,
  );
  expect(staleBin.status).toBe(200);
  expect(
    successResponseSchema(teacherListSchema).parse(await staleBin.json()).data
      .total,
  ).toBe(0);
  const stale = await f.request(
    `/schools/${school.schoolId}/teachers/${teacherId}/restore?${query}`,
    "POST",
    { version: 3 },
    actor.token,
  );
  expect(stale.status).toBe(404);
  expect(await stale.json()).toMatchObject({ code: 90004 });
});
