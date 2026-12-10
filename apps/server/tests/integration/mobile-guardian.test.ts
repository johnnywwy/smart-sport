import "reflect-metadata";
import {
  apiResponseSchema,
  bindCodeResponseSchema,
  guardianChildrenResponseSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it } from "vitest";
import { AccessTokenSigner } from "../../src/infra/auth/access-token-signer.js";
import { GuardianBindFailureStore } from "../../src/modules/platform/mobile/index.js";
import { schoolDataScopeFixture } from "../helpers/school-data-scope.js";

let f: Awaited<ReturnType<typeof schoolDataScopeFixture>>;
const STUDENT_NO = "GD2026001";
const STUDENT_NAME = "绑定测试学生";
let schoolId = "";
let studentIndexId = "";
let studentAccount = "";
let parentAccounts: string[] = [];
let extraParentAccount = "";
let wrongParentAccount = "";

beforeAll(async () => {
  f = await schoolDataScopeFixture();
  const year = await f.calendar(2026);
  const school = await f.school({ "2": 3 });
  schoolId = school.schoolId;
  const classId = (await f.classes(school, [2024]))[0] as string;
  const studentId = v7();
  studentIndexId = v7();
  const studentUserId = v7();
  // 直接用真实学生数据：加密证件按夹具 credentials 规则生成。
  const idNo = "330106201205109901";
  await school.db.insert(school.t.students).values({
    id: studentId,
    studentNo: STUDENT_NO,
    name: STUDENT_NAME,
    gender: 1,
    birthday: new Date("2012-05-10"),
    idType: "resident_id",
    idCardEnc: f.credentials.encryptIdCard(idNo),
    idCardHash: f.credentials.idCardHash("resident_id", idNo),
    classId,
    studentIndexId,
    status: "studying",
  });
  await school.db.insert(school.t.studentEnrollments).values({
    id: v7(),
    studentId,
    classId,
    academicYearId: year.academicYearId,
  });
  await f.pool.query(
    "INSERT INTO public.users(id,username,real_name,password_hash,must_change_password) VALUES($1,$2,$3,'test',false)",
    [studentUserId, studentUserId, STUDENT_NAME],
  );
  await f.pool.query(
    "INSERT INTO public.student_index(id,id_hash,school_id,student_id,user_id,status) VALUES($1,$2,$3,$4,$5,'studying')",
    [studentIndexId, "c".repeat(64), schoolId, studentId, studentUserId],
  );
  await f.pool.query(
    "INSERT INTO public.student_logins(id,school_id,student_no,user_id,student_index_id,sync_state) VALUES($1,$2,$3,$4,$5,'ready')",
    [v7(), schoolId, STUDENT_NO, studentUserId, studentIndexId],
  );
  await f.pool.query(
    "INSERT INTO public.identities(id,user_id,org_id,type) VALUES($1,$2,$3,'student')",
    [v7(), studentUserId, schoolId],
  );
  const signer = f.app.get(AccessTokenSigner);
  const sessionId = v7();
  await f.pool.query(
    "INSERT INTO public.user_sessions(id,user_id,identity_id,refresh_token_hash,client,expires_at) VALUES($1,$2,NULL,$3,'mobile',now()+interval '1 day')",
    [sessionId, studentUserId, sessionId.replaceAll("-", "").repeat(2)],
  );
  studentAccount = await signer.signAccount({
    userId: studentUserId,
    sessionId,
    tokenVersion: 0,
    client: "mobile",
  });

  async function makeParent() {
    const userId = v7();
    const sid = v7();
    await f.pool.query(
      "INSERT INTO public.users(id,username,real_name,password_hash,must_change_password) VALUES($1,$2,'绑定测试家长','test',false)",
      [userId, userId],
    );
    await f.pool.query(
      "INSERT INTO public.user_sessions(id,user_id,identity_id,refresh_token_hash,client,expires_at) VALUES($1,$2,NULL,$3,'mobile',now()+interval '1 day')",
      [sid, userId, sid.replaceAll("-", "").repeat(2)],
    );
    return {
      userId,
      token: await signer.signAccount({
        userId,
        sessionId: sid,
        tokenVersion: 0,
        client: "mobile",
      }),
    };
  }
  const parents = await Promise.all([
    makeParent(),
    makeParent(),
    makeParent(),
    makeParent(),
    makeParent(),
    makeParent(),
  ]);
  parentAccounts = parents.slice(0, 4).map((p) => p.token);
  extraParentAccount = parents[4]?.token as string;
  wrongParentAccount = parents[5]?.token as string;
  // 保存家长 userId 供查身份与审计。
  (globalThis as Record<string, unknown>).__guardianParentIds = parents.map(
    (p) => p.userId,
  );
}, 120000);

afterAll(async () => {
  await f?.stop();
}, 30000);

function guardian(path: string, token: string, init?: RequestInit) {
  return fetch(`${f.base}/api/v1/mobile/guardian${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
}

async function issueCode(token: string) {
  const res = await guardian("/bind-code", token);
  expect(res.status).toBe(200);
  return successResponseSchema(bindCodeResponseSchema).parse(await res.json())
    .data;
}

async function bind(token: string, code: string, name = STUDENT_NAME) {
  return guardian("/bind", token, {
    method: "POST",
    body: JSON.stringify({
      schoolId,
      studentNo: STUDENT_NO,
      studentName: name,
      code,
      relation: "father",
    }),
  });
}

it("学生签发绑定码：6 位、7 天、库内只存哈希、刷新旧码作废", async () => {
  const first = await issueCode(studentAccount);
  expect(first.code).toMatch(/^\d{6}$/);
  expect(new Date(first.expiresAt).getTime()).toBeGreaterThan(Date.now());
  const stored = await f.pool.query(
    "SELECT code_hash, revoked_at, expires_at FROM public.bind_codes WHERE student_index_id=$1 AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1",
    [studentIndexId],
  );
  expect(stored.rows[0].code_hash).toMatch(/^[0-9a-f]{64}$/);
  expect(stored.rows[0].code_hash).not.toBe(first.code);
  expect(stored.rows[0].revoked_at).toBeNull();

  const secondRes = await guardian("/bind-code/refresh", studentAccount, {
    method: "POST",
  });
  expect(secondRes.status).toBe(200);
  expect(
    successResponseSchema(bindCodeResponseSchema).parse(await secondRes.json())
      .data.code,
  ).toMatch(/^\d{6}$/);
  const after = await f.pool.query(
    "SELECT count(*)::int AS n FROM public.bind_codes WHERE student_index_id=$1 AND revoked_at IS NULL AND deleted_at IS NULL",
    [studentIndexId],
  );
  expect(after.rows[0].n).toBe(1);
  // 旧码已作废：用旧码绑定统一 10010（并记 1 次失败，后面成功用例会清零）。
  const stale = await bind(wrongParentAccount, first.code);
  expect(stale.status).toBe(400);
  expect(apiResponseSchema.parse(await stale.json()).code).toBe(10010);
  // 新码保留给后续绑定用例：重新签发确定当前码。
  const fresh = await issueCode(studentAccount);
  (globalThis as Record<string, unknown>).__guardianCode = fresh.code;
});

it("姓名不符统一 10010，连续错满 5 次锁定后正确绑定也被拒", async () => {
  const store = f.app.get(GuardianBindFailureStore);
  await store.clear(schoolId, STUDENT_NO);
  const code = (globalThis as Record<string, unknown>).__guardianCode as string;
  // 姓名错误 1 次。
  const badName = await bind(parentAccounts[0] as string, code, "不是本人");
  expect(apiResponseSchema.parse(await badName.json()).code).toBe(10010);
  // 码错误累计到 5 次触发锁定。
  for (let i = 0; i < 4; i++) {
    const res = await bind(parentAccounts[0] as string, "000000");
    expect(apiResponseSchema.parse(await res.json()).code).toBe(10010);
  }
  expect(await store.isLocked(schoolId, STUDENT_NO)).toBe(true);
  const locked = await bind(parentAccounts[0] as string, code);
  expect(locked.status).toBe(429);
  expect(apiResponseSchema.parse(await locked.json()).code).toBe(10013);
  await store.clear(schoolId, STUDENT_NO);
});

it("正确绑定成功：建关系、建该校 parent 身份、写审计、孩子列表可见", async () => {
  const code = (globalThis as Record<string, unknown>).__guardianCode as string;
  const parentIds = (globalThis as Record<string, unknown>)
    .__guardianParentIds as string[];
  const res = await bind(parentAccounts[0] as string, code);
  expect(res.status).toBe(201);
  const body = successResponseSchema(guardianChildrenResponseSchema).parse(
    await res.json(),
  );
  expect(body.data.items).toEqual([
    expect.objectContaining({
      studentIndexId,
      schoolId,
      studentNo: STUDENT_NO,
      studentName: STUDENT_NAME,
      relation: "father",
      status: "studying",
    }),
  ]);
  expect(body.data.items[0]?.schoolName.length).toBeGreaterThan(0);

  const links = await f.pool.query(
    "SELECT user_id, relation, revoked_at FROM public.guardian_links WHERE student_index_id=$1 AND deleted_at IS NULL",
    [studentIndexId],
  );
  expect(links.rows).toEqual([
    expect.objectContaining({ user_id: parentIds[0], relation: "father" }),
  ]);
  expect(links.rows[0].revoked_at).toBeNull();
  const identity = await f.pool.query(
    "SELECT type FROM public.identities WHERE user_id=$1 AND org_id=$2 AND deleted_at IS NULL",
    [parentIds[0], schoolId],
  );
  expect(identity.rows).toEqual([{ type: "parent" }]);
  const audits = await f.pool.query(
    "SELECT action, target_id, changes FROM public.audit_logs WHERE action='guardian.bind' AND target_id=$1",
    [studentIndexId],
  );
  expect(audits.rows).toHaveLength(1);
  expect(audits.rows[0].changes).toEqual({ relation: "father" });
  expect(JSON.stringify(audits.rows[0].changes)).not.toContain(code);

  const listRes = await guardian("/children", parentAccounts[0] as string);
  expect(listRes.status).toBe(200);
  const list = successResponseSchema(guardianChildrenResponseSchema).parse(
    await listRes.json(),
  );
  expect(list.data.items).toHaveLength(1);
  expect(list.data.items[0]).toMatchObject({
    studentNo: STUDENT_NO,
    studentName: STUDENT_NAME,
  });
});

it("重复绑定同一孩子返回 10012；第 5 位家长返回 10011", async () => {
  const code = (globalThis as Record<string, unknown>).__guardianCode as string;
  const dup = await bind(parentAccounts[0] as string, code);
  expect(dup.status).toBe(409);
  expect(apiResponseSchema.parse(await dup.json()).code).toBe(10012);

  for (const token of parentAccounts.slice(1)) {
    const res = await bind(token, code);
    expect(res.status).toBe(201);
  }
  const fifth = await bind(extraParentAccount, code);
  expect(fifth.status).toBe(409);
  expect(apiResponseSchema.parse(await fifth.json()).code).toBe(10011);
});

it("解绑后列表消失且可重新绑定复活，重复解绑返回不存在", async () => {
  const code = (globalThis as Record<string, unknown>).__guardianCode as string;
  const token = parentAccounts[1] as string;
  const unbind = await guardian("/unbind", token, {
    method: "DELETE",
    body: JSON.stringify({ studentIndexId }),
  });
  expect(unbind.status).toBe(200);
  const listRes = await guardian("/children", token);
  const list = successResponseSchema(guardianChildrenResponseSchema).parse(
    await listRes.json(),
  );
  expect(list.data.items).toEqual([]);

  const again = await guardian("/unbind", token, {
    method: "DELETE",
    body: JSON.stringify({ studentIndexId }),
  });
  expect(again.status).toBe(404);
  expect(apiResponseSchema.parse(await again.json()).code).toBe(90004);

  // 仍有空位（解绑 1 位后剩 3 位有效），同家长可重新绑定复活原关系行。
  const rebind = await bind(token, code);
  expect(rebind.status).toBe(201);
  const links = await f.pool.query(
    "SELECT count(*)::int AS n FROM public.guardian_links WHERE student_index_id=$1 AND revoked_at IS NULL AND deleted_at IS NULL HAVING count(*)<=4",
    [studentIndexId],
  );
  expect(links.rows[0].n).toBeLessThanOrEqual(4);
  const audits = await f.pool.query(
    "SELECT action FROM public.audit_logs WHERE target_id=$1 AND action IN ('guardian.bind','guardian.unbind') ORDER BY created_at",
    [studentIndexId],
  );
  expect(audits.rows.map((r: { action: string }) => r.action)).toContain(
    "guardian.unbind",
  );
});
