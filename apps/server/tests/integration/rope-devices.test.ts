import {
  apiResponseSchema,
  ropeBoxListSchema,
  ropeBoxMutationResultSchema,
  ropeDeviceListSchema,
  ropeDeviceMutationResultSchema,
  ropeLeaseSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { eq } from "drizzle-orm";
import { v7 } from "uuid";
import { afterAll, beforeAll, expect, it } from "vitest";
import { DataSourceRegistry } from "../../src/database/registry.js";
import { TenantRepository } from "../../src/infra/tenant/index.js";
import { RopeLeaseTimeoutService } from "../../src/modules/school/rope/index.js";
import { RopeRepository } from "../../src/modules/school/rope/rope.repository.js";
import { schoolDataScopeFixture } from "../helpers/school-data-scope.js";

let f: Awaited<ReturnType<typeof schoolDataScopeFixture>>;
beforeAll(async () => {
  f = await schoolDataScopeFixture();
}, 120000);
afterAll(async () => {
  await f?.stop();
}, 30000);

const base = (schoolId: string, suffix = "") =>
  `/schools/${schoolId}/rope${suffix}`;

async function openRope(schoolId: string) {
  await f.pool.query(
    `INSERT INTO public.school_apps(id,school_id,app_code,start_date,end_date,source)
     SELECT $1,school_id,'rope',service_start,service_end,'contract' FROM public.school_subscriptions WHERE school_id=$2 AND deleted_at IS NULL
     ON CONFLICT(school_id,app_code) WHERE deleted_at IS NULL DO NOTHING`,
    [v7(), schoolId],
  );
}
async function grantManage(roleId: string) {
  await f.pool.query(
    "UPDATE public.role_grants SET level='manage' WHERE role_id=$1 AND app_code='rope'",
    [roleId],
  );
}
async function grantDeviceCustom(roleId: string, actions: string) {
  await f.pool.query(
    "UPDATE public.role_grants SET level='custom', actions=$2 WHERE role_id=$1 AND app_code='rope' AND feature_code='device'",
    [roleId, actions],
  );
  await f.pool.query(
    "UPDATE public.role_grants SET level='manage' WHERE role_id=$1 AND app_code='rope' AND feature_code IN ('session','competition')",
    [roleId],
  );
}
async function codeOf(res: Response) {
  return apiResponseSchema.parse(await res.json()).code;
}

it("充电箱与设备台账、重复标识、槽位冲突与容量校验", async () => {
  const school = await f.school({ "2": 3 });
  const admin = await f.actor(school.schoolId);
  const roleId = await f.role(
    admin.identityId,
    school.schoolId,
    "all",
    "manage",
  );
  await grantManage(roleId);
  // 未开通 rope 时应 13001
  const denied = await f.request(
    base(school.schoolId, "/devices"),
    "GET",
    undefined,
    admin.token,
  );
  expect(denied.status).toBe(403);
  expect(await codeOf(denied)).toBe(13001);

  await openRope(school.schoolId);
  const term = await f.calendar(2026);
  void term;

  const boxRes = await f.request(
    base(school.schoolId, "/boxes"),
    "POST",
    { boxCode: "BOX-01", name: "一号箱", capacity: 2 },
    admin.token,
    v7(),
  );
  expect(boxRes.status).toBe(201);
  const box = successResponseSchema(ropeBoxMutationResultSchema).parse(
    await boxRes.json(),
  ).data;

  const dupBox = await f.request(
    base(school.schoolId, "/boxes"),
    "POST",
    { boxCode: "BOX-01", name: "重复箱", capacity: 1 },
    admin.token,
    v7(),
  );
  expect(dupBox.status).toBe(400);
  expect(await codeOf(dupBox)).toBe(90001);

  const devBody = {
    deviceSn: "SN-ROPE-001",
    qrToken: "qr-001",
    rfidUid: "rfid-001",
    deviceKind: "hardware",
    ownership: "school_pool",
    boxId: box.id,
    slotNo: 1,
    battery: 90,
  };
  const devRes = await f.request(
    base(school.schoolId, "/devices"),
    "POST",
    devBody,
    admin.token,
    v7(),
  );
  expect(devRes.status).toBe(201);
  const dev = successResponseSchema(ropeDeviceMutationResultSchema).parse(
    await devRes.json(),
  ).data;

  const dupSn = await f.request(
    base(school.schoolId, "/devices"),
    "POST",
    { ...devBody, qrToken: "qr-other", rfidUid: "rfid-other", slotNo: 2 },
    admin.token,
    v7(),
  );
  expect(dupSn.status).toBe(400);
  expect(await codeOf(dupSn)).toBe(90001);

  const slotConflict = await f.request(
    base(school.schoolId, "/devices"),
    "POST",
    {
      ...devBody,
      deviceSn: "SN-ROPE-002",
      qrToken: "qr-002",
      rfidUid: "rfid-002",
      slotNo: 1,
    },
    admin.token,
    v7(),
  );
  expect(slotConflict.status).toBe(400);
  expect(await codeOf(slotConflict)).toBe(90001);

  const dev2Res = await f.request(
    base(school.schoolId, "/devices"),
    "POST",
    {
      ...devBody,
      deviceSn: "SN-ROPE-002",
      qrToken: "qr-002",
      rfidUid: "rfid-002",
      slotNo: 2,
    },
    admin.token,
    v7(),
  );
  expect(dev2Res.status).toBe(201);
  const dev2 = successResponseSchema(ropeDeviceMutationResultSchema).parse(
    await dev2Res.json(),
  ).data;

  const overCapacity = await f.request(
    base(school.schoolId, "/devices"),
    "POST",
    {
      ...devBody,
      deviceSn: "SN-ROPE-003",
      qrToken: "qr-003",
      rfidUid: "rfid-003",
      slotNo: 3,
    },
    admin.token,
    v7(),
  );
  expect(overCapacity.status).toBe(400);

  const list = await f.request(
    base(school.schoolId, "/devices"),
    "GET",
    undefined,
    admin.token,
  );
  expect(list.status).toBe(200);
  const parsed = successResponseSchema(ropeDeviceListSchema).parse(
    await list.json(),
  ).data;
  expect(parsed.total).toBe(2);
  expect(parsed.items.find((i) => i.id === dev.id)?.allowedActions).toContain(
    "update",
  );

  const boxList = await f.request(
    base(school.schoolId, "/boxes"),
    "GET",
    undefined,
    admin.token,
  );
  expect(
    successResponseSchema(ropeBoxListSchema).parse(await boxList.json()).data
      .total,
  ).toBe(1);

  // 无 create 权限：新 actor 无角色
  const noRole = await f.actor(school.schoolId);
  const forbidden = await f.request(
    base(school.schoolId, "/boxes"),
    "POST",
    { boxCode: "BOX-X", name: "无权箱", capacity: 1 },
    noRole.token,
    v7(),
  );
  expect(forbidden.status).toBe(403);
  expect(await codeOf(forbidden)).toBe(11101);

  // 跨校 404
  const other = await f.school({ "2": 3 });
  await openRope(other.schoolId);
  const cross = await f.request(
    base(other.schoolId, `/devices/${dev.id}`),
    "GET",
    undefined,
    admin.token,
  );
  expect(cross.status).toBe(404);
});

it("个人绑定、动态领绳互斥、回箱、惰性超时与 worker 超时释放", async () => {
  const school = await f.school({ "2": 3 });
  const admin = await f.actor(school.schoolId);
  const roleId = await f.role(
    admin.identityId,
    school.schoolId,
    "all",
    "manage",
  );
  await grantManage(roleId);
  await openRope(school.schoolId);
  const term = await f.calendar(2027);

  const classId = v7();
  await school.db
    .insert(school.t.classes)
    .values({ id: classId, stage: 2, entryYear: 2024, classNo: 1 });
  const [studentAId, studentBId] = await f.students(
    school,
    term.academicYearId,
    [classId, classId],
  );
  const studentA = studentAId as string;
  const studentB = studentBId as string;

  const boxRes = await f.request(
    base(school.schoolId, "/boxes"),
    "POST",
    { boxCode: "BOX-10", name: "体育馆箱", capacity: 10 },
    admin.token,
    v7(),
  );
  const box = successResponseSchema(ropeBoxMutationResultSchema).parse(
    await boxRes.json(),
  ).data;
  const mkDevice = async (sn: string, slot: number) => {
    const r = await f.request(
      base(school.schoolId, "/devices"),
      "POST",
      {
        deviceSn: sn,
        qrToken: `qr-${sn}`,
        rfidUid: `rfid-${sn}`,
        deviceKind: "hardware",
        ownership: "school_pool",
        boxId: box.id,
        slotNo: slot,
      },
      admin.token,
      v7(),
    );
    expect(r.status).toBe(201);
    return successResponseSchema(ropeDeviceMutationResultSchema).parse(
      await r.json(),
    ).data;
  };
  const devPersonal = await mkDevice("SN-P-001", 1);
  const devPool = await mkDevice("SN-P-002", 2);
  const devOff = await mkDevice("SN-P-003", 3);

  // 个人绑定成功与解绑
  const bindRes = await f.request(
    base(school.schoolId, `/devices/${devPersonal.id}/personal-bind`),
    "POST",
    { studentId: studentA, version: 0 },
    admin.token,
    v7(),
  );
  expect(bindRes.status).toBe(200);
  const bound = successResponseSchema(ropeDeviceMutationResultSchema).parse(
    await bindRes.json(),
  ).data;
  const unbindRes = await f.request(
    base(school.schoolId, `/devices/${devPersonal.id}/personal-bind`),
    "DELETE",
    { version: bound.version },
    admin.token,
  );
  expect(unbindRes.status).toBe(200);

  // 造两条场次：draft 与 running，class_ids 含测试班级
  const mkSession = async (status: string, title: string) => {
    const id = v7();
    await school.db.insert(school.t.ropeSessions).values({
      id,
      academicYearId: term.academicYearId,
      semesterId: term.semesterId,
      title,
      classIds: [classId],
      status: status as never,
      createdBy: admin.userId,
      updatedBy: admin.userId,
    });
    return id;
  };
  const draftSession = await mkSession("draft", "练习场次");
  const runningSession = await mkSession("running", "正式场次");
  const finishedSession = await mkSession("finished", "已结束场次");

  // offline 设备领绳 20703
  await school.db
    .update(school.t.ropeDevices)
    .set({ status: "offline" })
    .where(eq(school.t.ropeDevices.id, devOff.id));
  const offlineLease = await f.request(
    base(school.schoolId, `/sessions/${draftSession}/leases`),
    "POST",
    {
      qrToken: "qr-SN-P-003",
      studentId: studentA,
      bindMethod: "face_qr",
      expiresInMinutes: 30,
    },
    admin.token,
    v7(),
  );
  expect(offlineLease.status).toBe(400);
  expect(await codeOf(offlineLease)).toBe(20703);

  // 已结束场次领绳 20704
  const finishedLease = await f.request(
    base(school.schoolId, `/sessions/${finishedSession}/leases`),
    "POST",
    {
      qrToken: "qr-SN-P-002",
      studentId: studentA,
      bindMethod: "face_qr",
      expiresInMinutes: 30,
    },
    admin.token,
    v7(),
  );
  expect(finishedLease.status).toBe(409);
  expect(await codeOf(finishedLease)).toBe(20704);

  // 正常领绳
  const lease1Res = await f.request(
    base(school.schoolId, `/sessions/${draftSession}/leases`),
    "POST",
    {
      qrToken: "qr-SN-P-002",
      studentId: studentA,
      bindMethod: "face_qr",
      expiresInMinutes: 60,
    },
    admin.token,
    v7(),
  );
  expect(lease1Res.status).toBe(201);
  const lease1 = successResponseSchema(ropeLeaseSchema).parse(
    await lease1Res.json(),
  ).data;
  expect(lease1.deviceId).toBe(devPool.id);

  // draft 场次第二人领同一绳：自动 reassigned 后成功
  const lease2Res = await f.request(
    base(school.schoolId, `/sessions/${draftSession}/leases`),
    "POST",
    {
      qrToken: "qr-SN-P-002",
      studentId: studentB,
      bindMethod: "face_qr",
      expiresInMinutes: 60,
    },
    admin.token,
    v7(),
  );
  expect(lease2Res.status).toBe(201);
  const oldLease = (
    await school.db
      .select()
      .from(school.t.ropeDeviceLeases)
      .where(eq(school.t.ropeDeviceLeases.id, lease1.id))
  )[0];
  expect(oldLease?.releaseReason).toBe("reassigned");

  // running 场次领同一绳应 20702：先把当前租约场次改 running 模拟
  await school.db
    .update(school.t.ropeSessions)
    .set({ status: "running" })
    .where(eq(school.t.ropeSessions.id, draftSession));
  const leaseRunningRes = await f.request(
    base(school.schoolId, `/sessions/${runningSession}/leases`),
    "POST",
    {
      qrToken: "qr-SN-P-002",
      studentId: studentA,
      bindMethod: "face_qr",
      expiresInMinutes: 60,
    },
    admin.token,
    v7(),
  );
  expect(leaseRunningRes.status).toBe(409);
  expect(await codeOf(leaseRunningRes)).toBe(20702);
  await school.db
    .update(school.t.ropeSessions)
    .set({ status: "draft" })
    .where(eq(school.t.ropeSessions.id, draftSession));

  // 回箱 docked 释放
  const devNow = (
    await school.db
      .select()
      .from(school.t.ropeDevices)
      .where(eq(school.t.ropeDevices.id, devPool.id))
  )[0];
  const dockRes = await f.request(
    base(school.schoolId, `/devices/${devPool.id}/dock`),
    "POST",
    { version: devNow!.version, dockStatus: "docked" },
    admin.token,
    v7(),
  );
  expect(dockRes.status).toBe(200);
  const dockedLease = (
    await school.db
      .select()
      .from(school.t.ropeDeviceLeases)
      .where(eq(school.t.ropeDeviceLeases.deviceId, devPool.id))
      .orderBy(sqlDesc())
  ).find((l) => l.releaseReason === "docked_in_box");
  expect(dockedLease?.releaseReason).toBe("docked_in_box");

  // 惰性超时：造过期租约后领绳成功
  const expiredLeaseId = v7();
  await school.db.insert(school.t.ropeDeviceLeases).values({
    id: expiredLeaseId,
    deviceId: devPool.id,
    studentId: studentA,
    sessionId: draftSession,
    bindMethod: "face_qr",
    boundAt: new Date(Date.now() - 7200000),
    expiresAt: new Date(Date.now() - 3600000),
    createdBy: admin.userId,
    updatedBy: admin.userId,
  });
  await school.db
    .update(school.t.ropeDevices)
    .set({ status: "in_use" })
    .where(eq(school.t.ropeDevices.id, devPool.id));
  const lazyRes = await f.request(
    base(school.schoolId, `/sessions/${draftSession}/leases`),
    "POST",
    {
      qrToken: "qr-SN-P-002",
      studentId: studentB,
      bindMethod: "face_qr",
      expiresInMinutes: 60,
    },
    admin.token,
    v7(),
  );
  expect(lazyRes.status).toBe(201);
  const expiredRow = (
    await school.db
      .select()
      .from(school.t.ropeDeviceLeases)
      .where(eq(school.t.ropeDeviceLeases.id, expiredLeaseId))
  )[0];
  expect(expiredRow?.releaseReason).toBe("timeout");

  // worker 超时释放：把当前活跃租约改过期，再 reconcile
  const activeNow = (
    await school.db
      .select()
      .from(school.t.ropeDeviceLeases)
      .where(eq(school.t.ropeDeviceLeases.deviceId, devPool.id))
  ).find((l) => !l.releasedAt);
  await school.db
    .update(school.t.ropeDeviceLeases)
    .set({
      boundAt: new Date(Date.now() - 7200000),
      expiresAt: new Date(Date.now() - 3600000),
    })
    .where(eq(school.t.ropeDeviceLeases.id, activeNow!.id));
  const sources = f.app.get(DataSourceRegistry);
  const timeoutService = new RopeLeaseTimeoutService(
    new RopeRepository(sources),
    new TenantRepository(sources.get().db),
    f.tenants,
  );
  const first = await timeoutService.reconcile(new Date());
  expect(first.released).toBeGreaterThanOrEqual(1);
  const releasedRow = (
    await school.db
      .select()
      .from(school.t.ropeDeviceLeases)
      .where(eq(school.t.ropeDeviceLeases.id, activeNow!.id))
  )[0];
  expect(releasedRow?.releaseReason).toBe("timeout");
  const devAfter = (
    await school.db
      .select()
      .from(school.t.ropeDevices)
      .where(eq(school.t.ropeDevices.id, devPool.id))
  )[0];
  expect(devAfter?.status).toBe("idle");
  const second = await timeoutService.reconcile(new Date());
  expect(second.released).toBe(0);

  // 下课释放 releaseSessionLeases
  const lease3Res = await f.request(
    base(school.schoolId, `/sessions/${draftSession}/leases`),
    "POST",
    {
      qrToken: "qr-SN-P-002",
      studentId: studentA,
      bindMethod: "face_qr",
      expiresInMinutes: 60,
    },
    admin.token,
    v7(),
  );
  expect(lease3Res.status).toBe(201);
  const { RopeMutationsService } = await import(
    "../../src/modules/school/rope/rope-mutations.service.js"
  );
  const mutations = f.app.get(RopeMutationsService);
  const ctx = await f.app
    .get(
      (await import("../../src/modules/platform/identity-context/index.js"))
        .IdentityContextService,
    )
    .load(admin.identityId);
  const ended = await mutations.releaseSessionLeases(
    school.schoolId,
    draftSession,
    ctx,
    { traceId: v7(), ip: "127.0.0.1", userAgent: "test" },
  );
  expect(ended.released).toBeGreaterThanOrEqual(1);
  const devEnded = (
    await school.db
      .select()
      .from(school.t.ropeDevices)
      .where(eq(school.t.ropeDevices.id, devPool.id))
  )[0];
  expect(devEnded?.status).toBe("idle");
});

function sqlDesc() {
  // drizzle desc helper inline to avoid import cycle noise in test
  const { desc } = require("drizzle-orm");
  return desc("bound_at");
}

it("教师只有 view+bind 时台账新增拒绝、领绳与回箱可成功", async () => {
  const school = await f.school({ "2": 3 });
  const admin = await f.actor(school.schoolId);
  const adminRole = await f.role(
    admin.identityId,
    school.schoolId,
    "all",
    "manage",
  );
  await grantManage(adminRole);
  await openRope(school.schoolId);
  const term = await f.calendar(2028);
  const classId = v7();
  await school.db
    .insert(school.t.classes)
    .values({ id: classId, stage: 2, entryYear: 2024, classNo: 1 });
  const [studentId] = await f.students(school, term.academicYearId, [classId]);
  const student = studentId as string;

  // 造箱与公共绳（admin）
  const boxRes = await f.request(
    base(school.schoolId, "/boxes"),
    "POST",
    { boxCode: "BOX-T", name: "教师箱", capacity: 5 },
    admin.token,
    v7(),
  );
  const box = successResponseSchema(ropeBoxMutationResultSchema).parse(
    await boxRes.json(),
  ).data;
  const devRes = await f.request(
    base(school.schoolId, "/devices"),
    "POST",
    {
      deviceSn: "SN-T-001",
      qrToken: "qr-T-001",
      deviceKind: "hardware",
      ownership: "school_pool",
      boxId: box.id,
      slotNo: 1,
    },
    admin.token,
    v7(),
  );
  const dev = successResponseSchema(ropeDeviceMutationResultSchema).parse(
    await devRes.json(),
  ).data;
  const sessionId = v7();
  await school.db.insert(school.t.ropeSessions).values({
    id: sessionId,
    academicYearId: term.academicYearId,
    semesterId: term.semesterId,
    title: "教师场次",
    classIds: [classId],
    status: "draft",
    createdBy: admin.userId,
    updatedBy: admin.userId,
  });

  // 教师 actor：teacher-pe 本身自带 view+bind，但 fixture role 会新建自定义角色覆盖；用 seed 默认 teacher-pe 角色路径
  const teacher = await f.seed("teacher", "teacher-pe", school.schoolId);
  // seed 的 teacher-pe 已包含 rope device view+bind；台账新增应 403（无 create）
  const createDenied = await f.request(
    base(school.schoolId, "/devices"),
    "POST",
    {
      deviceSn: "SN-T-002",
      qrToken: "qr-T-002",
      deviceKind: "hardware",
      ownership: "school_pool",
    },
    teacher.token,
    v7(),
  );
  expect(createDenied.status).toBe(403);

  const leaseRes = await f.request(
    base(school.schoolId, `/sessions/${sessionId}/leases`),
    "POST",
    {
      qrToken: "qr-T-001",
      studentId: student,
      bindMethod: "face_qr",
      expiresInMinutes: 60,
    },
    teacher.token,
    v7(),
  );
  expect(leaseRes.status).toBe(201);

  const devNow = (
    await school.db
      .select()
      .from(school.t.ropeDevices)
      .where(eq(school.t.ropeDevices.id, dev.id))
  )[0];
  const dockRes = await f.request(
    base(school.schoolId, `/devices/${dev.id}/dock`),
    "POST",
    { version: devNow!.version, dockStatus: "docked" },
    teacher.token,
    v7(),
  );
  expect(dockRes.status).toBe(200);
});
