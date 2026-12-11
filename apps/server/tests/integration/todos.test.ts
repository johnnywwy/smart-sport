import {
  successResponseSchema,
  todoCountSchema,
  todoListSchema,
  todoSchema,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import {
  TodosRepository,
  TodosService,
} from "../../src/modules/foundation/todos/index.js";
import { IdentityContextService } from "../../src/modules/platform/identity-context/index.js";
import { roleManagementFixture } from "../helpers/role-management.js";

const PERMISSION = "platform:subscription:approve";
let f: Awaited<ReturnType<typeof roleManagementFixture>>;
let todos: TodosService, repository: TodosRepository;
beforeAll(async () => {
  f = await roleManagementFixture();
  todos = f.app.get(TodosService);
  repository = f.app.get(TodosRepository);
}, 120000);
afterAll(async () => {
  vi.restoreAllMocks();
  await f?.stop();
}, 30000);
beforeEach(async () => {
  await f.pool.query("DELETE FROM public.todos");
  await f.pool.query("DELETE FROM public.notifications");
  await f.pool.query("DELETE FROM public.audit_logs");
});

async function seed(input: {
  type?: string;
  title?: string;
  assigneeOrgId?: string;
  requiredPermission?: string;
  status?: string;
  createdBy?: string | null;
  handledBy?: string | null;
  handledAt?: Date | null;
  comment?: string | null;
  refType?: string;
  refId?: string;
}) {
  const id = v7();
  await f.pool.query(
    `INSERT INTO public.todos(id,no,type,title,assignee_org_id,required_permission,ref_type,ref_id,payload,status,handled_by,handled_at,comment,created_by)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
    [
      id,
      v7(),
      input.type ?? "subscription_review",
      input.title ?? "审核开通申请",
      input.assigneeOrgId ?? f.admin.orgId,
      input.requiredPermission ?? PERMISSION,
      input.refType ?? "subscription_request",
      input.refId ?? v7(),
      JSON.stringify({ schoolName: "示例学校" }),
      input.status ?? "pending",
      input.handledBy ?? null,
      input.handledAt ?? null,
      input.comment ?? null,
      input.createdBy === undefined ? f.admin.identityId : input.createdBy,
    ],
  );
  return id;
}
const code = async (response: Response) =>
  ((await response.json()) as { code: number }).code;
async function list(query = "", token = f.admin.token) {
  const response = await f.request(`/todos${query}`, "GET", undefined, token);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  return successResponseSchema(todoListSchema).parse(await response.json())
    .data;
}
async function count(token = f.admin.token) {
  const response = await f.request("/todos/count", "GET", undefined, token);
  expect(response.status).toBe(200);
  return successResponseSchema(todoCountSchema).parse(await response.json())
    .data;
}
async function decide(
  action: "approve" | "reject",
  id: string,
  body: unknown,
  token = f.admin.token,
) {
  const response = await f.request(
    `/todos/${id}/${action}`,
    "POST",
    body,
    token,
  );
  expect(response.status).toBe(200);
  return successResponseSchema(todoSchema).parse(await response.json()).data;
}

it("同组织两名管理员共享待办，一人处理后另一人看到已处理", async () => {
  const id = await seed({});
  const peer = await f.seed("company", "company-super-admin", f.admin.orgId);

  const first = await list();
  expect(first.total).toBe(1);
  expect(first.pendingCount).toBe(1);
  expect(first.items[0]?.allowedActions).toEqual(["approve", "reject"]);
  expect((await list("", peer.token)).total).toBe(1);

  const approved = await decide("approve", id, { version: 0 });
  expect(approved.status).toBe("approved");
  expect(approved.handledBy).toBe(f.admin.identityId);
  expect(approved.handledAt).not.toBeNull();
  expect(approved.allowedActions).toEqual([]);

  const done = await list("?tab=done", peer.token);
  expect(done.total).toBe(1);
  expect(done.items[0]?.status).toBe("approved");
  expect(done.items[0]?.handledBy).toBe(f.admin.identityId);
  expect((await list("", peer.token)).pendingCount).toBe(0);

  const again = await f.request(
    `/todos/${id}/approve`,
    "POST",
    { version: 1 },
    peer.token,
  );
  expect(again.status).toBe(409);
  expect(await code(again)).toBe(20401);
  const stale = await f.request(
    `/todos/${id}/reject`,
    "POST",
    { version: 0, comment: "重来" },
    peer.token,
  );
  expect(stale.status).toBe(409);
  expect(await code(stale)).toBe(90002);
});

it("跨组织按 404、缺所需权限按 403、过期按 409 分流", async () => {
  const other = await f.seed("company", "company-super-admin");
  const foreign = await seed({ assigneeOrgId: other.orgId });
  expect((await list()).total).toBe(0);
  const outOfScope = await f.request(`/todos/${foreign}/approve`, "POST", {
    version: 0,
  });
  expect(outOfScope.status).toBe(404);
  expect(await code(outOfScope)).toBe(90004);

  const viewer = await f.seed(
    "company",
    "company-readonly-auditor",
    f.admin.orgId,
  );
  const gated = await seed({});
  expect((await list("", viewer.token)).total).toBe(0);
  expect((await count(viewer.token)).pending).toBe(0);
  const forbidden = await f.request(
    `/todos/${gated}/approve`,
    "POST",
    { version: 0 },
    viewer.token,
  );
  expect(forbidden.status).toBe(403);
  expect(await code(forbidden)).toBe(11101);

  const expired = await seed({ status: "expired" });
  const late = await f.request(`/todos/${expired}/approve`, "POST", {
    version: 0,
  });
  expect(late.status).toBe(409);
  expect(await code(late)).toBe(20402);
});

it("驳回必须填写原因，交付确认待办由业务处理函数拦截自审并写审计", async () => {
  const initiator = await f.seed(
    "company",
    "company-super-admin",
    f.admin.orgId,
  );
  // tenant_delivery_confirm 已注册业务处理函数：拒绝发起人自审，他人处理走业务分支不发通用通知。
  const id = await seed({
    type: "tenant_delivery_confirm",
    createdBy: initiator.identityId,
    title: "学校库导出交付确认",
  });
  const bad = await f.request(`/todos/${id}/reject`, "POST", { version: 0 });
  expect(bad.status).toBe(400);

  const selfReject = await f.request(
    `/todos/${id}/reject`,
    "POST",
    { version: 0, comment: "材料不全" },
    initiator.token,
  );
  expect(selfReject.status).toBe(403);
  expect(await code(selfReject)).toBe(13004);

  const rejected = await decide("reject", id, {
    version: 0,
    comment: "材料不全",
  });
  expect(rejected.status).toBe("rejected");
  expect(rejected.comment).toBe("材料不全");
  expect(rejected.handledBy).toBe(f.admin.identityId);

  const notice = await f.pool.query(
    "SELECT title,content,identity_id,category FROM public.notifications WHERE user_id=$1",
    [initiator.userId],
  );
  expect(notice.rowCount).toBe(0);

  const audit = await f.pool.query(
    "SELECT action,target_id,org_id FROM public.audit_logs WHERE target_id=$1",
    [id],
  );
  expect(audit.rows[0]?.action).toBe("todo.reject");
  expect(audit.rows[0]?.org_id).toBe(f.admin.orgId);
});

it("计数接口按页签口径统计，mine 只含我发起的待办", async () => {
  const initiator = await f.seed(
    "company",
    "company-super-admin",
    f.admin.orgId,
  );
  await seed({ createdBy: initiator.identityId });
  await seed({});
  await seed({
    createdBy: initiator.identityId,
    status: "approved",
    handledBy: f.admin.identityId,
    handledAt: new Date(),
    comment: "已同意",
  });

  const admin = await count();
  expect(admin.pending).toBe(2);
  expect(admin.done).toBe(1);
  expect(admin.mine).toBe(1);

  const mine = await count(initiator.token);
  expect(mine.mine).toBe(2);
  const mineList = await list("?tab=mine", initiator.token);
  expect(mineList.total).toBe(2);
  expect(mineList.items.every((item) => item.status !== "rejected")).toBe(true);
});

it("业务模块通过内部服务分发待办并生成编号，同 ref 待处理不可重复", async () => {
  const contexts = f.app.get(IdentityContextService);
  const actor = await contexts.load(f.admin.identityId);
  const refId = v7();
  const row = await repository.transaction((tx) =>
    todos.create(actor, tx, {
      type: "tenant_delivery_confirm",
      title: "确认交付",
      assigneeOrgId: f.admin.orgId,
      requiredPermission: PERMISSION,
      refType: "onboarding",
      refId,
      payload: { plan: "basic" },
    }),
  );
  expect(row.no).toMatch(/^DB-\d{4}-\d{6}$/);
  const rows = await list();
  expect(rows.total).toBe(1);
  expect(rows.items[0]?.refType).toBe("onboarding");
  expect(rows.items[0]?.payload).toEqual({ plan: "basic" });

  await expect(
    repository.transaction((tx) =>
      todos.create(actor, tx, {
        type: "tenant_delivery_confirm",
        title: "确认交付",
        assigneeOrgId: f.admin.orgId,
        requiredPermission: PERMISSION,
        refType: "onboarding",
        refId,
      }),
    ),
  ).rejects.toThrow();
});
