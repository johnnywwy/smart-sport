import {
  studentMutationResultSchema,
  successResponseSchema,
  transferCapabilitiesSchema,
  transferListSchema,
  transferSchema,
} from "@smart-sport/contracts";
import { and, eq, isNull } from "drizzle-orm";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it } from "vitest";
import { DataSourceRegistry } from "../../src/database/registry.js";
import { MemberCredentials } from "../../src/infra/crypto/member-credentials.js";
import { createTransferTimeoutService } from "../../src/modules/school/transfers/index.js";
import { schoolDataScopeFixture } from "../helpers/school-data-scope.js";

let f: Awaited<ReturnType<typeof schoolDataScopeFixture>>;
beforeAll(async () => {
  f = await schoolDataScopeFixture();
}, 120000);
afterAll(async () => {
  await f?.stop();
}, 30000);

/** 测试角色默认只放 class / teaching-class / student，转学单独提权。 */
async function grantTransfer(roleId: string) {
  await f.pool.query(
    "UPDATE public.role_grants SET level='manage' WHERE role_id=$1 AND app_code='school' AND feature_code='transfer'",
    [roleId],
  );
}

async function setup(startYear = 2026, idNo = "330106201205101231") {
  const year = await f.calendar(startYear);
  await f.pool.query(
    "UPDATE public.academic_years SET is_current=false,status='draft' WHERE is_current=true",
  );
  await f.pool.query(
    "UPDATE public.academic_years SET is_current=true,status='current' WHERE id=$1",
    [year.academicYearId],
  );
  const from = await f.school({ "2": 3 });
  const to = await f.school({ "2": 3 });
  const fromAdmin = await f.actor(from.schoolId);
  const toAdmin = await f.actor(to.schoolId);
  await grantTransfer(
    await f.role(fromAdmin.identityId, from.schoolId, "all", "manage"),
  );
  await grantTransfer(
    await f.role(toAdmin.identityId, to.schoolId, "all", "manage"),
  );
  const calendar = `academicYearId=${year.academicYearId}&semesterId=${year.semesterId}`;
  const fromClass = (await f.classes(from, [2024]))[0] as string;
  const toClass = (await f.classes(to, [2024]))[0] as string;
  return {
    year,
    from,
    to,
    fromAdmin,
    toAdmin,
    calendar,
    fromClass,
    toClass,
    idNo,
  };
}

async function seedOriginStudent(ctx: Awaited<ReturnType<typeof setup>>) {
  const response = await f.request(
    `/schools/${ctx.from.schoolId}/students?${ctx.calendar}`,
    "POST",
    {
      studentNo: "S2026001",
      name: "张小明",
      gender: 1,
      birthday: "2012-05-10T00:00:00.000Z",
      idType: "resident_id",
      idNo: ctx.idNo,
      classId: ctx.fromClass,
    },
    ctx.fromAdmin.token,
    v7(),
  );
  expect(response.status).toBe(201);
  return successResponseSchema(studentMutationResultSchema).parse(
    await response.json(),
  ).data;
}

function apply(ctx: Awaited<ReturnType<typeof setup>>, studentNo = "T2026001") {
  return f.request(
    `/schools/${ctx.to.schoolId}/transfers`,
    "POST",
    {
      idType: "resident_id",
      idNo: ctx.idNo,
      studentName: "张小明",
      gender: 1,
      birthday: "2012-05-10T00:00:00.000Z",
      classId: ctx.toClass,
      studentNo,
    },
    ctx.toAdmin.token,
    v7(),
  );
}

it("目标学校发起、原学校同意后原校转出、新校建档、索引迁移，待办同步完成", async () => {
  const ctx = await setup();
  const origin = await seedOriginStudent(ctx);

  const response = await apply(ctx);
  expect(response.status, JSON.stringify(await response.clone().json())).toBe(
    201,
  );
  const transfer = successResponseSchema(transferSchema).parse(
    await response.json(),
  ).data;
  expect(transfer.status).toBe("pending");
  expect(transfer.maskedIdNo).not.toContain(ctx.idNo);
  expect(transfer.allowedActions.length).toBe(0);

  // 目标学校在转入列表可见并能撤回，原学校在转出列表可见并能处理
  const inbound = successResponseSchema(transferListSchema).parse(
    await (
      await f.request(
        `/schools/${ctx.to.schoolId}/transfers?direction=in`,
        "GET",
        undefined,
        ctx.toAdmin.token,
      )
    ).json(),
  ).data;
  expect(inbound.total).toBe(1);
  expect(inbound.items[0]?.allowedActions).toEqual(["cancel"]);
  const outbound = successResponseSchema(transferListSchema).parse(
    await (
      await f.request(
        `/schools/${ctx.from.schoolId}/transfers?direction=out`,
        "GET",
        undefined,
        ctx.fromAdmin.token,
      )
    ).json(),
  ).data;
  expect(outbound.total).toBe(1);
  expect(outbound.items[0]?.allowedActions).toEqual(["approve", "reject"]);
  expect(outbound.items[0]?.direction).toBe("out");

  // 默认“全部方向”合并两侧，并按当前学校判定每条申请方向
  const all = successResponseSchema(transferListSchema).parse(
    await (
      await f.request(
        `/schools/${ctx.from.schoolId}/transfers`,
        "GET",
        undefined,
        ctx.fromAdmin.token,
      )
    ).json(),
  ).data;
  expect(all.total).toBe(1);
  expect(all.items[0]?.direction).toBe("out");

  // 新增能力按动作单独返回，查看范围不能放大为发起权限
  const caps = successResponseSchema(transferCapabilitiesSchema).parse(
    await (
      await f.request(
        `/schools/${ctx.to.schoolId}/transfers/options`,
        "GET",
        undefined,
        ctx.toAdmin.token,
      )
    ).json(),
  ).data;
  expect(caps.canCreate).toBe(true);

  // 待办落在原学校：由待办中心直接处理应回到同一套业务动作
  const todos = await f.pool.query(
    "SELECT id FROM public.todos WHERE ref_id=$1",
    [transfer.id],
  );
  expect(todos.rowCount).toBe(1);
  const todoId = String(todos.rows[0].id);
  const todoList = await f.request(
    "/todos?tab=pending",
    "GET",
    undefined,
    ctx.fromAdmin.token,
  );
  expect(todoList.status).toBe(200);
  const approvedTodo = await f.request(
    `/todos/${todoId}/approve`,
    "POST",
    {
      version: 0,
    },
    ctx.fromAdmin.token,
  );
  expect(
    approvedTodo.status,
    JSON.stringify(await approvedTodo.clone().json()),
  ).toBe(200);

  const transferRowResult = await f.pool.query(
    "SELECT status FROM public.transfer_requests WHERE id=$1",
    [transfer.id],
  );
  expect(
    (transferRowResult.rows[0] as { status: string } | undefined)?.status,
  ).toBe("approved");

  // 原校学生转出，新校建档，索引指向新学校
  const [originRow] = await ctx.from.db
    .select()
    .from(ctx.from.t.students)
    .where(eq(ctx.from.t.students.id, origin.id));
  expect(originRow?.status).toBe("transferred_out");
  const [newRow] = await ctx.to.db
    .select()
    .from(ctx.to.t.students)
    .where(
      and(
        eq(ctx.to.t.students.idCardHash, originRow?.idCardHash ?? ""),
        isNull(ctx.to.t.students.deletedAt),
      ),
    );
  expect(newRow?.status).toBe("studying");
  expect(newRow?.studentNo).toBe("T2026001");
  const indexResult = await f.pool.query(
    "SELECT school_id, student_id, status FROM public.student_index WHERE id_hash=$1 AND deleted_at IS NULL",
    [f.app.get(MemberCredentials).idCardHash("resident_id", ctx.idNo)],
  );
  const indexRow = indexResult.rows[0] as
    | { school_id: string; student_id: string; status: string }
    | undefined;
  expect(indexRow?.status).toBe("studying");
  expect(indexRow?.school_id).toBe(ctx.to.schoolId);
  expect(indexRow?.student_id).toBe(newRow?.id);

  const todoResult = await f.pool.query(
    "SELECT status, handled_by FROM public.todos WHERE id=$1",
    [todoId],
  );
  const todoRow = todoResult.rows[0] as
    | { status: string; handled_by: string | null }
    | undefined;
  expect(todoRow?.status).toBe("approved");
  expect(todoRow?.handled_by).toBe(ctx.fromAdmin.identityId);

  // 重复发起：该学生已在新校在读，不能再转
  const again = await apply(ctx, "T2026002");
  expect(again.status).toBe(409);
});

it("原学校拒绝后不建档，发起方收到通知，可再次发起", async () => {
  const ctx = await setup(2027, "330106201205101232");
  await seedOriginStudent(ctx);
  const transfer = successResponseSchema(transferSchema).parse(
    await (await apply(ctx)).json(),
  ).data;
  const rejected = await f.request(
    `/schools/${ctx.from.schoolId}/transfers/${transfer.id}/reject`,
    "POST",
    { version: transfer.version, comment: "材料不全" },
    ctx.fromAdmin.token,
  );
  expect(rejected.status, JSON.stringify(await rejected.clone().json())).toBe(
    200,
  );
  const result = successResponseSchema(transferSchema).parse(
    await rejected.json(),
  ).data;
  expect(result.status).toBe("rejected");
  expect(result.comment).toBe("材料不全");

  const students = await ctx.to.db
    .select()
    .from(ctx.to.t.students)
    .where(isNull(ctx.to.t.students.deletedAt));
  expect(students.length).toBe(0);
  const notice = await f.pool.query(
    "SELECT title FROM public.notifications WHERE identity_id=$1 AND category='system'",
    [ctx.toAdmin.identityId],
  );
  expect(notice.rowCount).toBe(1);
  const todoResult = await f.pool.query(
    "SELECT status FROM public.todos WHERE ref_id=$1",
    [transfer.id],
  );
  const todo = todoResult.rows[0] as { status: string } | undefined;
  expect(todo?.status).toBe("rejected");
});

it("发起方撤回后原学校待办取消，40 天未处理由超时任务关闭并通知", async () => {
  const ctx = await setup(2028, "330106201205101233");
  await seedOriginStudent(ctx);
  const first = successResponseSchema(transferSchema).parse(
    await (await apply(ctx, "T2026003")).json(),
  ).data;
  const cancelled = await f.request(
    `/schools/${ctx.to.schoolId}/transfers/${first.id}/cancel`,
    "POST",
    { version: first.version },
    ctx.toAdmin.token,
  );
  expect(cancelled.status).toBe(200);
  expect(
    successResponseSchema(transferSchema).parse(await cancelled.json()).data
      .status,
  ).toBe("cancelled");
  const cancelledTodoResult = await f.pool.query(
    "SELECT status FROM public.todos WHERE ref_id=$1",
    [first.id],
  );
  const cancelledTodo = cancelledTodoResult.rows[0] as
    | { status: string }
    | undefined;
  expect(cancelledTodo?.status).toBe("cancelled");

  const second = successResponseSchema(transferSchema).parse(
    await (await apply(ctx, "T2026004")).json(),
  ).data;
  await f.pool.query(
    "UPDATE public.transfer_requests SET created_at=now()-interval '8 days' WHERE id=$1",
    [second.id],
  );
  const timeout = createTransferTimeoutService(f.app.get(DataSourceRegistry));
  const reminded = await timeout.reconcile();
  expect(reminded.reminded).toBe(1);
  expect(reminded.closed).toBe(0);
  const reminder = await f.pool.query(
    "SELECT title FROM public.notifications WHERE identity_id=$1 AND title LIKE '转学申请待处理%'",
    [ctx.fromAdmin.identityId],
  );
  expect(reminder.rowCount).toBe(1);

  await f.pool.query(
    "UPDATE public.transfer_requests SET created_at=now()-interval '40 days' WHERE id=$1",
    [second.id],
  );
  const closed = await timeout.reconcile();
  expect(closed.closed).toBe(1);
  const closedRowResult = await f.pool.query(
    "SELECT status FROM public.transfer_requests WHERE id=$1",
    [second.id],
  );
  expect(
    (closedRowResult.rows[0] as { status: string } | undefined)?.status,
  ).toBe("expired");
  const closedTodoResult = await f.pool.query(
    "SELECT status FROM public.todos WHERE ref_id=$1",
    [second.id],
  );
  const closedTodo = closedTodoResult.rows[0] as { status: string } | undefined;
  expect(closedTodo?.status).toBe("cancelled");
});
