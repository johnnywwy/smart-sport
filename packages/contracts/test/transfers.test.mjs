import assert from "node:assert/strict";
import { test } from "node:test";
import {
  transferApproveSchema,
  transferCancelSchema,
  transferCreateSchema,
  transferListQuerySchema,
  transferListSchema,
  transferRejectSchema,
  transferSchema,
} from "../dist/index.js";

const id = "0193a000-0000-7000-8000-000000000001";
const transfer = {
  id,
  no: "ZX-2026-000007",
  status: "pending",
  direction: "out",
  studentName: "张小明",
  maskedIdNo: "110***********1234",
  fromSchoolName: "示例一中",
  toSchoolName: "示例二中",
  createdAt: "2026-12-03T01:00:00.000+08:00",
  decidedAt: null,
  comment: null,
  version: 0,
  allowedActions: ["approve", "reject"],
};

test("转学列表默认全部方向与分页，拒绝未知参数", () => {
  assert.deepEqual(transferListQuerySchema.parse({}), {
    page: 1,
    pageSize: 20,
    direction: "all",
  });
  assert.equal(
    transferListQuerySchema.parse({ direction: "out", status: "pending" })
      .direction,
    "out",
  );
  assert.equal(
    transferListQuerySchema.parse({ direction: "all" }).direction,
    "all",
  );
  for (const input of [
    { direction: "both" },
    { status: "draft" },
    { pageSize: 101 },
  ])
    assert.equal(transferListQuerySchema.safeParse(input).success, false);
});

test("发起转入必须带完整建档信息且证件号不为空", () => {
  const input = {
    idType: "resident_id",
    idNo: "110101201205101234",
    studentName: "张小明",
    gender: 1,
    birthday: "2012-05-10T00:00:00.000Z",
    classId: id,
    studentNo: "20260101",
  };
  assert.deepEqual(transferCreateSchema.parse(input), input);
  assert.equal(
    transferCreateSchema.safeParse({ ...input, idNo: "" }).success,
    false,
  );
  assert.equal(
    transferCreateSchema.safeParse({ ...input, gender: 3 }).success,
    false,
  );
  assert.equal(
    transferCreateSchema.safeParse({ ...input, extra: true }).success,
    false,
  );
});

test("转学主体固定字段，已处理时不再给动作", () => {
  assert.deepEqual(transferSchema.parse(transfer), transfer);
  assert.equal(
    transferSchema.safeParse({ ...transfer, idHash: "a".repeat(64) }).success,
    false,
  );
  const list = transferListSchema.parse({
    items: [
      {
        ...transfer,
        status: "approved",
        decidedAt: transfer.createdAt,
        comment: "同意",
        allowedActions: [],
      },
    ],
    total: 1,
    page: 1,
    pageSize: 20,
  });
  assert.equal(list.items[0].allowedActions.length, 0);
});

test("同意可附言、驳回必须原因、撤回只要版本", () => {
  assert.deepEqual(transferApproveSchema.parse({ version: 0 }), { version: 0 });
  assert.equal(transferRejectSchema.safeParse({ version: 0 }).success, false);
  assert.equal(
    transferApproveSchema.safeParse({ version: 0, comment: "  " }).success,
    false,
  );
  assert.deepEqual(transferCancelSchema.parse({ version: 3 }), { version: 3 });
  assert.equal(
    transferRejectSchema.safeParse({ version: 0, comment: "材料不全" }).success,
    true,
  );
});
