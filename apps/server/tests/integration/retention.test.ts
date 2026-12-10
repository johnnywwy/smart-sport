import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it } from "vitest";
import { DataSourceRegistry } from "../../src/database/registry.js";
import { createRetentionService } from "../../src/modules/foundation/retention/index.js";
import {
  ParamsRepository,
  ParamsService,
} from "../../src/modules/platform/params/index.js";
import { schoolDataScopeFixture } from "../helpers/school-data-scope.js";

let f: Awaited<ReturnType<typeof schoolDataScopeFixture>>;
let sources: DataSourceRegistry;
const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY);

beforeAll(async () => {
  f = await schoolDataScopeFixture();
  const connectionString = f.pool.options.connectionString;
  if (!connectionString) throw new Error("缺少测试数据库");
  sources = new DataSourceRegistry({
    DATABASE_URL: connectionString,
    EXTRA_DATASOURCES: {},
  });
  // 保留清理依赖系统参数初始化。
  await new ParamsService(
    new ParamsRepository(sources.get().db),
  ).onModuleInit();
}, 120000);
afterAll(async () => {
  await sources?.onApplicationShutdown();
  await f?.stop();
}, 30000);

it("公开库按保留期删除终态超期行并写审计，待处理与未超期行保留", async () => {
  const user = v7();
  await f.pool.query(
    "INSERT INTO public.users(id,username,real_name,password_hash) VALUES($1,$2,'保留测试','x')",
    [user, user],
  );
  const oldHandledTodo = v7();
  const freshHandledTodo = v7();
  const pendingTodo = v7();
  const insertTodo = async (id: string, status: string, updatedAt: Date) => {
    await f.pool.query(
      `INSERT INTO public.todos(id,no,type,title,assignee_org_id,required_permission,ref_type,ref_id,status,handled_by,handled_at,comment,updated_at)
       VALUES($1,$2,'subscription_review','测试待办',$3,'platform:subscription:approve','subscription_request',$4,$5,$6,$7,$8,$9)`,
      [
        id,
        v7(),
        f.admin.orgId,
        v7(),
        status,
        status === "pending" ? null : f.admin.identityId,
        status === "pending" ? null : updatedAt,
        status === "rejected" ? "驳回原因" : null,
        updatedAt,
      ],
    );
  };
  await insertTodo(oldHandledTodo, "approved", daysAgo(400));
  await insertTodo(freshHandledTodo, "approved", daysAgo(10));
  await insertTodo(pendingTodo, "pending", daysAgo(400));

  const oldRead = v7();
  const freshRead = v7();
  const unread = v7();
  const insertNote = async (id: string, readAt: Date | null) => {
    await f.pool.query(
      "INSERT INTO public.notifications(id,user_id,identity_id,client,category,title,content,read_at) VALUES($1,$2,$3,'admin','system','保留测试','内容',$4)",
      [id, user, f.admin.identityId, readAt],
    );
  };
  await insertNote(oldRead, daysAgo(200));
  await insertNote(freshRead, daysAgo(10));
  await insertNote(unread, null);

  const oldPublished = v7();
  const pendingEvent = v7();
  await f.pool.query(
    "INSERT INTO public.outbox_events(id,topic,payload,status,attempts,published_at,next_retry_at) VALUES($1,'subscription.changed','{}','published',1,$2,NULL)",
    [oldPublished, daysAgo(10)],
  );
  await f.pool.query(
    "INSERT INTO public.outbox_events(id,topic,payload,status,attempts,next_retry_at) VALUES($1,'subscription.changed','{}','pending',0,$2)",
    [pendingEvent, daysAgo(10)],
  );

  const oldLogin = v7();
  const freshLogin = v7();
  await f.pool.query(
    "INSERT INTO public.login_logs(id,user_id,username_input,result,created_at) VALUES($1,$2,'保留测试','success',$3),($4,$2,'保留测试','success',$5)",
    [oldLogin, user, daysAgo(400), freshLogin, daysAgo(10)],
  );

  const service = createRetentionService(sources);
  const result = await service.reconcile();
  expect(result.failedSchools).toEqual([]);
  expect(result.public.handledTodos).toBe(1);
  expect(result.public.readNotifications).toBe(1);
  expect(result.public.publishedOutboxEvents).toBe(1);
  expect(result.public.loginLogs).toBe(1);

  const todoRows = (
    await f.pool.query("SELECT id FROM public.todos WHERE id = ANY($1)", [
      [oldHandledTodo, freshHandledTodo, pendingTodo],
    ])
  ).rows.map((row: { id: string }) => row.id);
  expect(todoRows).toEqual([freshHandledTodo, pendingTodo]);
  const noteRows = (
    await f.pool.query(
      "SELECT id FROM public.notifications WHERE id = ANY($1)",
      [[oldRead, freshRead, unread]],
    )
  ).rows.map((row: { id: string }) => row.id);
  expect(noteRows.sort()).toEqual([freshRead, unread].sort());
  const eventRows = (
    await f.pool.query(
      "SELECT id FROM public.outbox_events WHERE id = ANY($1)",
      [[oldPublished, pendingEvent]],
    )
  ).rows.map((row: { id: string }) => row.id);
  expect(eventRows).toEqual([pendingEvent]);
  const loginRows = (
    await f.pool.query("SELECT id FROM public.login_logs WHERE id = ANY($1)", [
      [oldLogin, freshLogin],
    ])
  ).rows.map((row: { id: string }) => row.id);
  expect(loginRows).toEqual([freshLogin]);

  const audits = (
    await f.pool.query(
      "SELECT changes FROM public.audit_logs WHERE action='retention.purged' AND target_type='retention'",
    )
  ).rows;
  expect(audits.length).toBeGreaterThanOrEqual(1);
  expect(
    audits.some(
      (row: { changes: { handledTodos?: number } }) =>
        row.changes.handledTodos === 1,
    ),
  ).toBe(true);

  // 再次执行无新增删除。
  const again = await service.reconcile();
  expect(again.public.handledTodos).toBe(0);
  expect(again.public.readNotifications).toBe(0);
});

it("学校库软删除超期行硬删，未超期与在用行保留", async () => {
  const school = await f.school();
  const collegeId = v7();
  const freshCollegeId = v7();
  const activeCollegeId = v7();
  await school.db.insert(school.t.colleges).values([
    { id: collegeId, name: "过期学院", deletedAt: daysAgo(40) },
    { id: freshCollegeId, name: "未过期学院", deletedAt: daysAgo(2) },
    { id: activeCollegeId, name: "在用学院" },
  ]);
  const service = createRetentionService(sources);
  const result = await service.reconcile();
  expect(result.failedSchools).toEqual([]);
  expect(result.schoolRows).toBe(1);
  const rows = await school.db
    .select({ id: school.t.colleges.id })
    .from(school.t.colleges);
  expect(rows.map((row: { id: string }) => row.id).sort()).toEqual(
    [freshCollegeId, activeCollegeId].sort(),
  );
  const audits = (
    await f.pool.query(
      "SELECT changes FROM public.audit_logs WHERE action='retention.purged' AND school_id=$1",
      [school.schoolId],
    )
  ).rows;
  expect(audits).toHaveLength(1);
  expect(audits[0].changes.colleges).toBe(1);
});
