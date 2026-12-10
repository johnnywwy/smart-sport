import assert from "node:assert/strict";
import { test } from "node:test";
import {
  todoApproveSchema,
  todoListQuerySchema,
  todoListSchema,
  todoRejectSchema,
  todoSchema,
  todoTypeSchema,
} from "../dist/index.js";

const id = "0193a000-0000-7000-8000-000000000001";
const todo = {
  id,
  no: "DB-2026-000321",
  type: "subscription_review",
  title: "审核开通申请",
  status: "pending",
  requiredPermission: "platform:subscription:approve",
  refType: "subscription_request",
  refId: id,
  payload: { schoolName: "示例学校" },
  handledBy: null,
  handledAt: null,
  comment: null,
  createdAt: "2026-12-03T01:00:00.000+08:00",
  version: 0,
  allowedActions: ["approve", "reject"],
};

test("待办列表默认待处理页签与分页，拒绝未知参数", () => {
  assert.deepEqual(todoListQuerySchema.parse({}), {
    page: 1,
    pageSize: 20,
    tab: "pending",
  });
  assert.equal(todoListQuerySchema.parse({ tab: "mine" }).tab, "mine");
  for (const input of [
    { tab: "all" },
    { assigneeOrgId: id },
    { pageSize: 101 },
  ])
    assert.equal(todoListQuerySchema.safeParse(input).success, false);
});

test("待办主体固定字段，未处理时没有处理人", () => {
  assert.deepEqual(todoSchema.parse(todo), todo);
  assert.equal(todoSchema.safeParse({ ...todo, ownerId: id }).success, false);
  assert.equal(
    todoSchema.safeParse({ ...todo, status: "archived" }).success,
    false,
  );
  const list = todoListSchema.parse({
    items: [todo],
    total: 1,
    page: 1,
    pageSize: 20,
    pendingCount: 1,
  });
  assert.equal(list.pendingCount, 1);
});

test("驳回必须带原因，通过可选附言且都要求版本", () => {
  assert.deepEqual(todoApproveSchema.parse({ version: 0 }), { version: 0 });
  assert.equal(
    todoApproveSchema.safeParse({ version: 0, comment: "  " }).success,
    false,
  );
  assert.equal(todoRejectSchema.safeParse({ version: 0 }).success, false);
  assert.deepEqual(
    todoRejectSchema.parse({ version: 0, comment: "材料缺失" }),
    {
      version: 0,
      comment: "材料缺失",
    },
  );
  assert.equal(
    todoRejectSchema.safeParse({ version: -1, comment: "x" }).success,
    false,
  );
});

test("代理商授权续期是合法待办类型，旧三类不变", () => {
  assert.equal(
    todoTypeSchema.parse("agent_grant_renewal"),
    "agent_grant_renewal",
  );
  assert.equal(
    todoTypeSchema.parse("subscription_review"),
    "subscription_review",
  );
  assert.equal(
    todoSchema.parse({ ...todo, type: "agent_grant_renewal" }).type,
    "agent_grant_renewal",
  );
});
