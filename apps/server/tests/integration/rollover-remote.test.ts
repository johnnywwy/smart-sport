import {
  rolloverSchema,
  rolloverViewSchema,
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

it("独立数据源学年切换执行与撤回落本地事务", async () => {
  await f.pool.query(
    "UPDATE public.academic_years SET is_current=false,status='closed' WHERE is_current=true",
  );
  await f.pool.query(
    "UPDATE public.semesters SET is_current=false WHERE is_current=true",
  );
  const school = await f.seed("school", "school-admin");
  const stamp = String(Math.floor(Math.random() * 100000000)).padStart(8, "0");
  await f.pool.query(
    "INSERT INTO public.school_profiles(school_id,school_code,stages,stage_years,nature) VALUES($1,$2,$3,$4,'公办')",
    [school.orgId, `72${stamp}`, [1], { "1": 6 }],
  );
  const migrator = f.app.get(TenantMigrator);
  const provision = await migrator.provisionSchool(school.orgId, {
    datasource: "remote",
  });
  expect(provision.status).toBe("active");
  const currentId = await seedYear(2026, true);
  const targetId = await seedYear(2027, false);
  const tenants = f.app.get(TenantService);
  const remote = await tenants.forSchool(school.orgId);
  expect(remote.datasourceKey).toBe("remote");
  const classId = v7();
  await remote.db.insert(remote.t.classes).values({
    id: classId,
    stage: 1,
    entryYear: 2026,
    classNo: 1,
    status: 1,
  });
  const graduId = v7();
  await remote.db.insert(remote.t.classes).values({
    id: graduId,
    stage: 1,
    entryYear: 2021,
    classNo: 1,
    status: 1,
  });
  async function student(cls: string, no: string, suffix: string) {
    // 学生写入在独立数据源按规格暂不开放，测试直接在远程库与平台索引播种。
    const id = v7();
    const indexId = v7();
    const hash = "a".repeat(60) + suffix + stamp.slice(0, 2);
    await remote.db.insert(remote.t.students).values({
      id,
      studentNo: no,
      name: `学生${no}`,
      gender: 1,
      birthday: new Date("2012-05-10T00:00:00.000Z"),
      idType: "resident_id",
      idCardEnc: "enc-test-ciphertext",
      idCardHash: hash.slice(0, 64),
      classId: cls,
      status: "studying",
      studentIndexId: indexId,
    });
    await remote.db.insert(remote.t.studentEnrollments).values({
      id: v7(),
      studentId: id,
      academicYearId: currentId,
      classId: cls,
    });
    await f.pool.query(
      "INSERT INTO public.student_index(id,id_hash,school_id,student_id,status,history) VALUES($1,$2,$3,$4,'studying',$5::jsonb)",
      [
        indexId,
        hash.slice(0, 64),
        school.orgId,
        id,
        JSON.stringify([
          {
            schoolId: school.orgId,
            studentId: id,
            status: "studying",
            at: new Date().toISOString(),
          },
        ]),
      ],
    );
    return { id };
  }
  const promoting = await student(classId, "R1", "01");
  const graduating = await student(graduId, "R2", "02");
  const runRes = await f.request(
    `/schools/${school.orgId}/rollover/run`,
    "POST",
    { academicYearId: targetId, options: { retained: [] } },
    school.token,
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
  const execution = f.app.get(RolloverExecutionService);
  const ref = { datasource: "default", eventId: refRow.id as string };
  await execution.run(ref);
  await execution.run(ref);
  const view = successResponseSchema(rolloverViewSchema).parse(
    await (
      await f.request(
        `/schools/${school.orgId}/rollover`,
        "GET",
        undefined,
        school.token,
      )
    ).json(),
  ).data;
  expect(view.rollover?.status, JSON.stringify(view.rollover)).toBe("done");
  const enrolls = await remote.db
    .select()
    .from(remote.t.studentEnrollments)
    .where(
      and(
        eq(remote.t.studentEnrollments.academicYearId, targetId),
        isNull(remote.t.studentEnrollments.deletedAt),
      ),
    );
  expect(enrolls.map((e) => e.studentId)).toEqual([promoting.id]);
  const [g] = await remote.db
    .select()
    .from(remote.t.students)
    .where(eq(remote.t.students.id, graduating.id));
  expect(g?.status).toBe("graduated");
  const idx = (
    await f.pool.query(
      "SELECT status FROM public.student_index WHERE student_id=$1 AND school_id=$2",
      [graduating.id, school.orgId],
    )
  ).rows;
  expect(idx[0]?.status).toBe("graduated");

  // 远程库本地 outbox 已产生 rollover 本地审计事件（平台库无同名直写）
  const { DataSourceRegistry } = await import("../../src/database/registry.js");
  const remoteEvents = (
    await f.app
      .get(DataSourceRegistry)
      .get("remote")
      .pool.query(
        "SELECT payload FROM public.outbox_events WHERE topic='audit.recorded'",
      )
  ).rows;
  expect(
    remoteEvents.some(
      (e: { payload: { audit?: { action?: string } } }) =>
        e.payload?.audit?.action === "school.rollover.local",
    ),
  ).toBe(true);

  // 撤回：远程业务行回滚、平台索引恢复、批次回到 undone（视图无记录）
  const doneView = successResponseSchema(rolloverViewSchema).parse(
    await (
      await f.request(
        `/schools/${school.orgId}/rollover`,
        "GET",
        undefined,
        school.token,
      )
    ).json(),
  ).data;
  expect(doneView.rollover?.status).toBe("done");
  const undoRes = await f.request(
    `/schools/${school.orgId}/rollover/undo`,
    "POST",
    { version: doneView.rollover?.version ?? 0 },
    school.token,
    v7(),
  );
  expect(undoRes.status, await undoRes.clone().text()).toBe(202);
  const undoRow = successResponseSchema(rolloverSchema).parse(
    await undoRes.json(),
  ).data;
  const undoRefRow = (
    await f.pool.query(
      "SELECT id FROM public.outbox_events WHERE topic='rollover.undo.requested' AND payload->>'recordId'=$1",
      [undoRow.id ?? ""],
    )
  ).rows[0];
  await execution.undo({
    datasource: "default",
    eventId: undoRefRow.id as string,
  });
  await execution.undo({
    datasource: "default",
    eventId: undoRefRow.id as string,
  });
  const [gAfter] = await remote.db
    .select()
    .from(remote.t.students)
    .where(eq(remote.t.students.id, graduating.id));
  expect(gAfter?.status).toBe("studying");
  const enrollsAfter = await remote.db
    .select()
    .from(remote.t.studentEnrollments)
    .where(
      and(
        eq(remote.t.studentEnrollments.academicYearId, targetId),
        isNull(remote.t.studentEnrollments.deletedAt),
      ),
    );
  expect(enrollsAfter).toHaveLength(0);
  const idxAfter = (
    await f.pool.query(
      "SELECT status FROM public.student_index WHERE student_id=$1 AND school_id=$2 AND deleted_at IS NULL",
      [graduating.id, school.orgId],
    )
  ).rows;
  expect(idxAfter[0]?.status).toBe("studying");
});
