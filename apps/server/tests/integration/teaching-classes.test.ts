import {
  apiResponseSchema,
  setTeachingClassStudentsResultSchema,
  successResponseSchema,
  teachingClassCapabilitiesSchema,
  teachingClassListSchema,
  teachingClassMutationResultSchema,
  teachingClassStudentCandidateListSchema,
  teachingClassStudentListSchema,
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

it("教学班增删改、乐观锁、选修学生名单校验与在读删除拦截", async () => {
  const school = await f.school({ "2": 3 });
  const term = await f.calendar(2026);
  const otherTerm = await f.calendar(2025);
  const admin = await f.actor(school.schoolId);
  await f.role(admin.identityId, school.schoolId, "all", "manage");

  const query = calendarQuery(term);
  const capRes = await f.request(
    `/schools/${school.schoolId}/teaching-classes/options?${query}`,
    "GET",
    undefined,
    admin.token,
  );
  expect(capRes.status).toBe(200);
  expect(
    successResponseSchema(teachingClassCapabilitiesSchema).parse(
      await capRes.json(),
    ).data,
  ).toEqual({ canCreate: true });

  const createRes = await f.request(
    `/schools/${school.schoolId}/teaching-classes?${query}`,
    "POST",
    { name: "初三篮球选修", sportItemCode: "basketball" },
    admin.token,
    v7(),
  );
  expect(createRes.status).toBe(201);
  const created = successResponseSchema(
    teachingClassMutationResultSchema,
  ).parse(await createRes.json()).data;
  expect(created.version).toBe(0);

  // 新建在读学生与非在读学生
  const adminClassId = v7();
  await school.db.insert(school.t.classes).values({
    id: adminClassId,
    stage: 2,
    entryYear: 2024,
    classNo: 1,
  });
  const studyingId = v7();
  const graduatedStudentId = v7();
  await school.db.insert(school.t.students).values([
    {
      id: studyingId,
      studentNo: "2026001",
      name: "张同学",
      gender: 1,
      birthday: new Date("2012-05-01"),
      idType: "id_card",
      idCardEnc: "enc",
      idCardHash: "a".repeat(64),
      classId: adminClassId,
      studentIndexId: v7(),
      status: "studying",
    },
    {
      id: graduatedStudentId,
      studentNo: "2026002",
      name: "李同学",
      gender: 2,
      birthday: new Date("2010-05-01"),
      idType: "id_card",
      idCardEnc: "enc",
      idCardHash: "b".repeat(64),
      classId: adminClassId,
      studentIndexId: v7(),
      status: "graduated",
    },
  ]);

  // 候选学生只返回在读学生
  const candidatesRes = await f.request(
    `/schools/${school.schoolId}/teaching-classes/student-candidates?${query}&page=1&pageSize=20`,
    "GET",
    undefined,
    admin.token,
  );
  expect(candidatesRes.status).toBe(200);
  const candidates = successResponseSchema(
    teachingClassStudentCandidateListSchema,
  ).parse(await candidatesRes.json()).data;
  expect(candidates.items.map((item) => item.id)).toEqual([studyingId]);

  // 加入非在读学生返回 20104
  const invalidStudent = await f.request(
    `/schools/${school.schoolId}/teaching-classes/${created.id}/students?${query}`,
    "PUT",
    { version: 0, studentIds: [graduatedStudentId] },
    admin.token,
    v7(),
  );
  expect(invalidStudent.status).toBe(400);
  expect(apiResponseSchema.parse(await invalidStudent.json()).code).toBe(20104);

  // 加入在读学生成功，版本递增
  const setStudentsRes = await f.request(
    `/schools/${school.schoolId}/teaching-classes/${created.id}/students?${query}`,
    "PUT",
    { version: 0, studentIds: [studyingId] },
    admin.token,
    v7(),
  );
  expect(setStudentsRes.status).toBe(200);
  expect(
    successResponseSchema(setTeachingClassStudentsResultSchema).parse(
      await setStudentsRes.json(),
    ).data,
  ).toEqual({
    id: created.id,
    version: 1,
    addedCount: 1,
    removedCount: 0,
    studentCount: 1,
  });

  const rosterRes = await f.request(
    `/schools/${school.schoolId}/teaching-classes/${created.id}/students?${query}`,
    "GET",
    undefined,
    admin.token,
  );
  expect(rosterRes.status).toBe(200);
  expect(
    successResponseSchema(teachingClassStudentListSchema).parse(
      await rosterRes.json(),
    ).data.items[0]?.id,
  ).toBe(studyingId);

  // 仍有在读学生时不能删除，返回 20102
  const blockedDelete = await f.request(
    `/schools/${school.schoolId}/teaching-classes/${created.id}?${query}`,
    "DELETE",
    { version: 1 },
    admin.token,
  );
  expect(blockedDelete.status).toBe(409);
  expect(apiResponseSchema.parse(await blockedDelete.json()).code).toBe(20102);

  // 过期版本更新返回 90002
  const conflict = await f.request(
    `/schools/${school.schoolId}/teaching-classes/${created.id}?${query}`,
    "PATCH",
    { version: 0, name: "过期修改" },
    admin.token,
    v7(),
  );
  expect(conflict.status).toBe(409);
  expect(apiResponseSchema.parse(await conflict.json()).code).toBe(90002);

  // 修改成功
  const patchRes = await f.request(
    `/schools/${school.schoolId}/teaching-classes/${created.id}?${query}`,
    "PATCH",
    { version: 1, name: "初三篮球提高班", status: 0 },
    admin.token,
    v7(),
  );
  expect(patchRes.status).toBe(200);

  // 其他学期看不到本学期教学班
  const otherTermList = await f.request(
    `/schools/${school.schoolId}/teaching-classes?${calendarQuery(otherTerm)}&page=1&pageSize=20`,
    "GET",
    undefined,
    admin.token,
  );
  expect(
    successResponseSchema(teachingClassListSchema).parse(
      await otherTermList.json(),
    ).data.total,
  ).toBe(0);

  // 清空学生后可软删除
  const clearRes = await f.request(
    `/schools/${school.schoolId}/teaching-classes/${created.id}/students?${query}`,
    "PUT",
    { version: 2, studentIds: [] },
    admin.token,
    v7(),
  );
  expect(clearRes.status).toBe(200);

  const deleteRes = await f.request(
    `/schools/${school.schoolId}/teaching-classes/${created.id}?${query}`,
    "DELETE",
    { version: 3 },
    admin.token,
  );
  expect(deleteRes.status).toBe(200);
});

it("教学班按任课数据范围过滤，只读角色403，跨校404", async () => {
  const school = await f.school({ "2": 3 });
  const otherSchool = await f.school({ "2": 3 });
  const term = await f.calendar(2027);
  const query = calendarQuery(term);

  const visibleId = v7();
  const hiddenId = v7();
  await school.db.insert(school.t.teachingClasses).values([
    {
      id: visibleId,
      academicYearId: term.academicYearId,
      semesterId: term.semesterId,
      name: "任教足球班",
    },
    {
      id: hiddenId,
      academicYearId: term.academicYearId,
      semesterId: term.semesterId,
      name: "未任教排球班",
    },
  ]);

  const teacher = await f.actor(school.schoolId, "teacher");
  await f.role(
    teacher.identityId,
    school.schoolId,
    "personal",
    "view",
    "teacher",
  );
  const profileId = v7();
  await school.db.insert(school.t.teacherProfiles).values({
    id: profileId,
    identityId: teacher.identityId,
    userId: teacher.userId,
    name: "体育老师",
    gender: 1,
  });
  await school.db.insert(school.t.teacherAssignments).values({
    id: v7(),
    teacherProfileId: profileId,
    classKind: "teaching",
    classId: visibleId,
    academicYearId: term.academicYearId,
    semesterId: term.semesterId,
    subject: "pe",
    isHead: false,
  });

  const listRes = await f.request(
    `/schools/${school.schoolId}/teaching-classes?${query}&page=1&pageSize=20`,
    "GET",
    undefined,
    teacher.token,
  );
  expect(listRes.status).toBe(200);
  const listed = successResponseSchema(teachingClassListSchema).parse(
    await listRes.json(),
  ).data;
  expect(listed.items.map((item) => item.id)).toEqual([visibleId]);
  expect(listed.items[0]?.allowedActions).toEqual([]);

  const readHidden = await f.request(
    `/schools/${school.schoolId}/teaching-classes/${hiddenId}?${query}`,
    "GET",
    undefined,
    teacher.token,
  );
  expect(readHidden.status).toBe(404);

  const createForbidden = await f.request(
    `/schools/${school.schoolId}/teaching-classes?${query}`,
    "POST",
    { name: "无权限新建" },
    teacher.token,
    v7(),
  );
  expect(createForbidden.status).toBe(403);

  const crossSchool = await f.request(
    `/schools/${otherSchool.schoolId}/teaching-classes?${query}&page=1&pageSize=20`,
    "GET",
    undefined,
    teacher.token,
  );
  expect(crossSchool.status).toBe(404);
});

it("回收站列出已删教学班，恢复成功、版本冲突与重复恢复被拒，过期行不可恢复", async () => {
  const school = await f.school({ "2": 3 });
  const term = await f.calendar(2024);
  const query = calendarQuery(term);
  const admin = await f.actor(school.schoolId);
  await f.role(admin.identityId, school.schoolId, "all", "manage");
  const createRes = await f.request(
    `/schools/${school.schoolId}/teaching-classes?${query}`,
    "POST",
    { name: `回收选修-${v7().slice(0, 8)}`, sportItemCode: "yoga" },
    admin.token,
    v7(),
  );
  expect(createRes.status).toBe(201);
  const created = successResponseSchema(
    teachingClassMutationResultSchema,
  ).parse(await createRes.json()).data;
  const deleteRes = await f.request(
    `/schools/${school.schoolId}/teaching-classes/${created.id}?${query}`,
    "DELETE",
    { version: 0 },
    admin.token,
  );
  expect(deleteRes.status).toBe(200);
  const deleted = successResponseSchema(
    teachingClassMutationResultSchema,
  ).parse(await deleteRes.json()).data;
  const binRes = await f.request(
    `/schools/${school.schoolId}/teaching-classes?${query}&deleted=true`,
    "GET",
    undefined,
    admin.token,
  );
  expect(binRes.status).toBe(200);
  const bin = successResponseSchema(teachingClassListSchema).parse(
    await binRes.json(),
  ).data;
  expect(bin.items[0]).toMatchObject({
    id: created.id,
    allowedActions: ["restore"],
    deletedAt: expect.any(String),
    version: deleted.version,
  });
  const conflictRes = await f.request(
    `/schools/${school.schoolId}/teaching-classes/${created.id}/restore?${query}`,
    "POST",
    { version: deleted.version + 99 },
    admin.token,
  );
  expect(conflictRes.status).toBe(409);
  expect(await conflictRes.json()).toMatchObject({ code: 90002 });
  const restoreRes = await f.request(
    `/schools/${school.schoolId}/teaching-classes/${created.id}/restore?${query}`,
    "POST",
    { version: deleted.version },
    admin.token,
  );
  expect(restoreRes.status).toBe(200);
  const restored = successResponseSchema(
    teachingClassMutationResultSchema,
  ).parse(await restoreRes.json()).data;
  expect(restored.version).toBe(deleted.version + 1);
  const againRes = await f.request(
    `/schools/${school.schoolId}/teaching-classes/${created.id}/restore?${query}`,
    "POST",
    { version: restored.version },
    admin.token,
  );
  expect(againRes.status).toBe(404);
  expect(await againRes.json()).toMatchObject({ code: 90004 });
  const audits = (
    await f.pool.query(
      "SELECT action FROM public.audit_logs WHERE target_id=$1 ORDER BY created_at",
      [created.id],
    )
  ).rows.map((row: { action: string }) => row.action);
  expect(audits).toContain("teaching-class.restore");
  // 超过保留期：列表不展示，直调恢复按不存在处理。
  const del2 = await f.request(
    `/schools/${school.schoolId}/teaching-classes/${created.id}?${query}`,
    "DELETE",
    { version: restored.version },
    admin.token,
  );
  expect(del2.status).toBe(200);
  const deleted2 = successResponseSchema(
    teachingClassMutationResultSchema,
  ).parse(await del2.json()).data;
  await f.pool.query(
    `UPDATE school_${school.schoolId.toLowerCase().replaceAll("-", "")}.teaching_classes SET deleted_at = now() - interval '400 days' WHERE id = $1`,
    [created.id],
  );
  const staleBin = await f.request(
    `/schools/${school.schoolId}/teaching-classes?${query}&deleted=true`,
    "GET",
    undefined,
    admin.token,
  );
  expect(staleBin.status).toBe(200);
  expect(
    successResponseSchema(teachingClassListSchema).parse(await staleBin.json())
      .data.total,
  ).toBe(0);
  const staleRestore = await f.request(
    `/schools/${school.schoolId}/teaching-classes/${created.id}/restore?${query}`,
    "POST",
    { version: deleted2.version },
    admin.token,
  );
  expect(staleRestore.status).toBe(404);
  expect(await staleRestore.json()).toMatchObject({ code: 90004 });
});
