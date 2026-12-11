import {
  studentMutationResultSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { eq, sql } from "drizzle-orm";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it } from "vitest";
import { DataSourceRegistry } from "../../src/database/registry.js";
import { TenantService } from "../../src/infra/tenant/index.js";
import {
  createOutboxServices,
  type OutboxTransaction,
} from "../../src/modules/foundation/outbox/index.js";
import { MobileLoginSyncConsumer } from "../../src/modules/platform/mobile/mobile-login-sync-consumer.service.js";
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
) {
  const res = await f.request(
    `/schools/${schoolId}/students?${cal}`,
    "POST",
    {
      studentNo,
      name: "移动端测试学生",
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

it("移动端三表约束与改学号同事务同步、事件落库完整生效", async () => {
  const year = await f.calendar(2026);
  const school = await f.school({ "2": 3 });
  const schoolId = school.schoolId;
  const admin = await f.actor(schoolId);
  await f.role(admin.identityId, schoolId, "all", "manage");
  const cal = `academicYearId=${year.academicYearId}&semesterId=${year.semesterId}`;
  const classId = (await f.classes(school, [2024]))[0] as string;

  const created = await createStudent(
    admin.token,
    schoolId,
    cal,
    classId,
    "MOB2026001",
    "330106201205109901",
  );
  const [studentRow] = await school.db
    .select({ studentIndexId: school.t.students.studentIndexId })
    .from(school.t.students)
    .where(eq(school.t.students.id, created.id));
  const studentIndexId = studentRow?.studentIndexId as string;
  expect(studentIndexId).toBeTruthy();

  // 学生账号（模拟 T-207 生成后回填 user_id）：建一个真实 users 行并回填索引。
  const studentUserId = v7();
  await f.pool.query(
    "INSERT INTO public.users(id,username,real_name,password_hash,must_change_password) VALUES($1,$2,'移动端测试学生','test',false)",
    [studentUserId, studentUserId],
  );
  await f.pool.query("UPDATE public.student_index SET user_id=$1 WHERE id=$2", [
    studentUserId,
    studentIndexId,
  ]);

  // 三表唯一与格式约束：先插一条合法映射，再验证重复学号被唯一索引拒绝。
  await f.pool.query(
    "INSERT INTO public.student_logins(id,school_id,student_no,user_id,student_index_id,sync_state) VALUES($1,$2,$3,$4,$5,'ready')",
    [v7(), schoolId, "MOB2026001", studentUserId, studentIndexId],
  );
  await expect(
    f.pool.query(
      "INSERT INTO public.student_logins(id,school_id,student_no,user_id,student_index_id,sync_state) VALUES($1,$2,$3,$4,$5,'ready')",
      [v7(), schoolId, "MOB2026001", studentUserId, studentIndexId],
    ),
  ).rejects.toThrow();
  // 绑定码只存哈希：非法哈希被 CHECK 拒绝。
  await expect(
    f.pool.query(
      "INSERT INTO public.bind_codes(id,student_index_id,code_hash,expires_at) VALUES($1,$2,'not-a-hash',now()+interval '7 days')",
      [v7(), studentIndexId],
    ),
  ).rejects.toThrow();
  // 监护关系同一家长与学生重复绑定被唯一索引拒绝。
  const parentUserId = v7();
  await f.pool.query(
    "INSERT INTO public.users(id,username,real_name,password_hash,must_change_password) VALUES($1,$2,'测试家长','test',false)",
    [parentUserId, parentUserId],
  );
  await f.pool.query(
    "INSERT INTO public.guardian_links(id,user_id,student_index_id,relation) VALUES($1,$2,$3,'father')",
    [v7(), parentUserId, studentIndexId],
  );
  await expect(
    f.pool.query(
      "INSERT INTO public.guardian_links(id,user_id,student_index_id,relation) VALUES($1,$2,$3,'mother')",
      [v7(), parentUserId, studentIndexId],
    ),
  ).rejects.toThrow();

  // 改学号：同事务映射更新 + outbox 事件落库（事件不含学号明文）。
  const patch = await f.request(
    `/schools/${schoolId}/students/${created.id}?${cal}`,
    "PATCH",
    { version: created.version, studentNo: "MOB2026009" },
    admin.token,
    v7(),
  );
  expect(patch.status).toBe(200);
  const patched = successResponseSchema(studentMutationResultSchema).parse(
    await patch.json(),
  ).data;
  expect(patched.version).toBe(created.version + 1);

  const loginRows = await f.pool.query(
    "SELECT student_no, sync_state, deleted_at FROM public.student_logins WHERE student_index_id=$1 AND deleted_at IS NULL",
    [studentIndexId],
  );
  expect(loginRows.rows).toEqual([
    expect.objectContaining({ student_no: "MOB2026009", sync_state: "ready" }),
  ]);
  const events = await f.pool.query(
    "SELECT topic, school_id, payload FROM public.outbox_events WHERE topic='school.student.no_changed' AND payload::text LIKE $1",
    [`%${studentIndexId}%`],
  );
  expect(events.rowCount).toBe(1);
  expect(JSON.stringify(events.rows[0].payload)).not.toContain("MOB2026009");
  expect(events.rows[0].payload).toEqual(
    expect.objectContaining({
      recordId: studentIndexId,
      version: patched.version,
    }),
  );

  // 不改学号的普通修改不再发事件。
  const patchName = await f.request(
    `/schools/${schoolId}/students/${created.id}?${cal}`,
    "PATCH",
    { version: patched.version, name: "改名不改学号" },
    admin.token,
    v7(),
  );
  expect(patchName.status).toBe(200);
  const afterName = await f.pool.query(
    "SELECT count(*)::int AS n FROM public.outbox_events WHERE topic='school.student.no_changed' AND payload::text LIKE $1",
    [`%${studentIndexId}%`],
  );
  expect(afterName.rows[0].n).toBe(1);
});

it("远程数据源事件经消费者按索引现查同步到平台映射", async () => {
  const sources = f.app.get(DataSourceRegistry);
  const tenants = f.app.get(TenantService);
  const outbox = createOutboxServices(sources);
  const consumer = new MobileLoginSyncConsumer(tenants, sources.get().db);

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
    "RM2027001",
    "330106201301019902",
  );
  const [student] = await school.db
    .select({ studentIndexId: school.t.students.studentIndexId })
    .from(school.t.students)
    .where(eq(school.t.students.id, created.id));
  const studentIndexId = student?.studentIndexId as string;
  expect(studentIndexId).toBeTruthy();
  const studentUserId = v7();
  await f.pool.query(
    "INSERT INTO public.users(id,username,real_name,password_hash,must_change_password) VALUES($1,$2,'远程测试学生','test',false)",
    [studentUserId, studentUserId],
  );
  await f.pool.query("UPDATE public.student_index SET user_id=$1 WHERE id=$2", [
    studentUserId,
    studentIndexId,
  ]);

  // 在学校库事务内改学号并发事件（模拟独立数据源两阶段第一阶段）。
  await school.db.transaction(async (tx) => {
    await tx.execute(
      sql`UPDATE ${school.t.students} SET student_no='RM2027008', version=version+1 WHERE id=${created.id}`,
    );
    await outbox.writer.append(
      tx as unknown as OutboxTransaction,
      {
        topic: "school.student.no_changed",
        schoolId,
        payload: { recordId: studentIndexId, version: created.version + 1 },
      },
      admin.userId,
    );
  });
  const [event] = (
    await sources
      .get()
      .pool.query(
        "SELECT * FROM public.outbox_events WHERE topic='school.student.no_changed' AND payload::text LIKE $1 ORDER BY created_at DESC LIMIT 1",
        [`%${studentIndexId}%`],
      )
  ).rows;
  expect(event).toBeTruthy();

  const result = await outbox.consumer.consume(
    "default",
    "mobile.student-login-sync",
    "school.student.no_changed",
    { datasource: "default", eventId: event.id },
    (tx, ev) => consumer.handle(tx, ev),
  );
  expect(result.duplicate).toBe(false);
  const rows = await f.pool.query(
    "SELECT school_id, student_no, sync_state FROM public.student_logins WHERE student_index_id=$1 AND deleted_at IS NULL",
    [studentIndexId],
  );
  expect(rows.rows).toEqual([
    expect.objectContaining({
      school_id: schoolId,
      student_no: "RM2027008",
      sync_state: "ready",
    }),
  ]);

  // 重复消费不重复建映射（outbox_consumptions 回执幂等）。
  const again = await outbox.consumer.consume(
    "default",
    "mobile.student-login-sync",
    "school.student.no_changed",
    { datasource: "default", eventId: event.id },
    (tx, ev) => consumer.handle(tx, ev),
  );
  expect(again.duplicate).toBe(true);
  const count = await f.pool.query(
    "SELECT count(*)::int AS n FROM public.student_logins WHERE student_index_id=$1 AND deleted_at IS NULL",
    [studentIndexId],
  );
  expect(count.rows[0].n).toBe(1);
});
