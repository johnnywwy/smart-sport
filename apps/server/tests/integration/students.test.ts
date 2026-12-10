import {
  apiResponseSchema,
  studentCapabilitiesSchema,
  studentListSchema,
  studentMutationResultSchema,
  studentSchema,
  studentSensitiveSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { eq } from "drizzle-orm";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it } from "vitest";
import { MemberCredentials } from "../../src/infra/crypto/member-credentials.js";
import { schoolDataScopeFixture } from "../helpers/school-data-scope.js";

let f: Awaited<ReturnType<typeof schoolDataScopeFixture>>;
beforeAll(async () => {
  f = await schoolDataScopeFixture();
}, 120000);
afterAll(async () => {
  await f?.stop();
}, 30000);

it("学生建档加密存储、脱敏展示、索引查重与升学复用、敏感信息审计及增删改乐观锁完整生效", async () => {
  const year = await f.calendar(2026);
  const schoolA = await f.school({ "2": 3 });
  const schoolB = await f.school({ "2": 3 });
  const adminA = await f.actor(schoolA.schoolId);
  const adminB = await f.actor(schoolB.schoolId);
  const viewerA = await f.actor(schoolA.schoolId);
  await f.role(adminA.identityId, schoolA.schoolId, "all", "manage");
  await f.role(adminB.identityId, schoolB.schoolId, "all", "manage");
  await f.role(viewerA.identityId, schoolA.schoolId, "all", "view");

  const cal = `academicYearId=${year.academicYearId}&semesterId=${year.semesterId}`;
  const classIdsA = await f.classes(schoolA, [2024, 2024]);
  const classA1 = classIdsA[0] as string;
  const classA2 = classIdsA[1] as string;
  const classB1 = (await f.classes(schoolB, [2024]))[0] as string;

  // 1. 操作能力与证件类型
  const capAdminRes = await f.request(
    `/schools/${schoolA.schoolId}/students/options?${cal}`,
    "GET",
    undefined,
    adminA.token,
  );
  expect(capAdminRes.status).toBe(200);
  const capAdmin = successResponseSchema(studentCapabilitiesSchema).parse(
    await capAdminRes.json(),
  ).data;
  expect(capAdmin.canCreate).toBe(true);
  expect(capAdmin.canViewSensitive).toBe(true);
  expect(capAdmin.documentTypes.some((d) => d.value === "resident_id")).toBe(
    true,
  );

  const capViewerRes = await f.request(
    `/schools/${schoolA.schoolId}/students/options?${cal}`,
    "GET",
    undefined,
    viewerA.token,
  );
  expect(capViewerRes.status).toBe(200);
  const capViewer = successResponseSchema(studentCapabilitiesSchema).parse(
    await capViewerRes.json(),
  ).data;
  expect(capViewer.canCreate).toBe(false);
  expect(capViewer.canViewSensitive).toBe(false);

  // 2. 新建学生：库内证件号为密文，列表与详情返回脱敏证件号
  const plainIdNo = "33010620120510123X";
  const createRes = await f.request(
    `/schools/${schoolA.schoolId}/students?${cal}`,
    "POST",
    {
      studentNo: "S2026001",
      name: "张小明",
      gender: 1,
      birthday: "2012-05-10T00:00:00.000Z",
      idType: "resident_id",
      idNo: plainIdNo,
      classId: classA1,
    },
    adminA.token,
    v7(),
  );
  const createBody = await createRes.json();
  expect(createRes.status, JSON.stringify(createBody)).toBe(201);
  const created = successResponseSchema(studentMutationResultSchema).parse(
    createBody,
  ).data;

  const [dbRow] = await schoolA.db
    .select({
      idCardEnc: schoolA.t.students.idCardEnc,
      idCardHash: schoolA.t.students.idCardHash,
      studentIndexId: schoolA.t.students.studentIndexId,
    })
    .from(schoolA.t.students)
    .where(eq(schoolA.t.students.id, created.id));
  expect(dbRow).toBeDefined();
  if (!dbRow) throw new Error("expected student row");
  expect(dbRow.idCardEnc).not.toContain(plainIdNo);
  expect(dbRow.idCardEnc.startsWith("v1:")).toBe(true);
  expect(dbRow.idCardHash).toBe(
    f.app.get(MemberCredentials).idCardHash("resident_id", plainIdNo),
  );

  const listRes = await f.request(
    `/schools/${schoolA.schoolId}/students?${cal}&page=1&pageSize=20&keyword=S2026001`,
    "GET",
    undefined,
    adminA.token,
  );
  expect(listRes.status).toBe(200);
  const list = successResponseSchema(studentListSchema).parse(
    await listRes.json(),
  ).data;
  expect(list.total).toBe(1);
  const firstItem = list.items[0];
  expect(firstItem?.maskedIdNo).toBe("330***********123X");
  expect(firstItem?.className).toBe("初三(1)班");
  expect(firstItem?.allowedActions).toEqual(["update", "delete"]);

  const detailRes = await f.request(
    `/schools/${schoolA.schoolId}/students/${created.id}?${cal}`,
    "GET",
    undefined,
    viewerA.token,
  );
  expect(detailRes.status).toBe(200);
  const detail = successResponseSchema(studentSchema).parse(
    await detailRes.json(),
  ).data;
  expect(detail.maskedIdNo).toBe("330***********123X");
  expect(detail.allowedActions).toEqual([]);

  // 3. 敏感信息查看：无权限 403，有权限返回明文并记审计
  const forbiddenSensitive = await f.request(
    `/schools/${schoolA.schoolId}/students/${created.id}/sensitive?${cal}`,
    "GET",
    undefined,
    viewerA.token,
  );
  expect(forbiddenSensitive.status).toBe(403);

  const sensitiveRes = await f.request(
    `/schools/${schoolA.schoolId}/students/${created.id}/sensitive?${cal}`,
    "GET",
    undefined,
    adminA.token,
  );
  expect(sensitiveRes.status).toBe(200);
  const sensitive = successResponseSchema(studentSensitiveSchema).parse(
    await sensitiveRes.json(),
  ).data;
  expect(sensitive.idNo).toBe(plainIdNo);

  const sensitiveAudits = await f.pool.query(
    `SELECT action, changes FROM public.audit_logs WHERE target_id = $1 AND action = 'student.sensitive.view'`,
    [created.id],
  );
  expect(sensitiveAudits.rowCount).toBe(1);
  expect(JSON.stringify(sensitiveAudits.rows[0].changes)).not.toContain(
    plainIdNo,
  );

  // 4. 重复学号与重复证件号拦截：本校在读 20103，他校在读 20201
  const dupNoRes = await f.request(
    `/schools/${schoolA.schoolId}/students?${cal}`,
    "POST",
    {
      studentNo: "S2026001",
      name: "另一人",
      gender: 2,
      birthday: "2012-06-01T00:00:00.000Z",
      idType: "resident_id",
      idNo: "330106201206019999",
      classId: classA1,
    },
    adminA.token,
    v7(),
  );
  expect(dupNoRes.status).toBe(409);
  expect(apiResponseSchema.parse(await dupNoRes.json()).code).toBe(20103);

  const sameSchoolDupId = await f.request(
    `/schools/${schoolA.schoolId}/students?${cal}`,
    "POST",
    {
      studentNo: "S2026002",
      name: "重复证件",
      gender: 1,
      birthday: "2012-05-10T00:00:00.000Z",
      idType: "resident_id",
      idNo: plainIdNo,
      classId: classA1,
    },
    adminA.token,
    v7(),
  );
  expect(sameSchoolDupId.status).toBe(409);
  expect(apiResponseSchema.parse(await sameSchoolDupId.json()).code).toBe(
    20103,
  );

  const otherSchoolDupId = await f.request(
    `/schools/${schoolB.schoolId}/students?${cal}`,
    "POST",
    {
      studentNo: "B2026001",
      name: "张小明",
      gender: 1,
      birthday: "2012-05-10T00:00:00.000Z",
      idType: "resident_id",
      idNo: plainIdNo,
      classId: classB1,
    },
    adminB.token,
    v7(),
  );
  expect(otherSchoolDupId.status).toBe(409);
  expect(apiResponseSchema.parse(await otherSchoolDupId.json()).code).toBe(
    20201,
  );

  // 5. 编辑学生（换班 + 改状态为毕业）与乐观锁校验，随后他校升学可复用同一 student_index
  const stalePatch = await f.request(
    `/schools/${schoolA.schoolId}/students/${created.id}?${cal}`,
    "PATCH",
    { version: created.version + 1, name: "过期修改" },
    adminA.token,
    v7(),
  );
  expect(stalePatch.status).toBe(409);
  expect(apiResponseSchema.parse(await stalePatch.json()).code).toBe(90002);

  const patchRes = await f.request(
    `/schools/${schoolA.schoolId}/students/${created.id}?${cal}`,
    "PATCH",
    {
      version: created.version,
      name: "张小明改",
      classId: classA2,
      status: "graduated",
    },
    adminA.token,
    v7(),
  );
  expect(patchRes.status).toBe(200);
  const patched = successResponseSchema(studentMutationResultSchema).parse(
    await patchRes.json(),
  ).data;
  expect(patched.version).toBe(created.version + 1);

  // 毕业后 B 校建档复用原索引记录
  const promoteRes = await f.request(
    `/schools/${schoolB.schoolId}/students?${cal}`,
    "POST",
    {
      studentNo: "B2026001",
      name: "张小明",
      gender: 1,
      birthday: "2012-05-10T00:00:00.000Z",
      idType: "resident_id",
      idNo: plainIdNo,
      classId: classB1,
    },
    adminB.token,
    v7(),
  );
  expect(promoteRes.status).toBe(201);
  const promoted = successResponseSchema(studentMutationResultSchema).parse(
    await promoteRes.json(),
  ).data;
  const [promotedRow] = await schoolB.db
    .select({ studentIndexId: schoolB.t.students.studentIndexId })
    .from(schoolB.t.students)
    .where(eq(schoolB.t.students.id, promoted.id));
  expect(promotedRow?.studentIndexId).toBe(dbRow.studentIndexId);

  for (const status of ["studying", "suspended"] as const) {
    const restore = await f.request(
      `/schools/${schoolA.schoolId}/students/${created.id}?${cal}`,
      "PATCH",
      { version: patched.version, status },
      adminA.token,
      v7(),
    );
    expect(restore.status).toBe(409);
    expect(apiResponseSchema.parse(await restore.json()).code).toBe(20201);
  }
  const historicalEdit = await f.request(
    `/schools/${schoolA.schoolId}/students/${created.id}?${cal}`,
    "PATCH",
    { version: patched.version, name: "旧校姓名更正" },
    adminA.token,
    v7(),
  );
  expect(historicalEdit.status).toBe(200);
  const oldDetail = await f.request(
    `/schools/${schoolA.schoolId}/students/${created.id}?${cal}`,
    "GET",
    undefined,
    adminA.token,
  );
  const oldStudent = successResponseSchema(studentSchema).parse(
    await oldDetail.json(),
  ).data;
  expect(oldStudent.status).toBe("graduated");
  expect(oldStudent.version).toBe(patched.version + 1);

  // 6. 删除学生：校验乐观锁，软删除学生、学籍与索引
  const delRes = await f.request(
    `/schools/${schoolB.schoolId}/students/${promoted.id}?${cal}`,
    "DELETE",
    { version: promoted.version },
    adminB.token,
  );
  expect(delRes.status).toBe(200);

  const afterDel = await f.request(
    `/schools/${schoolB.schoolId}/students/${promoted.id}?${cal}`,
    "GET",
    undefined,
    adminB.token,
  );
  expect(afterDel.status).toBe(404);
});

it("学生回收站恢复主行与查重索引，撞名冲突与过期行被拒", async () => {
  const year = await f.calendar(2023);
  const school = await f.school({ "2": 3 });
  const admin = await f.actor(school.schoolId);
  await f.role(admin.identityId, school.schoolId, "all", "manage");
  const cal = `academicYearId=${year.academicYearId}&semesterId=${year.semesterId}`;
  const classId = (await f.classes(school, [2022]))[0] as string;
  const idNo = "33010620130520234Y";
  const create = (studentNo: string) =>
    f.request(
      `/schools/${school.schoolId}/students?${cal}`,
      "POST",
      {
        studentNo,
        name: "回收生",
        gender: 2,
        birthday: "2013-05-20T00:00:00.000Z",
        idType: "resident_id",
        idNo,
        classId,
      },
      admin.token,
      v7(),
    );
  const first = await create("R2023001");
  expect(first.status).toBe(201);
  const created = successResponseSchema(studentMutationResultSchema).parse(
    await first.json(),
  ).data;
  const del1 = await f.request(
    `/schools/${school.schoolId}/students/${created.id}?${cal}`,
    "DELETE",
    { version: 0 },
    admin.token,
  );
  expect(del1.status).toBe(200);
  const deleted = successResponseSchema(studentMutationResultSchema).parse(
    await del1.json(),
  ).data;
  const bin = await f.request(
    `/schools/${school.schoolId}/students?${cal}&deleted=true`,
    "GET",
    undefined,
    admin.token,
  );
  expect(bin.status).toBe(200);
  const binData = successResponseSchema(studentListSchema).parse(
    await bin.json(),
  ).data;
  expect(binData.items[0]).toMatchObject({
    id: created.id,
    allowedActions: ["restore"],
    deletedAt: expect.any(String),
    version: deleted.version,
  });
  const conflict = await f.request(
    `/schools/${school.schoolId}/students/${created.id}/restore?${cal}`,
    "POST",
    { version: deleted.version + 99 },
    admin.token,
  );
  expect(conflict.status).toBe(409);
  expect(await conflict.json()).toMatchObject({ code: 90002 });
  const ok = await f.request(
    `/schools/${school.schoolId}/students/${created.id}/restore?${cal}`,
    "POST",
    { version: deleted.version },
    admin.token,
  );
  expect(ok.status).toBe(200);
  const restored = successResponseSchema(studentMutationResultSchema).parse(
    await ok.json(),
  ).data;
  expect(restored.version).toBe(deleted.version + 1);
  const visible = await f.request(
    `/schools/${school.schoolId}/students/${created.id}?${cal}`,
    "GET",
    undefined,
    admin.token,
  );
  expect(visible.status).toBe(200);
  const again = await f.request(
    `/schools/${school.schoolId}/students/${created.id}/restore?${cal}`,
    "POST",
    { version: restored.version },
    admin.token,
  );
  expect(again.status).toBe(404);
  // 撞名：删后再建同证件学生，恢复旧行应冲突。
  const del2 = await f.request(
    `/schools/${school.schoolId}/students/${created.id}?${cal}`,
    "DELETE",
    { version: restored.version },
    admin.token,
  );
  expect(del2.status).toBe(200);
  const deleted2 = successResponseSchema(studentMutationResultSchema).parse(
    await del2.json(),
  ).data;
  const second = await create("R2023001");
  expect(second.status).toBe(201);
  const clash = await f.request(
    `/schools/${school.schoolId}/students/${created.id}/restore?${cal}`,
    "POST",
    { version: deleted2.version },
    admin.token,
  );
  expect(clash.status).toBe(409);
  expect(await clash.json()).toMatchObject({ code: 20103 });
  const audits = (
    await f.pool.query(
      "SELECT action FROM public.audit_logs WHERE target_id=$1 ORDER BY created_at",
      [created.id],
    )
  ).rows.map((row: { action: string }) => row.action);
  expect(audits).toContain("student.restore");
  // 超过保留期：列表不展示，直调恢复按不存在处理。
  await f.pool.query(
    `UPDATE school_${school.schoolId.toLowerCase().replaceAll("-", "")}.students SET deleted_at = now() - interval '400 days' WHERE id = $1`,
    [created.id],
  );
  const staleBin = await f.request(
    `/schools/${school.schoolId}/students?${cal}&deleted=true`,
    "GET",
    undefined,
    admin.token,
  );
  expect(staleBin.status).toBe(200);
  expect(
    successResponseSchema(studentListSchema).parse(await staleBin.json()).data
      .total,
  ).toBe(0);
  const stale = await f.request(
    `/schools/${school.schoolId}/students/${created.id}/restore?${cal}`,
    "POST",
    { version: deleted2.version },
    admin.token,
  );
  expect(stale.status).toBe(404);
  expect(await stale.json()).toMatchObject({ code: 90004 });
});

it("年级组长与体育教师的学生列表与详情严格遵循数据范围隔离", async () => {
  const year = await f.calendar(2027);
  const school = await f.school({ "2": 3 });
  const admin = await f.actor(school.schoolId);
  const gradeLeader = await f.actor(school.schoolId);
  const teacher = await f.actor(school.schoolId, "teacher");
  await f.role(admin.identityId, school.schoolId, "all", "manage");
  await f.role(gradeLeader.identityId, school.schoolId, "personal", "view");
  await f.personal(gradeLeader.identityId, "grade", "23");
  await f.role(
    teacher.identityId,
    school.schoolId,
    "personal",
    "view",
    "teacher",
  );

  const cal = `academicYearId=${year.academicYearId}&semesterId=${year.semesterId}`;
  const classIds = await f.classes(school, [2025, 2026, 2026]);
  const g23Class = classIds[0] as string;
  const g22Class = classIds[1] as string;
  const g22Other = classIds[2] as string;

  const createStudent = async (
    studentNo: string,
    name: string,
    idNo: string,
    classId: string,
  ) => {
    const res = await f.request(
      `/schools/${school.schoolId}/students?${cal}`,
      "POST",
      {
        studentNo,
        name,
        gender: 1,
        birthday: "2012-01-01T00:00:00.000Z",
        idType: "resident_id",
        idNo,
        classId,
      },
      admin.token,
      v7(),
    );
    expect(res.status).toBe(201);
    return successResponseSchema(studentMutationResultSchema).parse(
      await res.json(),
    ).data.id;
  };

  const stuG23 = await createStudent(
    "G2301",
    "初三生",
    "330106201101010001",
    g23Class,
  );
  const stuG22Admin = await createStudent(
    "G2201",
    "初二行政班生",
    "330106201201010002",
    g22Class,
  );
  const stuG22Teaching = await createStudent(
    "G2202",
    "初二教学班生",
    "330106201201010003",
    g22Other,
  );
  const stuHidden = await createStudent(
    "G2203",
    "不可见生",
    "330106201201010004",
    g22Other,
  );

  // 教师任教 g22Class（行政班）及一个包含 stuG22Teaching 的教学班
  const teacherProfileId = v7();
  await school.db.insert(school.t.teacherProfiles).values({
    id: teacherProfileId,
    identityId: teacher.identityId,
    userId: teacher.userId,
    name: "张老师",
    gender: 1,
  });
  const tcId = v7();
  await school.db.insert(school.t.teachingClasses).values({
    id: tcId,
    academicYearId: year.academicYearId,
    semesterId: year.semesterId,
    name: "篮球选项班",
    status: 1,
  });
  await school.db.insert(school.t.teachingClassStudents).values({
    id: v7(),
    teachingClassId: tcId,
    studentId: stuG22Teaching,
  });
  await school.db.insert(school.t.teacherAssignments).values([
    {
      id: v7(),
      teacherProfileId,
      classKind: "admin",
      classId: g22Class,
      academicYearId: year.academicYearId,
      semesterId: null,
      subject: "pe",
      isHead: false,
    },
    {
      id: v7(),
      teacherProfileId,
      classKind: "teaching",
      classId: tcId,
      academicYearId: year.academicYearId,
      semesterId: year.semesterId,
      subject: "pe",
      isHead: false,
    },
  ]);

  // 年级组长（负责 23）只看到初三学生
  const leaderRes = await f.request(
    `/schools/${school.schoolId}/students?${cal}&page=1&pageSize=20`,
    "GET",
    undefined,
    gradeLeader.token,
  );
  expect(leaderRes.status).toBe(200);
  const leaderList = successResponseSchema(studentListSchema).parse(
    await leaderRes.json(),
  ).data;
  expect(leaderList.items.map((item) => item.id)).toEqual([stuG23]);

  // 体育教师只看到任教行政班 + 教学班学生，不含初三生及同班其他非教学班学生
  const teacherRes = await f.request(
    `/schools/${school.schoolId}/students?${cal}&page=1&pageSize=20`,
    "GET",
    undefined,
    teacher.token,
  );
  expect(teacherRes.status).toBe(200);
  const teacherList = successResponseSchema(studentListSchema).parse(
    await teacherRes.json(),
  ).data;
  expect(teacherList.items.map((item) => item.id).sort()).toEqual(
    [stuG22Admin, stuG22Teaching].sort(),
  );
  expect(
    teacherList.items.find((i) => i.id === stuG22Teaching)?.teachingClasses,
  ).toEqual(["篮球选项班"]);

  const hiddenDetail = await f.request(
    `/schools/${school.schoolId}/students/${stuHidden}?${cal}`,
    "GET",
    undefined,
    teacher.token,
  );
  expect(hiddenDetail.status).toBe(404);
});
