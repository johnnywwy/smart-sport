import {
  apiResponseSchema,
  createSportTaskResultSchema,
  guardianTodaySchema,
  sportTaskClassOptionsSchema,
  sportTaskDetailSchema,
  sportTaskListSchema,
  studentTodayTasksSchema,
  submitSportRecordResultSchema,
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

async function grantSport(
  identityId: string,
  schoolId: string,
  identityType: "teacher" | "student" | "parent",
  actions: string[],
  scope = "personal",
) {
  const id = v7();
  const base = identityType === "teacher" ? "teacher-pe" : identityType;
  await f.pool.query(
    "INSERT INTO public.roles(id,kind,identity_type,org_id,code,name,data_scope,base_role_id) SELECT $1,'custom',$2,$3,$1::uuid::text,'运动测试角色',$4,id FROM public.roles WHERE code=$5",
    [id, identityType, schoolId, scope, base],
  );
  await f.pool.query(
    "INSERT INTO public.role_grants(role_id,app_code,feature_code,level,actions) VALUES($1,'school','sport-task','custom',$2)",
    [id, actions],
  );
  await f.pool.query("INSERT INTO public.identity_roles VALUES($1,$2)", [
    identityId,
    id,
  ]);
}

it("教师按任教班级布置、非任教拦截、学生打卡幂等与截止、家长只读今日情况", async () => {
  const school = await f.school({ "2": 3 });
  const term = await f.calendar(2026);
  // 字典内置项（本地测试直接种入，等价 DictsRepository.initialize 的 sport_item 部分）
  await f.pool.query(
    `INSERT INTO public.dict_types(id,code,name) VALUES($1,'sport_item','运动项目')
     ON CONFLICT (code) DO NOTHING`,
    [v7()],
  );
  await f.pool.query(
    `INSERT INTO public.dict_items(id,type_code,value,label,description,sort,enabled,is_system)
     VALUES($1,'sport_item','rope-skipping','跳绳','',1,true,true),
           ($2,'sport_item','running','跑步','',2,true,true)
     ON CONFLICT (type_code,value) DO NOTHING`,
    [v7(), v7()],
  );

  const classIds = await f.classes(school, [2024, 2024]);
  const mineClassId = classIds[0]!;
  const otherClassId = classIds[1]!;
  const studentIds = await f.students(school, term.academicYearId, [
    mineClassId,
    otherClassId,
  ] as never);
  const myStudentId = studentIds[0]!;
  const otherStudentId = studentIds[1]!;

  // 学生行学号固定值（f.students 用随机学号），索引 ID 取学生行自带并补平台索引行
  const [mineRow] = await school.db
    .select({ studentIndexId: school.t.students.studentIndexId })
    .from(school.t.students)
    .where(eq(school.t.students.id, myStudentId));
  const [otherRow] = await school.db
    .select({ studentIndexId: school.t.students.studentIndexId })
    .from(school.t.students)
    .where(eq(school.t.students.id, otherStudentId));
  const myStudentIndexId = mineRow!.studentIndexId;
  const otherStudentIndexId = otherRow!.studentIndexId;
  await school.db
    .update(school.t.students)
    .set({ studentNo: "S2026001" })
    .where(eq(school.t.students.id, myStudentId));
  await school.db
    .update(school.t.students)
    .set({ studentNo: "S2026002" })
    .where(eq(school.t.students.id, otherStudentId));
  await f.pool.query(
    "INSERT INTO public.student_index(id,id_hash,school_id,student_id,status) VALUES($1,$4,$2,$5,'studying'),($3,$6,$2,$7,'studying') ON CONFLICT (id) DO NOTHING",
    [
      myStudentIndexId,
      school.schoolId,
      otherStudentIndexId,
      "c".repeat(64),
      myStudentId,
      "d".repeat(64),
      otherStudentId,
    ],
  );

  // 教师身份 + 任课关系（只任教 mineClassId）
  const teacher = await f.seedMobile("teacher", "teacher-pe", school.schoolId);
  await grantSport(teacher.identityId, school.schoolId, "teacher", [
    "view",
    "create",
    "update",
    "delete",
  ]);
  const teacherProfileId = v7();
  await school.db.insert(school.t.teacherProfiles).values({
    id: teacherProfileId,
    identityId: teacher.identityId,
    userId: teacher.userId,
    name: "体育教师",
    gender: 1,
  });
  await school.db.insert(school.t.teacherAssignments).values({
    id: v7(),
    teacherProfileId,
    classKind: "admin",
    classId: mineClassId,
    academicYearId: term.academicYearId,
    semesterId: null,
    subject: "pe",
  });

  const base = `/schools/${school.schoolId}/sports`;
  // 项目字典
  const itemsRes = await f.request(
    `${base}/items`,
    "GET",
    undefined,
    teacher.token,
  );
  expect(itemsRes.status).toBe(200);

  // 可布置班级只含任教班级
  const optRes = await f.request(
    `${base}/class-options?academicYearId=${term.academicYearId}&semesterId=${term.semesterId}`,
    "GET",
    undefined,
    teacher.token,
  );
  expect(optRes.status).toBe(200);
  const options = successResponseSchema(sportTaskClassOptionsSchema).parse(
    await optRes.json(),
  ).data;
  expect(options.map((o) => o.classId)).toEqual([mineClassId]);

  // 非任教班级布置返回 20504
  const bad = await f.request(
    `${base}/tasks`,
    "POST",
    {
      academicYearId: term.academicYearId,
      semesterId: term.semesterId,
      sportItemCode: "rope-skipping",
      requirementType: "count",
      requirementValue: 100,
      deadline: new Date(Date.now() + 86400000).toISOString(),
      targets: [{ classKind: "admin", classId: otherClassId }],
    },
    teacher.token,
    v7(),
  );
  expect(bad.status).toBe(400);
  expect(apiResponseSchema.parse(await bad.json()).code).toBe(20504);

  // 正常布置
  const createRes = await f.request(
    `${base}/tasks`,
    "POST",
    {
      academicYearId: term.academicYearId,
      semesterId: term.semesterId,
      sportItemCode: "rope-skipping",
      requirementType: "count",
      requirementValue: 100,
      label: "每天100个",
      deadline: new Date(Date.now() + 86400000).toISOString(),
      targets: [{ classKind: "admin", classId: mineClassId }],
    },
    teacher.token,
    v7(),
  );
  expect(createRes.status).toBe(201);
  const created = successResponseSchema(createSportTaskResultSchema).parse(
    await createRes.json(),
  ).data;
  expect(created.deliveries).toHaveLength(1);
  expect(created.deliveries[0]!.expectedCount).toBe(1);
  const deliveryId = created.deliveries[0]!.id;

  // 列表只见自己布置的
  const listRes = await f.request(
    `${base}/tasks?page=1&pageSize=20`,
    "GET",
    undefined,
    teacher.token,
  );
  expect(listRes.status).toBe(200);
  const list = successResponseSchema(sportTaskListSchema).parse(
    await listRes.json(),
  ).data;
  expect(list.items.map((i) => i.id)).toEqual([created.id]);

  // 学生身份与登录映射
  const studentActor = await f.seedMobile(
    "student",
    "student",
    school.schoolId,
  );
  await grantSport(studentActor.identityId, school.schoolId, "student", [
    "view",
    "submit",
  ]);
  const studentUserId = studentActor.userId;
  await f.pool.query(
    "INSERT INTO public.student_logins(id,student_index_id,school_id,student_no,user_id,sync_state) VALUES($1,$2,$3,'S2026001',$4,'ready')",
    [v7(), myStudentIndexId, school.schoolId, studentUserId],
  );

  // 今日任务可见且未完成
  const todayRes = await f.request(
    `${base}/today`,
    "GET",
    undefined,
    studentActor.token,
  );
  expect(todayRes.status).toBe(200);
  const today = successResponseSchema(studentTodayTasksSchema).parse(
    await todayRes.json(),
  ).data;
  expect(today.items).toHaveLength(1);
  expect(today.items[0]!.sportItemName).toBe("跳绳");
  expect(list.items[0]!.sportItemName).toBe("跳绳");
  expect(today.items[0]!.completed).toBe(false);
  expect(today.items[0]!.canSubmit).toBe(true);

  // 打卡 60 次
  const submitKey = v7();
  const subRes = await f.request(
    `${base}/deliveries/${deliveryId}/submit`,
    "POST",
    { value: 60 },
    studentActor.token,
    submitKey,
  );
  expect(subRes.status).toBe(201);
  const sub = successResponseSchema(submitSportRecordResultSchema).parse(
    await subRes.json(),
  ).data;
  expect(sub.cumulativeValue).toBe(60);
  expect(sub.completed).toBe(false);

  // 同一 Idempotency-Key 二次提交命中拦截器去重（409/90003），不重复落库。
  const replayRes = await f.request(
    `${base}/deliveries/${deliveryId}/submit`,
    "POST",
    { value: 60 },
    studentActor.token,
    submitKey,
  );
  expect(replayRes.status).toBe(409);
  expect(apiResponseSchema.parse(await replayRes.json()).code).toBe(90003);

  // 再提交 40 达到要求
  const sub2 = await f.request(
    `${base}/deliveries/${deliveryId}/submit`,
    "POST",
    { value: 40 },
    studentActor.token,
    v7(),
  );
  expect(sub2.status).toBe(201);
  expect(
    successResponseSchema(submitSportRecordResultSchema).parse(
      await sub2.json(),
    ).data.cumulativeValue,
  ).toBe(100);

  // 他校学生（无映射）提交应 404（用 other 学生建登录映射后，其班级未下发）
  const otherActor = await f.seedMobile("student", "student", school.schoolId);
  await grantSport(otherActor.identityId, school.schoolId, "student", [
    "view",
    "submit",
  ]);
  await f.pool.query(
    "INSERT INTO public.student_logins(id,student_index_id,school_id,student_no,user_id,sync_state) VALUES($1,$2,$3,'S2026002',$4,'ready')",
    [v7(), otherStudentIndexId, school.schoolId, otherActor.userId],
  );
  const otherSubmit = await f.request(
    `${base}/deliveries/${deliveryId}/submit`,
    "POST",
    { value: 10 },
    otherActor.token,
    v7(),
  );
  expect(otherSubmit.status).toBe(404);

  // 截止后提交被拒 20501：把任务截止改到过去后提交
  await school.db
    .update(school.t.sportTasks)
    .set({ deadline: new Date(Date.now() - 1000) })
    .where(eq(school.t.sportTasks.id, created.id));
  const late = await f.request(
    `${base}/deliveries/${deliveryId}/submit`,
    "POST",
    { value: 10 },
    studentActor.token,
    v7(),
  );
  expect(late.status).toBe(409);
  expect(apiResponseSchema.parse(await late.json()).code).toBe(20501);

  // 教师详情进度与学生明细一致
  const detailRes = await f.request(
    `${base}/tasks/${created.id}`,
    "GET",
    undefined,
    teacher.token,
  );
  expect(detailRes.status).toBe(200);
  const detail = successResponseSchema(sportTaskDetailSchema).parse(
    await detailRes.json(),
  ).data;
  expect(detail.deliveries[0]!.expectedCount).toBe(1);
  expect(detail.deliveries[0]!.completedCount).toBe(1);
  expect(detail.students).toHaveLength(1);
  expect(detail.students[0]!.submittedValue).toBe(100);
  expect(detail.students[0]!.completed).toBe(true);

  // 家长只读今日情况：已绑定可见，未绑定 404
  const parent = await f.seedMobile("parent", "parent", school.schoolId);
  await grantSport(parent.identityId, school.schoolId, "parent", ["view"]);
  await f.pool.query(
    "INSERT INTO public.guardian_links(id,user_id,student_index_id,relation) VALUES($1,$2,$3,'mother')",
    [v7(), parent.userId, myStudentIndexId],
  );
  const gRes = await f.request(
    `${base}/guardian/today?studentIndexId=${myStudentIndexId}`,
    "GET",
    undefined,
    parent.token,
  );
  expect(gRes.status).toBe(200);
  const g = successResponseSchema(guardianTodaySchema).parse(
    await gRes.json(),
  ).data;
  expect(g.items).toHaveLength(1);
  expect(g.items[0]!.completed).toBe(true);
  const gBad = await f.request(
    `${base}/guardian/today?studentIndexId=${otherStudentIndexId}`,
    "GET",
    undefined,
    parent.token,
  );
  expect(gBad.status).toBe(404);
});
