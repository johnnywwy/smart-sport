import {
  apiResponseSchema,
  assignmentListSchema,
  batchSetAssignmentsResultSchema,
  copyAssignmentsResultSchema,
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

const calendarQuery = (term: { academicYearId: string; semesterId: string }) =>
  new URLSearchParams({
    academicYearId: term.academicYearId,
    semesterId: term.semesterId,
  }).toString();

it("批量设置任课支持增删改、单班主任替换、范围隔离及权限校验", async () => {
  const school = await f.school({ "2": 3 });
  const term = await f.calendar(2026);
  const admin = await f.actor(school.schoolId);
  const adminRole = await f.role(
    admin.identityId,
    school.schoolId,
    "all",
    "manage",
  );
  await f.pool.query(
    "UPDATE public.role_grants SET level='manage' WHERE role_id=$1 AND app_code='school' AND feature_code='teacher'",
    [adminRole],
  );

  const class24 = v7();
  const class25 = v7();
  const teachingId = v7();
  await school.db.insert(school.t.classes).values([
    { id: class24, stage: 2, entryYear: 2024, classNo: 1 },
    { id: class25, stage: 2, entryYear: 2025, classNo: 1 },
  ]);
  await school.db.insert(school.t.teachingClasses).values({
    id: teachingId,
    academicYearId: term.academicYearId,
    semesterId: term.semesterId,
    name: "初三篮球选修",
  });

  const t1Id = v7();
  const t2Id = v7();
  await school.db.insert(school.t.teacherProfiles).values([
    {
      id: t1Id,
      identityId: admin.identityId,
      userId: admin.userId,
      name: "王老师",
      gender: 1,
    },
    {
      id: t2Id,
      identityId: (await f.actor(school.schoolId)).identityId,
      userId: (await f.actor(school.schoolId)).userId,
      name: "李老师",
      gender: 2,
    },
  ]);

  const query = calendarQuery(term);
  // 先把 t1 设为 class24 班主任及教学班任课
  const res1 = await f.request(
    `/schools/${school.schoolId}/assignments?${query}`,
    "PUT",
    {
      teacherId: t1Id,
      items: [
        { classKind: "admin", classId: class24, subject: "pe", isHead: true },
        {
          classKind: "teaching",
          classId: teachingId,
          subject: "pe",
          isHead: false,
        },
      ],
    },
    admin.token,
    v7(),
  );
  const res1Json = await res1.json();
  expect(res1.status, JSON.stringify(res1Json)).toBe(200);
  const r1 = successResponseSchema(batchSetAssignmentsResultSchema).parse(
    res1Json,
  ).data;
  expect(r1).toEqual({
    teacherId: t1Id,
    createdCount: 2,
    updatedCount: 0,
    deletedCount: 0,
  });

  // 将 t2 也设为 class24 班主任，应自动清除 t1 在 class24 的班主任标记
  const res2 = await f.request(
    `/schools/${school.schoolId}/assignments?${query}`,
    "PUT",
    {
      teacherId: t2Id,
      items: [
        { classKind: "admin", classId: class24, subject: "pe", isHead: true },
      ],
    },
    admin.token,
    v7(),
  );
  expect(res2.status).toBe(200);

  const listRes = await f.request(
    `/schools/${school.schoolId}/assignments?${query}&page=1&pageSize=20`,
    "GET",
    undefined,
    admin.token,
  );
  const list = successResponseSchema(assignmentListSchema).parse(
    await listRes.json(),
  ).data.items;
  const t1Admin = list.find(
    (row) => row.teacherId === t1Id && row.classId === class24,
  );
  const t2Admin = list.find(
    (row) => row.teacherId === t2Id && row.classId === class24,
  );
  expect(t1Admin?.isHead).toBe(false);
  expect(t2Admin?.isHead).toBe(true);

  // 有限年级管理员（仅 2025 级）只能修改 2025 级任课，不能越权删除 2024 级任课
  const gradeLead = await f.actor(school.schoolId);
  const leadRole = await f.role(
    gradeLead.identityId,
    school.schoolId,
    "dept",
    "manage",
  );
  await f.pool.query(
    "UPDATE public.role_grants SET level='manage' WHERE role_id=$1 AND app_code='school' AND feature_code='teacher'",
    [leadRole],
  );
  const dept = await f.department(school.schoolId);
  await f.assign(gradeLead.identityId, dept.id);
  await f.responsibility(dept.id, "grade", "22");

  const outOfScope = await f.request(
    `/schools/${school.schoolId}/assignments?${query}`,
    "PUT",
    {
      teacherId: t1Id,
      items: [
        { classKind: "admin", classId: class24, subject: "pe", isHead: false },
      ],
    },
    gradeLead.token,
    v7(),
  );
  expect(outOfScope.status).toBe(404);

  const inScope = await f.request(
    `/schools/${school.schoolId}/assignments?${query}`,
    "PUT",
    {
      teacherId: t1Id,
      items: [
        { classKind: "admin", classId: class25, subject: "pe", isHead: true },
      ],
    },
    gradeLead.token,
    v7(),
  );
  expect(inScope.status).toBe(200);

  // 确认 t1 原先的 2024 级与教学班任课仍在（未被年级组长越权清除）
  const afterLead = await f.request(
    `/schools/${school.schoolId}/assignments?${query}&teacherId=${t1Id}&page=1&pageSize=20`,
    "GET",
    undefined,
    admin.token,
  );
  const afterItems = successResponseSchema(assignmentListSchema).parse(
    await afterLead.json(),
  ).data.items;
  expect(afterItems.some((row) => row.classId === class24)).toBe(true);
  expect(afterItems.some((row) => row.classId === class25)).toBe(true);

  // 只读角色返回 403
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
    `/schools/${school.schoolId}/assignments?${query}`,
    "PUT",
    { teacherId: t1Id, items: [] },
    reader.token,
    v7(),
  );
  expect(forbidden.status).toBe(403);
});

it("复制上学年任课跳过已毕业班级与停用教师，保持班主任唯一且幂等", async () => {
  const school = await f.school({ "2": 3 });
  const term2027 = await f.calendar(2027);
  const term2028 = await f.calendar(2028);
  const admin = await f.actor(school.schoolId);
  const adminRole = await f.role(
    admin.identityId,
    school.schoolId,
    "all",
    "manage",
  );
  await f.pool.query(
    "UPDATE public.role_grants SET level='manage' WHERE role_id=$1 AND app_code='school' AND feature_code='teacher'",
    [adminRole],
  );

  const graduatedClass = v7(); // 2025 级在 2028 学年已毕业
  const activeClass = v7(); // 2026 级在 2028 学年为初三
  await school.db.insert(school.t.classes).values([
    { id: graduatedClass, stage: 2, entryYear: 2025, classNo: 1 },
    { id: activeClass, stage: 2, entryYear: 2026, classNo: 2 },
  ]);

  const activeTeacher = v7();
  const deletedTeacher = v7();
  await school.db.insert(school.t.teacherProfiles).values([
    {
      id: activeTeacher,
      identityId: admin.identityId,
      userId: admin.userId,
      name: "在职教师",
      gender: 1,
    },
    {
      id: deletedTeacher,
      identityId: (await f.actor(school.schoolId)).identityId,
      userId: (await f.actor(school.schoolId)).userId,
      name: "已停用教师",
      gender: 2,
      deletedAt: new Date(),
    },
  ]);

  await school.db.insert(school.t.teacherAssignments).values([
    {
      id: v7(),
      teacherProfileId: activeTeacher,
      classKind: "admin",
      classId: graduatedClass,
      academicYearId: term2027.academicYearId,
      semesterId: null,
      subject: "pe",
      isHead: true,
    },
    {
      id: v7(),
      teacherProfileId: activeTeacher,
      classKind: "admin",
      classId: activeClass,
      academicYearId: term2027.academicYearId,
      semesterId: null,
      subject: "pe",
      isHead: true,
    },
    {
      id: v7(),
      teacherProfileId: deletedTeacher,
      classKind: "admin",
      classId: activeClass,
      academicYearId: term2027.academicYearId,
      semesterId: null,
      subject: "pe",
      isHead: false,
    },
  ]);

  const copyRes = await f.request(
    `/schools/${school.schoolId}/assignments/copy-from-last-year?${calendarQuery(term2028)}`,
    "POST",
    { mode: "skip_existing" },
    admin.token,
    v7(),
  );
  const copyJson = await copyRes.json();
  expect(copyRes.status, JSON.stringify(copyJson)).toBe(201);
  const copyData = successResponseSchema(copyAssignmentsResultSchema).parse(
    copyJson,
  ).data;
  expect(copyData).toEqual({
    sourceAcademicYearId: term2027.academicYearId,
    targetAcademicYearId: term2028.academicYearId,
    copiedCount: 1,
    skippedCount: 0,
  });

  // 再次 skip_existing 应跳过已有
  const copyAgain = await f.request(
    `/schools/${school.schoolId}/assignments/copy-from-last-year?${calendarQuery(term2028)}`,
    "POST",
    { mode: "skip_existing" },
    admin.token,
    v7(),
  );
  expect(copyAgain.status).toBe(201);
  expect(
    successResponseSchema(copyAssignmentsResultSchema).parse(
      await copyAgain.json(),
    ).data,
  ).toEqual({
    sourceAcademicYearId: term2027.academicYearId,
    targetAcademicYearId: term2028.academicYearId,
    copiedCount: 0,
    skippedCount: 1,
  });

  // 无上一学年时返回 404
  const term2020 = await f.calendar(2020);
  const noPrev = await f.request(
    `/schools/${school.schoolId}/assignments/copy-from-last-year?${calendarQuery(term2020)}`,
    "POST",
    {},
    admin.token,
    v7(),
  );
  expect(noPrev.status).toBe(404);
  expect(apiResponseSchema.parse(await noPrev.json()).code).toBe(90004);
});
