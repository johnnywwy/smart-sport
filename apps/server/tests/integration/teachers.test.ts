import {
  assignmentListSchema,
  successResponseSchema,
  teacherListSchema,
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
const query = (term: { academicYearId: string; semesterId: string }) =>
  new URLSearchParams({
    academicYearId: term.academicYearId,
    semesterId: term.semesterId,
    page: "1",
    pageSize: "20",
  });
const calendarQuery = (term: { academicYearId: string; semesterId: string }) =>
  new URLSearchParams({
    academicYearId: term.academicYearId,
    semesterId: term.semesterId,
  });
it("教师列表脱敏手机号，任课列表按所选学年学期和教师范围过滤", async () => {
  const s = await f.school({ "2": 3 }),
    term = await f.calendar(2026),
    actor = await f.actor(s.schoolId);
  const roleId = await f.role(actor.identityId, s.schoolId, "all", "manage");
  await f.pool.query(
    "UPDATE public.role_grants SET level='manage' WHERE role_id=$1 AND app_code='school' AND feature_code='teacher'",
    [roleId],
  );
  const classId = v7(),
    profileId = v7();
  await s.db
    .insert(s.t.classes)
    .values({ id: classId, stage: 2, entryYear: 2024, classNo: 1 });
  await s.db.insert(s.t.teacherProfiles).values({
    id: profileId,
    identityId: actor.identityId,
    userId: actor.userId,
    name: "张老师",
    gender: 1,
    phoneEnc: f.credentials.encryptPhone("13800000000"),
    phoneHash: f.credentials.phoneHash("13800000000"),
  });
  await s.db.insert(s.t.teacherAssignments).values({
    id: v7(),
    teacherProfileId: profileId,
    classKind: "admin",
    classId,
    academicYearId: term.academicYearId,
    subject: "pe",
    isHead: true,
  });
  const teachers = await f.request(
    `/schools/${s.schoolId}/teachers?${query(term)}`,
    "GET",
    undefined,
    actor.token,
  );
  expect(teachers.status).toBe(200);
  const list = successResponseSchema(teacherListSchema).parse(
    await teachers.json(),
  ).data;
  expect(list.items[0]).toMatchObject({
    name: "张老师",
    phone: "138****0000",
    allowedActions: ["update", "delete"],
  });
  const assignments = await f.request(
    `/schools/${s.schoolId}/assignments?${query(term)}`,
    "GET",
    undefined,
    actor.token,
  );
  expect(assignments.status).toBe(200);
  const assignmentList = successResponseSchema(assignmentListSchema).parse(
    await assignments.json(),
  ).data;
  expect(assignmentList.items[0]).toMatchObject({
    teacherName: "张老师",
    className: "初三(1)班",
    isHead: true,
    allowedActions: [],
  });
  expect(
    (
      await f.request(
        `/schools/${s.schoolId}/teachers/${v7()}?${calendarQuery(term)}`,
        "GET",
        undefined,
        actor.token,
      )
    ).status,
  ).toBe(404);
});
it("教师功能无权限403，教师本人只见自己任教的行政班任课", async () => {
  const s = await f.school({ "2": 3 }),
    term = await f.calendar(2025),
    actor = await f.actor(s.schoolId, "teacher");
  const roleId = await f.role(
    actor.identityId,
    s.schoolId,
    "personal",
    "manage",
    "teacher",
  );
  await f.pool.query(
    "UPDATE public.role_grants SET level='manage' WHERE role_id=$1 AND app_code='school' AND feature_code='teacher'",
    [roleId],
  );
  const ownClass = v7(),
    otherClass = v7(),
    ownProfile = v7(),
    otherProfile = v7();
  await s.db.insert(s.t.classes).values([
    { id: ownClass, stage: 2, entryYear: 2023, classNo: 1 },
    { id: otherClass, stage: 2, entryYear: 2023, classNo: 2 },
  ]);
  await s.db.insert(s.t.teacherProfiles).values([
    {
      id: ownProfile,
      identityId: actor.identityId,
      userId: actor.userId,
      name: "任课教师",
      gender: 1,
    },
    {
      id: otherProfile,
      identityId: v7(),
      userId: v7(),
      name: "其他教师",
      gender: 2,
    },
  ]);
  await s.db.insert(s.t.teacherAssignments).values([
    {
      id: v7(),
      teacherProfileId: ownProfile,
      classKind: "admin",
      classId: ownClass,
      academicYearId: term.academicYearId,
      subject: "pe",
    },
    {
      id: v7(),
      teacherProfileId: otherProfile,
      classKind: "admin",
      classId: otherClass,
      academicYearId: term.academicYearId,
      subject: "pe",
    },
  ]);
  const assignments = await f.request(
    `/schools/${s.schoolId}/assignments?${query(term)}`,
    "GET",
    undefined,
    actor.token,
  );
  expect(assignments.status).toBe(200);
  const list = successResponseSchema(assignmentListSchema).parse(
    await assignments.json(),
  ).data;
  expect(list.items).toHaveLength(1);
  expect(list.items[0]?.classId).toBe(ownClass);
  const none = await f.actor(s.schoolId);
  const denied = await f.request(
    `/schools/${s.schoolId}/teachers?${query(term)}`,
    "GET",
    undefined,
    none.token,
  );
  expect(denied.status).toBe(403);
});
it("跨校教师和无效学年学期返回404，搜索按字面量处理", async () => {
  const s = await f.school(),
    other = await f.school(),
    term = await f.calendar(2024),
    actor = await f.actor(s.schoolId);
  const roleId = await f.role(actor.identityId, s.schoolId, "all", "view");
  await f.pool.query(
    "UPDATE public.role_grants SET level='view' WHERE role_id=$1 AND app_code='school' AND feature_code='teacher'",
    [roleId],
  );
  const response = await f.request(
    `/schools/${other.schoolId}/teachers?${query(term)}`,
    "GET",
    undefined,
    actor.token,
  );
  expect(response.status).toBe(404);
  const invalid = await f.request(
    `/schools/${s.schoolId}/teachers?${query({ ...term, semesterId: v7() })}`,
    "GET",
    undefined,
    actor.token,
  );
  expect(invalid.status).toBe(404);
  const search = await f.request(
    `/schools/${s.schoolId}/teachers?${query(term)}&keyword=%25_%25`,
    "GET",
    undefined,
    actor.token,
  );
  expect(search.status).toBe(200);
});
