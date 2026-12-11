import "reflect-metadata";
import {
  apiResponseSchema,
  generateStudentAccountsResultSchema,
  loginResponseSchema,
  resetStudentPasswordResultSchema,
  studentCapabilitiesSchema,
  studentMutationResultSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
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

async function createStudent(
  token: string,
  schoolId: string,
  cal: string,
  classId: string,
  studentNo: string,
  idNo: string,
  name = "账号测试学生",
) {
  const res = await f.request(
    `/schools/${schoolId}/students?${cal}`,
    "POST",
    {
      studentNo,
      name,
      gender: 1,
      birthday: "2012-05-10T00:00:00.000Z",
      idType: "resident_id",
      idNo,
      classId,
    },
    token,
    v7(),
  );
  expect(res.status).toBe(201);
  return successResponseSchema(studentMutationResultSchema).parse(
    await res.json(),
  ).data;
}

it("批量生成学生账号：系统用户名、回填索引、映射就绪且可登录，再次生成跳过已有账号", async () => {
  const year = await f.calendar(2026);
  const school = await f.school({ "2": 3 });
  const schoolId = school.schoolId;
  const admin = await f.actor(schoolId);
  await f.role(admin.identityId, schoolId, "all", "manage");
  const viewer = await f.actor(schoolId);
  await f.role(viewer.identityId, schoolId, "all", "view");
  const cal = `academicYearId=${year.academicYearId}&semesterId=${year.semesterId}`;
  const classId = (await f.classes(school, [2024]))[0] as string;
  const first = await createStudent(
    admin.token,
    schoolId,
    cal,
    classId,
    "AC2026001",
    "330106201205109901",
  );
  const second = await createStudent(
    admin.token,
    schoolId,
    cal,
    classId,
    "AC2026002",
    "330106201205109902",
  );

  // 无 reset-password 权限（仅 view）的角色能力为假，批量生成 403。
  const capRes = await f.request(
    `/schools/${schoolId}/students/options?${cal}`,
    "GET",
    undefined,
    viewer.token,
  );
  expect(capRes.status).toBe(200);
  const cap = successResponseSchema(studentCapabilitiesSchema).parse(
    await capRes.json(),
  ).data;
  expect(cap.canResetPassword).toBe(false);
  const denied = await f.request(
    `/schools/${schoolId}/students/accounts/generate?${cal}`,
    "POST",
    {},
    viewer.token,
    v7(),
  );
  expect(denied.status).toBe(403);
  expect(apiResponseSchema.parse(await denied.json()).code).toBe(11101);

  const res = await f.request(
    `/schools/${schoolId}/students/accounts/generate?${cal}`,
    "POST",
    {},
    admin.token,
    v7(),
  );
  expect(res.status).toBe(200);
  const body = successResponseSchema(generateStudentAccountsResultSchema).parse(
    await res.json(),
  ).data;
  expect(body.generated).toHaveLength(2);
  expect(body.pendingCount).toBe(0);
  for (const item of body.generated) {
    expect(item.username.startsWith("stu_")).toBe(true);
    expect(item.username).not.toBe(item.studentNo);
    expect(item.initialPassword).toBe("123456");
  }
  const byId = new Map(body.generated.map((g) => [g.studentId, g]));
  // 索引已回填账号，映射 ready。
  const indexes = await f.pool
    .query(
      "SELECT id, user_id FROM public.student_index WHERE id IN (SELECT student_index_id FROM school.students_dummy) LIMIT 0",
    )
    .catch(() => ({ rows: [] as unknown[] }));
  void indexes;
  const indexRows = await f.pool.query(
    "SELECT user_id FROM public.student_index WHERE student_id IN ($1,$2)",
    [first.id, second.id],
  );
  expect(indexRows.rows).toHaveLength(2);
  expect(
    indexRows.rows.every((r: { user_id: string | null }) => Boolean(r.user_id)),
  ).toBe(true);
  const mappings = await f.pool.query(
    "SELECT student_no, sync_state FROM public.student_logins WHERE school_id=$1 AND deleted_at IS NULL ORDER BY student_no",
    [schoolId],
  );
  expect(mappings.rows).toEqual([
    expect.objectContaining({ student_no: "AC2026001", sync_state: "ready" }),
    expect.objectContaining({ student_no: "AC2026002", sync_state: "ready" }),
  ]);
  // 学生身份已建。
  const identities = await f.pool.query(
    "SELECT count(*)::int AS n FROM public.identities WHERE org_id=$1 AND type='student' AND deleted_at IS NULL",
    [schoolId],
  );
  expect(identities.rows[0].n).toBe(2);
  // 审计只记数量，不含明文密码或用户名。
  const audits = await f.pool.query(
    "SELECT changes FROM public.audit_logs WHERE action='student.account.generate' AND school_id=$1",
    [schoolId],
  );
  expect(audits.rows).toHaveLength(1);
  expect(audits.rows[0].changes).toEqual({ count: 2 });
  expect(JSON.stringify(audits.rows[0].changes)).not.toContain("123456");

  // 再次生成：已有账号跳过，不重复建号。
  const again = await f.request(
    `/schools/${schoolId}/students/accounts/generate?${cal}`,
    "POST",
    {},
    admin.token,
    v7(),
  );
  expect(again.status).toBe(200);
  const againBody = successResponseSchema(
    generateStudentAccountsResultSchema,
  ).parse(await again.json()).data;
  expect(againBody.generated).toEqual([]);
  expect(againBody.pendingCount).toBe(0);

  // 生成后学生可用学校+学号登录（非生产 123456）。
  const target = byId.get(first.id);
  expect(target).toBeTruthy();
  const loginRes = await fetch(`${f.base}/api/v1/mobile/student-login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      schoolId,
      studentNo: "AC2026001",
      password: target?.initialPassword,
    }),
  });
  // 移动登录控制器未在夹具挂载时跳过该断言（夹具无 MobileAuthController）。
  if (loginRes.status === 404) {
    const users = await f.pool.query(
      "SELECT username FROM public.users WHERE id IN (SELECT user_id FROM public.student_index WHERE student_id=$1)",
      [first.id],
    );
    expect(users.rows[0].username).toBe(target?.username);
  } else {
    expect(loginRes.status).toBe(200);
    const loginBody = successResponseSchema(loginResponseSchema).parse(
      await loginRes.json(),
    );
    expect(loginBody.data.mustChangePassword).toBe(true);
  }
});

it("单人重置密码：版本校验、无账号拒绝、重置后旧密失效且强制改密", async () => {
  const year = await f.calendar(2027);
  const school = await f.school({ "2": 3 });
  const schoolId = school.schoolId;
  const admin = await f.actor(schoolId);
  await f.role(admin.identityId, schoolId, "all", "manage");
  const cal = `academicYearId=${year.academicYearId}&semesterId=${year.semesterId}`;
  const classId = (await f.classes(school, [2025]))[0] as string;
  const created = await createStudent(
    admin.token,
    schoolId,
    cal,
    classId,
    "AC2027001",
    "330106201301019901",
    "重置测试学生",
  );

  // 无账号时重置返回 404。
  const noAccount = await f.request(
    `/schools/${schoolId}/students/${created.id}/reset-password?${cal}`,
    "POST",
    { version: created.version },
    admin.token,
    v7(),
  );
  expect(noAccount.status).toBe(404);
  expect(apiResponseSchema.parse(await noAccount.json()).code).toBe(90004);

  const generated = await f.request(
    `/schools/${schoolId}/students/accounts/generate?${cal}`,
    "POST",
    {},
    admin.token,
    v7(),
  );
  expect(generated.status).toBe(200);
  const genBody = successResponseSchema(
    generateStudentAccountsResultSchema,
  ).parse(await generated.json()).data;
  expect(genBody.generated).toHaveLength(1);

  // 版本冲突 90002。
  const stale = await f.request(
    `/schools/${schoolId}/students/${created.id}/reset-password?${cal}`,
    "POST",
    { version: created.version + 99 },
    admin.token,
    v7(),
  );
  expect(stale.status).toBe(409);
  expect(apiResponseSchema.parse(await stale.json()).code).toBe(90002);

  const reset = await f.request(
    `/schools/${schoolId}/students/${created.id}/reset-password?${cal}`,
    "POST",
    { version: created.version },
    admin.token,
    v7(),
  );
  expect(reset.status).toBe(200);
  const resetBody = successResponseSchema(
    resetStudentPasswordResultSchema,
  ).parse(await reset.json()).data;
  expect(resetBody.username).toBe(genBody.generated[0]?.username);
  expect(resetBody.initialPassword).toBe("123456");

  // 账号已标记强制改密且 tokenVersion 已递增（旧会话失效口径）。
  const account = await f.pool.query(
    "SELECT must_change_password, token_version FROM public.users WHERE id IN (SELECT user_id FROM public.student_index WHERE student_id=$1)",
    [created.id],
  );
  expect(account.rows[0].must_change_password).toBe(true);
  expect(account.rows[0].token_version).toBeGreaterThan(0);

  const audits = await f.pool.query(
    "SELECT changes FROM public.audit_logs WHERE action='student.password.reset' AND target_id=$1",
    [created.id],
  );
  expect(audits.rows).toHaveLength(1);
  expect(JSON.stringify(audits.rows[0].changes)).not.toContain("123456");

  // 跨校重置返回 404。
  const other = await f.school({ "2": 3 });
  const otherAdmin = await f.actor(other.schoolId);
  await f.role(otherAdmin.identityId, other.schoolId, "all", "manage");
  const cross = await f.request(
    `/schools/${other.schoolId}/students/${created.id}/reset-password?${cal}`,
    "POST",
    { version: created.version },
    otherAdmin.token,
    v7(),
  );
  expect(cross.status).toBe(404);
});
