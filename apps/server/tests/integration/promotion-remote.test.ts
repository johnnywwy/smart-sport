import {
  promotionTransferListSchema,
  promotionTransferSchema,
  rolloverSchema,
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
  f = await roleManagementFixture(false, undefined, [], {
    remoteDatasource: true,
  });
}, 180000);
afterAll(async () => {
  await f?.stop();
}, 30000);

async function seedYear(startYear: number, isCurrent: boolean) {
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
    await f.pool.query(
      `INSERT INTO public.semesters(id,academic_year_id,term,name,start_date,end_date,is_current)
       VALUES($1,$2,1,'第一学期',$3,$4,$5),($6,$2,2,'第二学期',$7,$8,false)`,
      [
        v7(),
        id,
        `${startYear}-09-01`,
        `${startYear + 1}-01-31`,
        isCurrent,
        v7(),
        `${startYear + 1}-02-01`,
        `${startYear + 1}-07-31`,
      ],
    );
  }
  return id;
}

it("独立数据源目标校确认升学转入建档并迁移索引", async () => {
  await f.pool.query(
    "UPDATE public.academic_years SET is_current=false,status='closed' WHERE is_current=true",
  );
  await f.pool.query(
    "UPDATE public.semesters SET is_current=false WHERE is_current=true",
  );
  const stamp = String(Math.floor(Math.random() * 100000000)).padStart(8, "0");
  const from = await f.seed("school", "school-admin");
  const to = await f.seed("school", "school-admin");
  const migrator = f.app.get(TenantMigrator);
  await f.pool.query(
    "INSERT INTO public.school_profiles(school_id,school_code,stages,stage_years,nature) VALUES($1,$2,$3,$4,'公办'),($5,$6,$3,$4,'公办')",
    [from.orgId, `72${stamp}`, [1], { "1": 6 }, to.orgId, `73${stamp}`],
  );
  const fromDb = await migrator.provisionSchool(from.orgId);
  expect(fromDb.status).toBe("active");
  const toDbResult = await migrator.provisionSchool(to.orgId, {
    datasource: "remote",
  });
  expect(toDbResult.status).toBe("active");
  const currentId = await seedYear(2026, true);
  const targetId = await seedYear(2027, false);
  await f.pool.query(
    "UPDATE public.school_profiles SET counterpart_school_id=$2 WHERE school_id=$1",
    [from.orgId, to.orgId],
  );
  const tenants = f.app.get(TenantService);
  const fromSchoolDb = await tenants.forSchool(from.orgId);
  const toSchoolDb = await tenants.forSchool(to.orgId);
  expect(toSchoolDb.datasourceKey).toBe("remote");
  const graduId = v7();
  await fromSchoolDb.db.insert(fromSchoolDb.t.classes).values({
    id: graduId,
    stage: 1,
    entryYear: 2021,
    classNo: 1,
    status: 1,
  });
  const toClassId = v7();
  await toSchoolDb.db.insert(toSchoolDb.t.classes).values({
    id: toClassId,
    stage: 2,
    entryYear: 2027,
    classNo: 1,
    status: 1,
  });
  const termRow = (
    await f.pool.query(
      "SELECT id FROM public.semesters WHERE academic_year_id=$1 AND term=1",
      [currentId],
    )
  ).rows[0];
  const studentRes = await f.request(
    `/schools/${from.orgId}/students?academicYearId=${currentId}&semesterId=${termRow.id}`,
    "POST",
    {
      studentNo: "G1",
      name: "毕业生甲",
      gender: 1,
      birthday: "2015-05-10T00:00:00.000Z",
      idType: "resident_id",
      idNo: `330106${stamp.slice(0, 6)}09`,
      classId: graduId,
    },
    from.token,
    v7(),
  );
  expect(studentRes.status, await studentRes.clone().text()).toBe(201);
  const graduated = successResponseSchema(studentMutationResultSchema).parse(
    await studentRes.json(),
  ).data;
  const runRes = await f.request(
    `/schools/${from.orgId}/rollover/run`,
    "POST",
    {
      academicYearId: targetId,
      options: { retained: [], graduation: "transfer" },
    },
    from.token,
    v7(),
  );
  expect(runRes.status, await runRes.clone().text()).toBe(202);
  const row = successResponseSchema(rolloverSchema).parse(
    await runRes.json(),
  ).data;
  const refRow = (
    await f.pool.query(
      "SELECT id FROM public.outbox_events WHERE topic='rollover.run.requested' AND payload->>'recordId'=$1",
      [row.id ?? ""],
    )
  ).rows[0];
  await f.app
    .get(RolloverExecutionService)
    .run({ datasource: "default", eventId: refRow.id as string });
  const pending = (
    await f.pool.query(
      "SELECT id,version FROM public.promotion_transfers WHERE rollover_id=$1 AND status='pending'",
      [row.id ?? ""],
    )
  ).rows;
  expect(pending).toHaveLength(1);
  const promotionId = String(pending[0].id);
  const list = successResponseSchema(promotionTransferListSchema).parse(
    await (
      await f.request(
        `/schools/${to.orgId}/promotion-transfers?direction=in`,
        "GET",
        undefined,
        to.token,
      )
    ).json(),
  ).data;
  expect(list.total).toBe(1);
  expect(list.items[0]?.allowedActions).toContain("confirm");

  const confirmRes = await f.request(
    `/schools/${to.orgId}/promotion-transfers/${promotionId}/confirm`,
    "POST",
    {
      version: list.items[0]?.version ?? 0,
      classId: toClassId,
      studentNo: "T2027009",
    },
    to.token,
    v7(),
  );
  expect(confirmRes.status, await confirmRes.clone().text()).toBe(200);
  const confirmed = successResponseSchema(promotionTransferSchema).parse(
    await confirmRes.json(),
  ).data;
  expect(confirmed.status).toBe("approved");
  const students = await toSchoolDb.db
    .select()
    .from(toSchoolDb.t.students)
    .where(isNull(toSchoolDb.t.students.deletedAt));
  expect(students).toHaveLength(1);
  expect(students[0]?.studentNo).toBe("T2027009");
  const enrollments = await toSchoolDb.db
    .select()
    .from(toSchoolDb.t.studentEnrollments)
    .where(
      and(
        eq(toSchoolDb.t.studentEnrollments.studentId, students[0]?.id ?? ""),
        isNull(toSchoolDb.t.studentEnrollments.deletedAt),
      ),
    );
  expect(enrollments).toHaveLength(1);
  const idx = (
    await f.pool.query(
      "SELECT school_id,status FROM public.student_index WHERE student_id=$1 AND deleted_at IS NULL",
      [students[0]?.id ?? ""],
    )
  ).rows;
  expect(idx[0]?.school_id).toBe(to.orgId);
  expect(idx[0]?.status).toBe("studying");
  expect(graduated.id).toBeTruthy();

  // 本地 outbox 已产生 promotion.confirm.local，重复确认不重复建档
  const { DataSourceRegistry } = await import("../../src/database/registry.js");
  const localEvents = (
    await f.app
      .get(DataSourceRegistry)
      .get("remote")
      .pool.query(
        "SELECT payload FROM public.outbox_events WHERE topic='audit.recorded'",
      )
  ).rows;
  expect(
    localEvents.some(
      (e: { payload: { audit?: { action?: string } } }) =>
        e.payload?.audit?.action === "promotion.confirm.local",
    ),
  ).toBe(true);
  const again = await f.request(
    `/schools/${to.orgId}/promotion-transfers/${promotionId}/confirm`,
    "POST",
    {
      version: confirmed.version,
      classId: toClassId,
      studentNo: "T2027009",
    },
    to.token,
    v7(),
  );
  expect(again.status).not.toBe(200);
  const studentsAfter = await toSchoolDb.db
    .select()
    .from(toSchoolDb.t.students)
    .where(isNull(toSchoolDb.t.students.deletedAt));
  expect(studentsAfter).toHaveLength(1);
});
