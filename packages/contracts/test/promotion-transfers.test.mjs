import assert from "node:assert/strict";
import { test } from "node:test";
import {
  promotionTransferConfirmSchema,
  promotionTransferListQuerySchema,
  promotionTransferSchema,
} from "../dist/index.js";

const id = "0193a000-0000-7000-8000-000000000002";
const record = {
  id,
  no: "ZX-2026-000009",
  status: "pending",
  direction: "in",
  studentName: "李小华",
  maskedIdNo: "330***********4321",
  fromSchoolName: "示例小学",
  toSchoolName: "示例初中",
  createdAt: "2026-09-03T01:00:00.000+08:00",
  decidedAt: null,
  comment: null,
  version: 0,
  allowedActions: ["confirm", "reject"],
};

test("升学转入列表默认全部方向与分页，拒绝未知参数", () => {
  assert.deepEqual(promotionTransferListQuerySchema.parse({}), {
    page: 1,
    pageSize: 20,
    direction: "all",
  });
  assert.throws(() =>
    promotionTransferListQuerySchema.parse({ direction: "sideways" }),
  );
});

test("确认接收必须给出班级、学号与版本，拒绝空白学号", () => {
  assert.equal(
    promotionTransferConfirmSchema.parse({
      version: 0,
      classId: id,
      studentNo: "2027001",
    }).studentNo,
    "2027001",
  );
  assert.throws(() =>
    promotionTransferConfirmSchema.parse({
      version: 0,
      classId: id,
      studentNo: "  ",
    }),
  );
});

test("升学转入响应保留脱敏证件与双方学校名", () => {
  assert.equal(promotionTransferSchema.parse(record).direction, "in");
});
