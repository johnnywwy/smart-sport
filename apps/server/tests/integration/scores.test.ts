import {
  apiResponseSchema,
  guardianScoreSchema,
  scoreItemsSchema,
  scoreMutationResultSchema,
  scoreRecordListSchema,
  scoreStandardSchema,
  scoreStandardsSchema,
  studentScoreSummarySchema,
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

async function grantScore(
  identityId: string,
  schoolId: string,
  identityType: "teacher" | "student" | "parent",
  actions: string[],
  scope = "personal",
) {
  const id = v7();
  const base = identityType === "teacher" ? "teacher-pe" : identityType;
  await f.pool.query(
    "INSERT INTO public.roles(id,kind,identity_type,org_id,code,name,data_scope,base_role_id) SELECT $1,'custom',$2,$3,$1::uuid::text,'成绩测试角色',$4,id FROM public.roles WHERE code=$5",
    [id, identityType, schoolId, scope, base],
  );
  await f.pool.query(
    "INSERT INTO public.role_grants(role_id,app_code,feature_code,level,actions) VALUES($1,'school','score','custom',$2)",
    [id, actions],
  );
  await f.pool.query("INSERT INTO public.identity_roles VALUES($1,$2)", [
    identityId,
    id,
  ]);
}

it("成绩标准、录入算分、发布可见、非任教拦截与家长只读", async () => {
  const school = await f.school({ "2": 3 });
  const term = await f.calendar(2026);
  await f.pool.query(
    `INSERT INTO public.dict_types(id,code,name) VALUES($1,'sport_item','运动项目')
     ON CONFLICT (code) DO NOTHING`,
    [v7()],
  );
  await f.pool.query(
    `INSERT INTO public.dict_items(id,type_code,value,label,description,sort,enabled,is_system)
     VALUES($1,'sport_item','rope-skipping','跳绳','',1,true,true),
           ($2,'sport_item','long-jump','立定跳远','',2,true,true)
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
      "a".repeat(64),
      myStudentId,
      "b".repeat(64),
      otherStudentId,
    ],
  );

  const teacher = await f.seedMobile("teacher", "teacher-pe", school.schoolId);
  await grantScore(teacher.identityId, school.schoolId, "teacher", [
    "view",
    "create",
    "update",
    "publish",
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
  const base = `/schools/${school.schoolId}/scores`;

  // 无查看权限的角色禁止录入：改用 viewer 角色验证 create 403（仅 view 动作）
  const viewerOnly = await f.seedMobile(
    "teacher",
    "teacher-pe",
    school.schoolId,
  );
  await grantScore(viewerOnly.identityId, school.schoolId, "teacher", ["view"]);

  // 先无标准录入应 20601
  const noStd = await f.request(
    `${base}/records`,
    "POST",
    {
      studentId: myStudentId,
      academicYearId: term.academicYearId,
      semesterId: term.semesterId,
      sportItemCode: "rope-skipping",
      rawValue: 120,
      published: false,
    },
    teacher.token,
    v7(),
  );
  expect(noStd.status).toBe(400);
  expect(apiResponseSchema.parse(await noStd.json()).code).toBe(20601);

  // 建立标准：性别 0 通用，跳绳 >=100 得 90（优秀），>=60 得 70（及格）
  const stdRes = await f.request(
    `${base}/standards`,
    "POST",
    {
      sportItemCode: "rope-skipping",
      gender: 0,
      stageLabel: "小学三至六年级",
      segments: [
        { minRaw: 100, maxRaw: null, score: 90 },
        { minRaw: 60, maxRaw: 100, score: 70 },
        { minRaw: 0, maxRaw: 60, score: 40 },
      ],
    },
    teacher.token,
    v7(),
  );
  expect(stdRes.status).toBe(201);
  const std = successResponseSchema(scoreStandardSchema).parse(
    await stdRes.json(),
  ).data;
  expect(std.version).toBe(0);

  // 标准列表可见
  const listStd = await f.request(
    `${base}/standards`,
    "GET",
    undefined,
    teacher.token,
  );
  expect(listStd.status).toBe(200);
  expect(
    successResponseSchema(scoreStandardsSchema).parse(await listStd.json())
      .data,
  ).toHaveLength(1);

  // 项目列表含字典项
  const itemsRes = await f.request(
    `${base}/items`,
    "GET",
    undefined,
    teacher.token,
  );
  expect(itemsRes.status).toBe(200);
  expect(
    successResponseSchema(scoreItemsSchema)
      .parse(await itemsRes.json())
      .data.map((i) => i.sportItemCode),
  ).toContain("rope-skipping");

  // 非任教学生录入 20603
  const bad = await f.request(
    `${base}/records`,
    "POST",
    {
      studentId: otherStudentId,
      academicYearId: term.academicYearId,
      semesterId: term.semesterId,
      sportItemCode: "rope-skipping",
      rawValue: 120,
      published: false,
    },
    teacher.token,
    v7(),
  );
  expect(bad.status).toBe(400);
  expect(apiResponseSchema.parse(await bad.json()).code).toBe(20603);

  // 正常录入 120 次 -> 90 分优秀，未发布
  const createRes = await f.request(
    `${base}/records`,
    "POST",
    {
      studentId: myStudentId,
      academicYearId: term.academicYearId,
      semesterId: term.semesterId,
      sportItemCode: "rope-skipping",
      rawValue: 120,
      published: false,
    },
    teacher.token,
    v7(),
  );
  expect(createRes.status).toBe(201);
  const created = successResponseSchema(scoreMutationResultSchema).parse(
    await createRes.json(),
  ).data;
  expect(created.score).toBe(90);
  expect(created.level).toBe("excellent");
  expect(created.published).toBe(false);

  // 重复录入 20602
  const dup = await f.request(
    `${base}/records`,
    "POST",
    {
      studentId: myStudentId,
      academicYearId: term.academicYearId,
      semesterId: term.semesterId,
      sportItemCode: "rope-skipping",
      rawValue: 100,
      published: false,
    },
    teacher.token,
    v7(),
  );
  expect(dup.status).toBe(409);
  expect(apiResponseSchema.parse(await dup.json()).code).toBe(20602);

  // viewer 角色录入被守卫拦截：移除种子 base 角色后只剩仅 view 的 custom 角色
  await f.pool.query(
    "DELETE FROM public.identity_roles WHERE identity_id = $1 AND role_id IN (SELECT id FROM public.roles WHERE code = 'teacher-pe')",
    [viewerOnly.identityId],
  );
  const forb = await f.request(
    `${base}/records`,
    "POST",
    {
      studentId: myStudentId,
      academicYearId: term.academicYearId,
      semesterId: term.semesterId,
      sportItemCode: "long-jump",
      rawValue: 200,
      published: false,
    },
    viewerOnly.token,
    v7(),
  );
  expect(forb.status).toBe(403);
  expect(apiResponseSchema.parse(await forb.json()).code).toBe(11101);

  // 学生端：未发布不可见，汇总空
  const studentActor = await f.seedMobile(
    "student",
    "student",
    school.schoolId,
  );
  await grantScore(studentActor.identityId, school.schoolId, "student", [
    "view",
  ]);
  await f.pool.query(
    "INSERT INTO public.student_logins(id,student_index_id,school_id,student_no,user_id,sync_state) VALUES($1,$2,$3,'S2026001',$4,'ready')",
    [v7(), myStudentIndexId, school.schoolId, studentActor.userId],
  );
  const mineRes = await f.request(
    `${base}/mine?academicYearId=${term.academicYearId}`,
    "GET",
    undefined,
    studentActor.token,
  );
  expect(mineRes.status).toBe(200);
  const mine = successResponseSchema(studentScoreSummarySchema).parse(
    await mineRes.json(),
  ).data;
  expect(mine.totalScore).toBeNull();
  expect(mine.items).toHaveLength(0);

  // 发布成绩
  const pubRes = await f.request(
    `${base}/records/${created.id}/publish`,
    "POST",
    { version: created.version, published: true },
    teacher.token,
    v7(),
  );
  expect(pubRes.status).toBe(201);
  const published = successResponseSchema(scoreMutationResultSchema).parse(
    await pubRes.json(),
  ).data;
  expect(published.published).toBe(true);

  // 已发布改原始值被拒 20604
  const updBad = await f.request(
    `${base}/records/${created.id}`,
    "PATCH",
    { version: published.version, rawValue: 130 },
    teacher.token,
    v7(),
  );
  expect(updBad.status).toBe(409);
  expect(apiResponseSchema.parse(await updBad.json()).code).toBe(20604);

  // 版本冲突 90002
  const conflict = await f.request(
    `${base}/records/${created.id}/publish`,
    "POST",
    { version: created.version, published: false },
    teacher.token,
    v7(),
  );
  expect(conflict.status).toBe(409);
  expect(apiResponseSchema.parse(await conflict.json()).code).toBe(90002);

  // 学生端发布后可见
  const mine2 = successResponseSchema(studentScoreSummarySchema).parse(
    await (
      await f.request(
        `${base}/mine?academicYearId=${term.academicYearId}`,
        "GET",
        undefined,
        studentActor.token,
      )
    ).json(),
  ).data;
  expect(mine2.testedCount).toBe(1);
  expect(mine2.totalScore).toBe(90);
  expect(mine2.level).toBe("excellent");
  expect(mine2.items[0]!.sportItemName).toBe("跳绳");

  // 家长只读：绑定可见，未绑定 404
  const parent = await f.seedMobile("parent", "parent", school.schoolId);
  await grantScore(parent.identityId, school.schoolId, "parent", ["view"]);
  await f.pool.query(
    "INSERT INTO public.guardian_links(id,user_id,student_index_id,relation) VALUES($1,$2,$3,'mother')",
    [v7(), parent.userId, myStudentIndexId],
  );
  const gRes = await f.request(
    `${base}/guardian?studentIndexId=${myStudentIndexId}&academicYearId=${term.academicYearId}`,
    "GET",
    undefined,
    parent.token,
  );
  expect(gRes.status).toBe(200);
  const g = successResponseSchema(guardianScoreSchema).parse(
    await gRes.json(),
  ).data;
  expect(g.totalScore).toBe(90);
  const gBad = await f.request(
    `${base}/guardian?studentIndexId=${otherStudentIndexId}&academicYearId=${term.academicYearId}`,
    "GET",
    undefined,
    parent.token,
  );
  expect(gBad.status).toBe(404);

  // 撤回发布后学生不可见；列表动作含 unpublish
  const unRes = await f.request(
    `${base}/records/${created.id}/publish`,
    "POST",
    { version: published.version, published: false },
    teacher.token,
    v7(),
  );
  expect(unRes.status).toBe(201);
  const mine3 = successResponseSchema(studentScoreSummarySchema).parse(
    await (
      await f.request(
        `${base}/mine?academicYearId=${term.academicYearId}`,
        "GET",
        undefined,
        studentActor.token,
      )
    ).json(),
  ).data;
  expect(mine3.totalScore).toBeNull();

  const listRes = await f.request(
    `${base}/records?page=1&pageSize=20&academicYearId=${term.academicYearId}`,
    "GET",
    undefined,
    teacher.token,
  );
  expect(listRes.status).toBe(200);
  const list = successResponseSchema(scoreRecordListSchema).parse(
    await listRes.json(),
  ).data;
  expect(list.total).toBe(1);
  expect(list.items[0]!.allowedActions).toContain("publish");

  // keyword 过滤时 total 与 rows 一致
  const kwRes = await f.request(
    `${base}/records?page=1&pageSize=20&academicYearId=${term.academicYearId}&keyword=不存在的姓名`,
    "GET",
    undefined,
    teacher.token,
  );
  const kw = successResponseSchema(scoreRecordListSchema).parse(
    await kwRes.json(),
  ).data;
  expect(kw.total).toBe(0);
  expect(kw.items).toHaveLength(0);
});
