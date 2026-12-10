import {
  apiResponseSchema,
  promotionTransferListSchema,
  promotionTransferSchema,
  rolloverPreviewSchema,
  rolloverSchema,
  rolloverViewSchema,
  studentMutationResultSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { and, eq, isNull } from "drizzle-orm";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it } from "vitest";
import { TenantMigrator, TenantService } from "../../src/infra/tenant/index.js";
import { RolloverExecutionService } from "../../src/modules/school/rollover/index.js";
import { roleManagementFixture } from "../helpers/role-management.js";

let f: Awaited<ReturnType<typeof roleManagementFixture>>;
beforeAll(async () => {
  f = await roleManagementFixture();
}, 120000);
afterAll(async () => {
  await f?.stop();
}, 30000);

async function provision(schoolId: string) {
  await f.pool.query(
    "INSERT INTO public.school_profiles(school_id,school_code,stages,stage_years,nature) VALUES($1,$2,$3,$4,'公办')",
    [
      schoolId,
      String(7200000000 + Math.floor(Math.random() * 100000000)),
      [1],
      { "1": 6 },
    ],
  );
  const migrator = f.app.get(TenantMigrator);
  const result = await migrator.provisionSchool(schoolId);
  if (result.status !== "active") throw new Error("测试学校建库失败");
}

async function year(startYear: number, isCurrent: boolean) {
  const startDate = `${startYear}-09-01T00:00:00+08:00`;
  const existing = await f.pool.query(
    "SELECT id FROM public.academic_years WHERE deleted_at IS NULL AND start_date=$1",
    [startDate],
  );
  let id = existing.rows[0]?.id as string | undefined;
  if (id) {
    await f.pool.query(
      "UPDATE public.academic_years SET is_current=$2,status=$3 WHERE id=$1",
      [id, isCurrent, isCurrent ? "current" : "draft"],
    );
  } else {
    id = v7();
    await f.pool.query(
      `INSERT INTO public.academic_years(id,name,start_date,end_date,is_current,status)
       VALUES($1,$2,$3,$4,$5,$6)`,
      [
        id,
        `${startYear}-${startYear + 1}学年`,
        startDate,
        `${startYear + 1}-08-31T00:00:00+08:00`,
        isCurrent,
        isCurrent ? "current" : "draft",
      ],
    );
  }
  const existingSemester = await f.pool.query(
    "SELECT id FROM public.semesters WHERE academic_year_id=$1 AND term=1 AND deleted_at IS NULL",
    [id],
  );
  let semesterId = existingSemester.rows[0]?.id as string | undefined;
  if (semesterId) {
    await f.pool.query(
      "UPDATE public.semesters SET is_current=$2 WHERE id=$1",
      [semesterId, isCurrent],
    );
  } else {
    semesterId = v7();
    await f.pool.query(
      `INSERT INTO public.semesters(id,academic_year_id,term,name,start_date,end_date,is_current)
       VALUES($1,$2,1,'第一学期',$3,$4,$5)`,
      [
        semesterId,
        id,
        `${startYear}-09-01`,
        `${startYear + 1}-01-31`,
        isCurrent,
      ],
    );
  }
  return { academicYearId: id, semesterId };
}

async function createClass(
  schoolId: string,
  stage: number,
  entryYear: number,
  classNo: number,
) {
  const tenants = f.app.get(TenantService);
  const school = await tenants.forSchool(schoolId);
  const id = v7();
  await school.db.insert(school.t.classes).values({
    id,
    stage,
    entryYear,
    classNo,
    status: 1,
  });
  return id;
}

async function createStudent(
  schoolId: string,
  token: string,
  calendar: { academicYearId: string; semesterId: string },
  input: { classId: string; studentNo: string; idNo: string },
) {
  const response = await f.request(
    `/schools/${schoolId}/students?academicYearId=${calendar.academicYearId}&semesterId=${calendar.semesterId}`,
    "POST",
    {
      studentNo: input.studentNo,
      name: `学生${input.studentNo}`,
      gender: 1,
      birthday: "2012-05-10T00:00:00.000Z",
      idType: "resident_id",
      idNo: input.idNo,
      classId: input.classId,
    },
    token,
    v7(),
  );
  expect(response.status, await response.clone().text()).toBe(201);
  return successResponseSchema(studentMutationResultSchema).parse(
    await response.json(),
  ).data;
}

async function enrollments(schoolId: string, academicYearId: string) {
  const tenants = f.app.get(TenantService);
  const school = await tenants.forSchool(schoolId);
  return school.db
    .select({
      id: school.t.studentEnrollments.id,
      studentId: school.t.studentEnrollments.studentId,
      classId: school.t.studentEnrollments.classId,
    })
    .from(school.t.studentEnrollments)
    .where(
      and(
        eq(school.t.studentEnrollments.academicYearId, academicYearId),
        isNull(school.t.studentEnrollments.deletedAt),
      ),
    );
}

async function studentStatus(schoolId: string, studentId: string) {
  const tenants = f.app.get(TenantService);
  const school = await tenants.forSchool(schoolId);
  const [row] = await school.db
    .select({ status: school.t.students.status })
    .from(school.t.students)
    .where(eq(school.t.students.id, studentId));
  return row?.status;
}

async function reference(recordId: string) {
  const { rows } = await f.pool.query(
    "SELECT id FROM public.outbox_events WHERE topic='rollover.run.requested' AND payload->>'recordId'=$1",
    [recordId],
  );
  return { datasource: "default", eventId: rows[0].id as string };
}

async function setup() {
  await f.pool.query(
    "UPDATE public.academic_years SET is_current=false,status='closed' WHERE is_current=true",
  );
  await f.pool.query(
    "UPDATE public.semesters SET is_current=false WHERE is_current=true",
  );
  const school = await f.seed("school", "school-admin");
  await provision(school.orgId);
  const current = await year(2026, true);
  const target = await year(2027, false);
  const promoting = await createClass(school.orgId, 1, 2026, 1);
  const graduating = await createClass(school.orgId, 1, 2021, 1);
  const base = String(Math.floor(Math.random() * 1_000_000)).padStart(6, "0");
  const s1 = await createStudent(school.orgId, school.token, current, {
    classId: promoting,
    studentNo: "S1",
    idNo: `330106${base}11`,
  });
  const s2 = await createStudent(school.orgId, school.token, current, {
    classId: promoting,
    studentNo: "S2",
    idNo: `330106${base}22`,
  });
  const s3 = await createStudent(school.orgId, school.token, current, {
    classId: promoting,
    studentNo: "S3",
    idNo: `330106${base}33`,
  });
  const s4 = await createStudent(school.orgId, school.token, current, {
    classId: graduating,
    studentNo: "S4",
    idNo: `330106${base}44`,
  });
  return { school, current, target, promoting, graduating, s1, s2, s3, s4 };
}

function run(
  ctx: Awaited<ReturnType<typeof setup>>,
  options: unknown,
  version?: number,
) {
  return f.request(
    `/schools/${ctx.school.orgId}/rollover/run`,
    "POST",
    {
      academicYearId: ctx.target.academicYearId,
      options,
      ...(version === undefined ? {} : { version }),
    },
    ctx.school.token,
    v7(),
  );
}

it("预检查与预览给出升级、毕业、留级、休学与新起始年级空班", async () => {
  const ctx = await setup();
  const view = await f.request(
    `/schools/${ctx.school.orgId}/rollover`,
    "GET",
    undefined,
    ctx.school.token,
  );
  expect(view.status).toBe(200);
  const viewBody = successResponseSchema(rolloverViewSchema).parse(
    await view.json(),
  ).data;
  expect(viewBody.targetAcademicYearId).toBe(ctx.target.academicYearId);
  expect(viewBody.rollover).toBeNull();

  const preview = await f.request(
    `/schools/${ctx.school.orgId}/rollover/preview`,
    "POST",
    {
      academicYearId: ctx.target.academicYearId,
      options: {
        retained: [
          { studentId: ctx.s2.id, reason: "repeat" },
          { studentId: ctx.s3.id, reason: "suspend" },
        ],
      },
    },
    ctx.school.token,
    v7(),
  );
  expect(preview.status, await preview.clone().text()).toBe(200);
  const plan = successResponseSchema(rolloverPreviewSchema).parse(
    await preview.json(),
  ).data;
  expect(plan.totals).toMatchObject({
    promoting: 1,
    graduating: 1,
    retained: 1,
    suspended: 1,
  });
  expect(plan.emptyClasses).toHaveLength(1);
  expect(plan.emptyClasses[0]).toMatchObject({ stage: 1, entryYear: 2027 });
});

it("执行可重跑不产生重复学籍，毕业、留级、休学与空班按清单落库", async () => {
  const ctx = await setup();
  const options = {
    retained: [
      { studentId: ctx.s2.id, reason: "repeat" },
      { studentId: ctx.s3.id, reason: "suspend" },
    ],
  };
  const started = await run(ctx, options);
  expect(started.status, await started.clone().text()).toBe(202);
  const row = successResponseSchema(rolloverSchema).parse(
    await started.json(),
  ).data;
  expect(row.status).toBe("running");

  const execution = f.app.get(RolloverExecutionService);
  const ref = await reference(row.id ?? "");
  await execution.run(ref);
  await execution.run(ref);

  const done = await f.request(
    `/schools/${ctx.school.orgId}/rollover`,
    "GET",
    undefined,
    ctx.school.token,
  );
  const after = successResponseSchema(rolloverViewSchema).parse(
    await done.json(),
  ).data;
  expect(after.rollover?.status).toBe("done");
  expect(after.rollover?.summary).toMatchObject({
    promoting: 1,
    graduating: 1,
    retained: 1,
    suspended: 1,
    emptyClasses: 1,
  });
  expect(after.rollover?.allowedActions).toContain("undo");

  const created = await enrollments(
    ctx.school.orgId,
    ctx.target.academicYearId,
  );
  expect(created.map((item) => item.studentId).sort()).toEqual(
    [ctx.s1.id, ctx.s2.id].sort(),
  );
  expect(await studentStatus(ctx.school.orgId, ctx.s4.id)).toBe("graduated");
  expect(await studentStatus(ctx.school.orgId, ctx.s3.id)).toBe("suspended");
});

it("撤回恢复学籍、学生状态、空班与当前学年记录", async () => {
  const ctx = await setup();
  const started = await run(ctx, {
    retained: [{ studentId: ctx.s3.id, reason: "suspend" }],
  });
  const row = successResponseSchema(rolloverSchema).parse(
    await started.json(),
  ).data;
  const execution = f.app.get(RolloverExecutionService);
  await execution.run(await reference(row.id ?? ""));
  const done = await f.request(
    `/schools/${ctx.school.orgId}/rollover`,
    "GET",
    undefined,
    ctx.school.token,
  );
  const after = successResponseSchema(rolloverViewSchema).parse(
    await done.json(),
  ).data;
  expect(after.rollover?.status).toBe("done");
  const version = after.rollover?.version ?? 0;

  const undo = await f.request(
    `/schools/${ctx.school.orgId}/rollover/undo`,
    "POST",
    { version },
    ctx.school.token,
    v7(),
  );
  expect(undo.status, await undo.clone().text()).toBe(202);
  const undoRow = successResponseSchema(rolloverSchema).parse(
    await undo.json(),
  ).data;
  expect(undoRow.status).toBe("undoing");
  const undoRef = {
    datasource: "default",
    eventId: (
      await f.pool.query(
        "SELECT id FROM public.outbox_events WHERE topic='rollover.undo.requested' AND payload->>'recordId'=$1",
        [row.id ?? ""],
      )
    ).rows[0].id as string,
  };
  await execution.undo(undoRef);

  expect(
    await enrollments(ctx.school.orgId, ctx.target.academicYearId),
  ).toHaveLength(0);
  expect(await studentStatus(ctx.school.orgId, ctx.s3.id)).toBe("studying");
  const finalView = await f.request(
    `/schools/${ctx.school.orgId}/rollover`,
    "GET",
    undefined,
    ctx.school.token,
  );
  expect(
    successResponseSchema(rolloverViewSchema).parse(await finalView.json()).data
      .rollover,
  ).toBeNull();
});

it("新学年已产生其他业务数据时撤回返回 20005", async () => {
  const ctx = await setup();
  const started = await run(ctx, {});
  const row = successResponseSchema(rolloverSchema).parse(
    await started.json(),
  ).data;
  const execution = f.app.get(RolloverExecutionService);
  await execution.run(await reference(row.id ?? ""));
  const done = await f.request(
    `/schools/${ctx.school.orgId}/rollover`,
    "GET",
    undefined,
    ctx.school.token,
  );
  const after = successResponseSchema(rolloverViewSchema).parse(
    await done.json(),
  ).data;
  const tenants = f.app.get(TenantService);
  const school = await tenants.forSchool(ctx.school.orgId);
  await school.db.insert(school.t.studentEnrollments).values({
    id: v7(),
    studentId: ctx.s4.id,
    academicYearId: ctx.target.academicYearId,
    classId: ctx.graduating,
  });
  const undo = await f.request(
    `/schools/${ctx.school.orgId}/rollover/undo`,
    "POST",
    { version: after.rollover?.version ?? 0 },
    ctx.school.token,
    v7(),
  );
  expect(undo.status).toBe(409);
  expect(apiResponseSchema.parse(await undo.json()).code).toBe(20005);
});

it("无权限身份返回 403，跨校访问返回 404", async () => {
  const ctx = await setup();
  const none = await f.seed("school", null);
  await provision(none.orgId);
  const denied = await f.request(
    `/schools/${none.orgId}/rollover`,
    "GET",
    undefined,
    none.token,
  );
  expect(denied.status).toBe(403);

  const other = await f.seed("school", "school-admin");
  await provision(other.orgId);
  const cross = await f.request(
    `/schools/${ctx.school.orgId}/rollover`,
    "GET",
    undefined,
    other.token,
  );
  expect(cross.status).toBe(404);
});

it("毕业送对口生成待确认转入，目标校确认后建档，撤回被拦截", async () => {
  const ctx = await setup();
  const targetSchool = await f.seed("school", "school-admin");
  await provision(targetSchool.orgId);
  // 目标校建一个起始年级班供确认时选班；对口关系写到原校档案。
  const targetClass = await createClass(targetSchool.orgId, 2, 2027, 1);
  await f.pool.query(
    "UPDATE public.school_profiles SET counterpart_school_id=$2 WHERE school_id=$1",
    [ctx.school.orgId, targetSchool.orgId],
  );

  const started = await run(ctx, { graduation: "transfer" });
  expect(started.status, await started.clone().text()).toBe(202);
  const row = successResponseSchema(rolloverSchema).parse(
    await started.json(),
  ).data;
  const execution = f.app.get(RolloverExecutionService);
  await execution.run(await reference(row.id ?? ""));

  // 原校升级完成后，毕业生已毕业且生成一条待确认升学转入。
  expect(await studentStatus(ctx.school.orgId, ctx.s4.id)).toBe("graduated");
  const pendingRows = await f.pool.query(
    "SELECT id FROM public.promotion_transfers WHERE rollover_id=$1 AND status='pending'",
    [row.id ?? ""],
  );
  expect(pendingRows.rowCount).toBe(1);
  const promotionId = String(pendingRows.rows[0].id);

  // 目标校在转入列表里可见并可确认接收（确认时选班、填学号）。
  const list = successResponseSchema(promotionTransferListSchema).parse(
    await (
      await f.request(
        `/schools/${targetSchool.orgId}/promotion-transfers?direction=in`,
        "GET",
        undefined,
        targetSchool.token,
      )
    ).json(),
  ).data;
  expect(list.total).toBe(1);
  expect(list.items[0]?.allowedActions).toEqual(["confirm", "reject"]);

  const confirmed = await f.request(
    `/schools/${targetSchool.orgId}/promotion-transfers/${promotionId}/confirm`,
    "POST",
    {
      version: list.items[0]?.version ?? 0,
      classId: targetClass,
      studentNo: "T2027001",
    },
    targetSchool.token,
    v7(),
  );
  expect(confirmed.status, await confirmed.clone().text()).toBe(200);
  const confirmedRow = successResponseSchema(promotionTransferSchema).parse(
    await confirmed.json(),
  ).data;
  expect(confirmedRow.status).toBe("approved");

  // 目标校已建档：新校有在读学生，学生索引迁移到目标校。
  const tenants = f.app.get(TenantService);
  const toDb = await tenants.forSchool(targetSchool.orgId);
  const [newStudent] = await toDb.db
    .select()
    .from(toDb.t.students)
    .where(
      and(
        eq(toDb.t.students.studentNo, "T2027001"),
        isNull(toDb.t.students.deletedAt),
      ),
    );
  expect(newStudent?.status).toBe("studying");
  const indexResult = await f.pool.query(
    "SELECT school_id, student_id, status FROM public.student_index WHERE student_id=$1 AND deleted_at IS NULL",
    [newStudent?.id ?? ""],
  );
  expect((indexResult.rows[0] as { status: string } | undefined)?.status).toBe(
    "studying",
  );
  expect(
    (indexResult.rows[0] as { school_id: string } | undefined)?.school_id,
  ).toBe(targetSchool.orgId);

  // 已被目标校确认建档后，原校撤回升级返回 20005 并列明原因。
  const done = await f.request(
    `/schools/${ctx.school.orgId}/rollover`,
    "GET",
    undefined,
    ctx.school.token,
  );
  const after = successResponseSchema(rolloverViewSchema).parse(
    await done.json(),
  ).data;
  const undo = await f.request(
    `/schools/${ctx.school.orgId}/rollover/undo`,
    "POST",
    { version: after.rollover?.version ?? 0 },
    ctx.school.token,
    v7(),
  );
  expect(undo.status).toBe(409);
  const undoBody = apiResponseSchema.parse(await undo.json());
  expect(undoBody.code).toBe(20005);
});

async function completedRollover() {
  const ctx = await setup();
  const started = await run(ctx, {});
  const row = successResponseSchema(rolloverSchema).parse(
    await started.json(),
  ).data;
  const execution = f.app.get(RolloverExecutionService);
  await execution.run(await reference(row.id ?? ""));
  const done = await f.request(
    `/schools/${ctx.school.orgId}/rollover`,
    "GET",
    undefined,
    ctx.school.token,
  );
  const after = successResponseSchema(rolloverViewSchema).parse(
    await done.json(),
  ).data;
  return {
    ctx,
    version: after.rollover?.version ?? 0,
    confirmedAt: after.rollover?.confirmedAt ?? null,
  };
}

async function undoAttempt(
  ctx: Awaited<ReturnType<typeof setup>>,
  version: number,
) {
  const undo = await f.request(
    `/schools/${ctx.school.orgId}/rollover/undo`,
    "POST",
    { version },
    ctx.school.token,
    v7(),
  );
  return {
    status: undo.status,
    body: apiResponseSchema.parse(await undo.json()),
  };
}

it("新学年已有导入批次时撤回返回 20005 并列明原因", async () => {
  const { ctx, version } = await completedRollover();
  const fileId = v7();
  await f.pool.query(
    `INSERT INTO public.files(id,identity_id,org_id,object_key,filename,content_type,size,sha256,school_id,purpose,expires_at)
     VALUES($1,$2,$3,$4,'导入测试.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',10,$5,$6,'import',$7)`,
    [
      fileId,
      ctx.school.identityId,
      ctx.school.orgId,
      v7(),
      "a".repeat(64),
      ctx.school.orgId,
      new Date(Date.now() + 24 * 60 * 60 * 1000),
    ],
  );
  await f.pool.query(
    `INSERT INTO public.import_batches(id,no,identity_id,org_id,school_id,academic_year_id,feature,file_id,status,expires_at)
     VALUES($1,$2,$3,$4,$5,$6,'student',$7,'done',$8)`,
    [
      v7(),
      v7(),
      ctx.school.identityId,
      ctx.school.orgId,
      ctx.school.orgId,
      ctx.target.academicYearId,
      fileId,
      new Date(Date.now() + 24 * 60 * 60 * 1000),
    ],
  );
  const { status, body } = await undoAttempt(ctx, version);
  expect(status).toBe(409);
  expect(body.code).toBe(20005);
  expect(body).toMatchObject({
    data: {
      fields: { version: expect.arrayContaining(["新学年已有导入批次"]) },
    },
  });
});

it("升级完成后已有被确认的转学时撤回返回 20005 并列明原因", async () => {
  const { ctx, version } = await completedRollover();
  const before = new Date(Date.now() - 60 * 1000);
  const after = new Date(Date.now() + 60 * 1000);
  const insertTransfer = async (id: string, decidedAt: Date) => {
    await f.pool.query(
      `INSERT INTO public.transfer_requests(id,no,id_hash,from_school_id,to_school_id,student_name,id_type,id_card_enc,gender,birthday,class_id,student_no,status,requester_identity_id,decided_by,decided_at,comment,version)
       VALUES($1,$2,$3,$4,$5,'转学测试学生','resident_id','v1:a:b:c',1,$6,$7,'T001','approved',$8,$9,$10,NULL,0)`,
      [
        id,
        v7(),
        "a".repeat(64),
        ctx.school.orgId,
        v7(),
        new Date("2012-05-10T00:00:00.000Z"),
        ctx.promoting,
        ctx.school.identityId,
        ctx.school.identityId,
        decidedAt,
      ],
    );
  };
  await insertTransfer(v7(), before);
  await insertTransfer(v7(), after);
  const { status, body } = await undoAttempt(ctx, version);
  expect(status).toBe(409);
  expect(body.code).toBe(20005);
  expect(body).toMatchObject({
    data: {
      fields: {
        version: expect.arrayContaining(["新学年已有被确认的转学"]),
      },
    },
  });
});

it("送对口但未维护对口学校时执行失败并给出字段提示，不生成转入", async () => {
  const ctx = await setup();
  const started = await run(ctx, { graduation: "transfer" });
  expect(started.status, await started.clone().text()).toBe(202);
  const row = successResponseSchema(rolloverSchema).parse(
    await started.json(),
  ).data;
  const execution = f.app.get(RolloverExecutionService);
  await expect(execution.run(await reference(row.id ?? ""))).rejects.toThrow();
  const rows = await f.pool.query(
    "SELECT id FROM public.promotion_transfers WHERE rollover_id=$1",
    [row.id ?? ""],
  );
  expect(rows.rowCount).toBe(0);
});
