import assert from "node:assert/strict";
import test from "node:test";
import {
  autoRopeLeaseSchema,
  createRopeBoxSchema,
  createRopeDeviceSchema,
  createRopeLeaseSchema,
  dockRopeDeviceSchema,
  personalBindRopeDeviceSchema,
  releaseRopeLeaseSchema,
  ropeBoxExample,
  ropeBoxSchema,
  ropeDeviceExample,
  ropeDeviceListQuerySchema,
  ropeDeviceSchema,
  ropeLeaseExample,
  ropeLeaseSchema,
  unbindRopeDeviceSchema,
} from "../dist/index.js";

test("跳绳设备契约示例与列表查询，标识必须是技术值", () => {
  assert.ok(ropeBoxSchema.safeParse(ropeBoxExample).success);
  assert.ok(ropeDeviceSchema.safeParse(ropeDeviceExample).success);
  assert.ok(ropeLeaseSchema.safeParse(ropeLeaseExample).success);
  assert.deepEqual(
    ropeDeviceListQuerySchema.parse({ keyword: " SN ", page: "2" }),
    { page: 2, pageSize: 20, keyword: "SN" },
  );
  assert.equal(
    ropeDeviceListQuerySchema.parse({ deleted: "true" }).deleted,
    true,
  );
  for (const q of [
    { boxId: "all" },
    { ownership: "mine" },
    { status: "broken" },
    { pageSize: 101 },
    { deleted: "1" },
  ])
    assert.equal(ropeDeviceListQuerySchema.safeParse(q).success, false);
});

test("箱与设备写入拒绝空值、越界字段和缺失版本", () => {
  assert.deepEqual(
    createRopeBoxSchema.parse({
      boxCode: " BOX-01 ",
      name: "一号箱",
      location: " 器材室 ",
    }),
    { boxCode: "BOX-01", name: "一号箱", location: "器材室", capacity: 0 },
  );
  assert.ok(
    createRopeDeviceSchema.safeParse({
      deviceSn: "SN-1",
      qrToken: "qr-1",
      deviceKind: "hardware",
      ownership: "school_pool",
    }).success,
  );
  for (const data of [
    { boxCode: " ", name: "箱" },
    { boxCode: "B", name: "箱", capacity: -1 },
    {
      boxCode: "B",
      name: "箱",
      schoolId: ropeBoxExample.id,
    },
  ])
    assert.equal(createRopeBoxSchema.safeParse(data).success, false);
  for (const data of [
    {
      deviceSn: " ",
      qrToken: "q",
      deviceKind: "hardware",
      ownership: "school_pool",
    },
    {
      deviceSn: "S",
      qrToken: "q",
      deviceKind: "hardware",
      ownership: "school_pool",
      battery: 101,
    },
    {
      deviceSn: "S",
      qrToken: "q",
      deviceKind: "hardware",
      ownership: "school_pool",
      slotNo: 0,
    },
  ])
    assert.equal(createRopeDeviceSchema.safeParse(data).success, false);
});

test("个人绑定、回箱与领绳契约拒绝多标识和非法动作", () => {
  assert.ok(
    personalBindRopeDeviceSchema.safeParse({
      studentId: ropeLeaseExample.studentId,
      version: 0,
    }).success,
  );
  assert.ok(unbindRopeDeviceSchema.safeParse({ version: 2 }).success);
  assert.equal(unbindRopeDeviceSchema.safeParse({}).success, false);
  assert.ok(
    dockRopeDeviceSchema.safeParse({ version: 1, dockStatus: "docked" })
      .success,
  );
  assert.equal(
    dockRopeDeviceSchema.safeParse({ version: 1, dockStatus: "undocked" })
      .success,
    false,
  );
  assert.ok(
    createRopeLeaseSchema.safeParse({
      qrToken: "qr-1",
      studentId: ropeLeaseExample.studentId,
      bindMethod: "face_qr",
    }).success,
  );
  for (const data of [
    {
      deviceId: ropeDeviceExample.id,
      qrToken: "q",
      studentId: ropeLeaseExample.studentId,
      bindMethod: "face_qr",
    },
    {
      deviceId: ropeDeviceExample.id,
      rfidUid: "r",
      studentId: ropeLeaseExample.studentId,
      bindMethod: "face_rfid",
    },
    {
      studentId: ropeLeaseExample.studentId,
      bindMethod: "face_qr",
      expiresInMinutes: 0,
    },
    {
      qrToken: "q",
      studentId: ropeLeaseExample.studentId,
      bindMethod: "scan",
    },
  ])
    assert.equal(createRopeLeaseSchema.safeParse(data).success, false);
  assert.ok(
    autoRopeLeaseSchema.safeParse({
      boxId: ropeBoxExample.id,
      studentId: ropeLeaseExample.studentId,
    }).success,
  );
  assert.equal(
    autoRopeLeaseSchema.safeParse({ boxId: ropeBoxExample.id }).success,
    false,
  );
  assert.ok(releaseRopeLeaseSchema.safeParse({}).success);
  assert.ok(releaseRopeLeaseSchema.safeParse({ version: 3 }).success);
});
