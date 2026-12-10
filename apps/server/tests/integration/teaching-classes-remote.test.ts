import {
  auditOutboxEventInputSchema,
  successResponseSchema,
  teachingClassMutationResultSchema,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it } from "vitest";
import { DataSourceRegistry } from "../../src/database/registry.js";
import {
  AuditOutboxConsumer,
  createOutboxServices,
} from "../../src/modules/foundation/outbox/index.js";
import { schoolDataScopeFixture } from "../helpers/school-data-scope.js";

let f: Awaited<ReturnType<typeof schoolDataScopeFixture>>;
beforeAll(async () => {
  f = await schoolDataScopeFixture({ remoteDatasource: true });
}, 120000);
afterAll(async () => {
  await f?.stop();
}, 30000);

const calendarQuery = (term: { academicYearId: string; semesterId: string }) =>
  new URLSearchParams({
    academicYearId: term.academicYearId,
    semesterId: term.semesterId,
  }).toString();

it("独立数据源教学班写入落本地 outbox，平台消费者幂等回写审计", async () => {
  const school = await f.school({ "2": 3 }, { datasource: "remote" });
  const term = await f.calendar(2026);
  const admin = await f.actor(school.schoolId);
  await f.role(admin.identityId, school.schoolId, "all", "manage");
  const query = calendarQuery(term);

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

  // 本地库已有业务行
  const row = await school.db.select().from(school.t.teachingClasses);
  expect(row.map((r) => r.id)).toContain(created.id);

  // 本地 outbox 已产生 audit.recorded 事件（远程库）
  const sources = f.app.get(DataSourceRegistry);
  const remotePool = sources.get("remote").pool;
  const events = (
    await remotePool.query(
      "SELECT topic,school_id,payload FROM public.outbox_events WHERE topic='audit.recorded' ORDER BY created_at",
    )
  ).rows;
  expect(events.length).toBeGreaterThan(0);
  const parsed = auditOutboxEventInputSchema.parse({
    topic: events[0].topic,
    schoolId: events[0].school_id,
    payload: events[0].payload,
  });
  expect(parsed.payload.audit.action).toBe("teaching-class.create");
  expect(parsed.payload.audit.schoolId).toBe(school.schoolId);

  // 平台库尚未有该审计（尚未消费）——直接用消费者幂等写入两次，只应有一行
  const services = createOutboxServices(sources);
  const consumer = new AuditOutboxConsumer();
  const eventId = parsed.payload.recordId;
  const reference = { datasource: "remote", eventId };
  // 用真实 outbox 消费路径：读取事件行 id 作为 reference.eventId
  const eventRow = (
    await remotePool.query(
      "SELECT id FROM public.outbox_events WHERE topic='audit.recorded' ORDER BY created_at LIMIT 1",
    )
  ).rows[0];
  const run = () =>
    services.consumer.consume(
      "default",
      "audit.platform",
      "audit.recorded",
      {
        datasource: "remote",
        eventId: eventRow.id,
      },
      (tx, event) => consumer.handle(tx, event),
    );
  const first = await run();
  expect(first.duplicate).toBe(false);
  const second = await run();
  expect(second.duplicate).toBe(true);

  const audits = (
    await f.pool.query("SELECT action FROM public.audit_logs WHERE id=$1", [
      eventId,
    ])
  ).rows;
  expect(audits).toEqual([{ action: "teaching-class.create" }]);

  // 更新与删除同样走独立数据源（回归守卫不再返回 13004）
  const updateRes = await f.request(
    `/schools/${school.schoolId}/teaching-classes/${created.id}?${query}`,
    "PATCH",
    { name: "初三篮球选修A组", version: created.version },
    admin.token,
    v7(),
  );
  expect(updateRes.status).toBe(200);
  const deleteRes = await f.request(
    `/schools/${school.schoolId}/teaching-classes/${created.id}?${query}`,
    "DELETE",
    { version: created.version + 1 },
    admin.token,
    v7(),
  );
  expect(deleteRes.status).toBe(200);

  const after = (
    await remotePool.query(
      "SELECT count(*)::int AS n FROM public.outbox_events WHERE topic='audit.recorded'",
    )
  ).rows[0];
  expect(after.n).toBeGreaterThanOrEqual(3);
});
