import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it } from "vitest";
import { schoolDataScopeFixture } from "../helpers/school-data-scope.js";

let f: Awaited<ReturnType<typeof schoolDataScopeFixture>>;
beforeAll(async () => {
  f = await schoolDataScopeFixture({ remoteDatasource: true });
}, 120000);
afterAll(async () => {
  await f?.stop();
}, 30000);

const cq = (term: { academicYearId: string; semesterId: string }) =>
  new URLSearchParams({
    academicYearId: term.academicYearId,
    semesterId: term.semesterId,
  }).toString();

it("独立数据源行政班与院系写入落本地 outbox", async () => {
  // 大学校：学段 1-4 含大学(4)
  const school = await f.school(
    { "1": 6, "2": 3, "3": 3, "4": 4 },
    { datasource: "remote" },
  );
  const term = await f.calendar(2026);
  const admin = await f.actor(school.schoolId);
  await f.role(admin.identityId, school.schoolId, "all", "manage");
  const query = cq(term);

  // 行政班新增
  const classRes = await f.request(
    `/schools/${school.schoolId}/classes?${query}`,
    "POST",
    { stage: 2, entryYear: 2024, classNo: 1 },
    admin.token,
    v7(),
  );
  expect(classRes.status).toBe(201);

  // 学院新增
  const collegeRes = await f.request(
    `/schools/${school.schoolId}/colleges`,
    "POST",
    { name: "体育学院", sort: 1 },
    admin.token,
    v7(),
  );
  expect(collegeRes.status).toBe(201);

  // 远程库审计事件至少两条（班级 + 学院）
  const { DataSourceRegistry } = await import("../../src/database/registry.js");
  const sources = f.app.get(DataSourceRegistry);
  const n = (
    await sources
      .get("remote")
      .pool.query(
        "SELECT count(*)::int AS n FROM public.outbox_events WHERE topic='audit.recorded'",
      )
  ).rows[0].n;
  expect(n).toBeGreaterThanOrEqual(2);
});
