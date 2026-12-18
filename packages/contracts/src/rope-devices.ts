import { z } from "zod";
import {
  idSchema,
  paginatedSchema,
  paginationQuerySchema,
  timestampSchema,
  versionSchema,
} from "./common.js";

/**
 * T-231 智能跳绳设备台账与动态领绳契约（spec 20 第 3.1/4.1/6 节）。
 * 归属与负责人组合（personal 必须有 ownerStudentId、school_pool 不得有）、
 * 设备标识三选一等跨字段规则在服务端校验，契约只做形状与取值域校验。
 */
export const ropeSchoolParamsSchema = z.strictObject({ schoolId: idSchema });
export const ropeParamsSchema = ropeSchoolParamsSchema.extend({
  id: idSchema,
});
export const ropeSessionParamsSchema = ropeSchoolParamsSchema.extend({
  sessionId: idSchema,
});
export const ropeLeaseParamsSchema = ropeSessionParamsSchema.extend({
  leaseId: idSchema,
});

export const ropeDeviceKindSchema = z.enum(["hardware", "phone_sim"]);
export const ropeOwnershipSchema = z.enum(["school_pool", "personal"]);
export const ropeDeviceStatusSchema = z.enum([
  "idle",
  "in_use",
  "low_battery",
  "offline",
  "maintenance",
]);
export const ropeDockStatusSchema = z.enum(["docked", "undocked"]);
export const ropeBindMethodSchema = z.enum([
  "face_rfid",
  "face_qr",
  "manual_qr",
  "auto_order",
  "phone_sim",
]);
export const ropeReleaseReasonSchema = z.enum([
  "session_ended",
  "docked_in_box",
  "timeout",
  "reassigned",
  "manual",
]);

const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) =>
  z.string().trim().min(1).max(max).optional().nullable();
const deletedQuery = z
  .enum(["true", "false"])
  .transform((v) => v === "true")
  .optional();

export const ropeBoxListQuerySchema = z.strictObject({
  ...paginationQuerySchema.shape,
  keyword: z.string().trim().max(100).optional(),
});
export const createRopeBoxSchema = z.strictObject({
  boxCode: text(64),
  name: text(100),
  location: optionalText(200),
  capacity: z.int().min(0).max(100000).default(0),
});
export const updateRopeBoxSchema = z.strictObject({
  name: text(100),
  location: optionalText(200),
  capacity: z.int().min(0).max(100000),
  version: versionSchema,
});
export const ropeBoxMutationResultSchema = z.strictObject({
  id: idSchema,
  version: versionSchema,
});
export const ropeBoxAllowedActionSchema = z.enum(["update"]);
export const ropeBoxSchema = z.strictObject({
  id: idSchema,
  boxCode: text(64),
  name: text(100),
  location: z.string().max(200).nullable(),
  capacity: z.int().min(0).max(100000),
  version: versionSchema,
  deletedAt: timestampSchema.nullable().optional(),
  allowedActions: z.array(ropeBoxAllowedActionSchema),
});
export const ropeBoxListSchema = paginatedSchema(ropeBoxSchema);

export const ropeDeviceListQuerySchema = z.strictObject({
  ...paginationQuerySchema.shape,
  keyword: z.string().trim().max(100).optional(),
  boxId: idSchema.optional(),
  ownership: ropeOwnershipSchema.optional(),
  deviceKind: ropeDeviceKindSchema.optional(),
  status: ropeDeviceStatusSchema.optional(),
  dockStatus: ropeDockStatusSchema.optional(),
  ownerStudentId: idSchema.optional(),
  deleted: deletedQuery,
});
const deviceFields = {
  deviceSn: text(64),
  qrToken: text(128),
  rfidUid: optionalText(64),
  deviceKind: ropeDeviceKindSchema,
  ownership: ropeOwnershipSchema,
  boxId: idSchema.optional().nullable(),
  slotNo: z.int().min(1).max(100000).optional().nullable(),
  ownerStudentId: idSchema.optional().nullable(),
  battery: z.int().min(0).max(100).optional().nullable(),
};
export const createRopeDeviceSchema = z.strictObject({
  ...deviceFields,
  status: ropeDeviceStatusSchema.optional(),
  dockStatus: ropeDockStatusSchema.optional(),
});
export const updateRopeDeviceSchema = z.strictObject({
  ...deviceFields,
  status: ropeDeviceStatusSchema,
  dockStatus: ropeDockStatusSchema,
  version: versionSchema,
});
export const personalBindRopeDeviceSchema = z.strictObject({
  studentId: idSchema,
  version: versionSchema,
});

export const claimPersonalRopeSchema = z.strictObject({
  code: z.string().trim().min(2).max(128),
  studentId: idSchema.optional(),
});
export type ClaimPersonalRope = z.infer<typeof claimPersonalRopeSchema>;
export const deleteRopeDeviceSchema = z.strictObject({
  version: versionSchema,
});
export const unbindRopeDeviceSchema = z.strictObject({
  version: versionSchema,
});
export const dockRopeDeviceSchema = z.strictObject({
  version: versionSchema,
  dockStatus: z.literal("docked"),
});
export const ropeDeviceMutationResultSchema = ropeBoxMutationResultSchema;
export const ropeDeviceAllowedActionSchema = z.enum([
  "update",
  "delete",
  "bind",
  "unbind",
  "dock",
]);
export const ropeDeviceSchema = z.strictObject({
  id: idSchema,
  deviceSn: text(64),
  qrToken: text(128),
  rfidUid: z.string().max(64).nullable(),
  deviceKind: ropeDeviceKindSchema,
  ownership: ropeOwnershipSchema,
  boxId: idSchema.nullable(),
  slotNo: z.int().min(1).max(100000).nullable(),
  ownerStudentId: idSchema.nullable(),
  dockStatus: ropeDockStatusSchema,
  status: ropeDeviceStatusSchema,
  battery: z.int().min(0).max(100).nullable(),
  ownerStudentName: z.string().nullable().optional(),
  lastSeenAt: timestampSchema.nullable(),
  version: versionSchema,
  deletedAt: timestampSchema.nullable().optional(),
  allowedActions: z.array(ropeDeviceAllowedActionSchema),
});
export const ropeDeviceListSchema = paginatedSchema(ropeDeviceSchema);

export const createRopeLeaseSchema = z
  .strictObject({
    deviceId: idSchema.optional(),
    qrToken: text(128).optional(),
    rfidUid: text(64).optional(),
    studentId: idSchema,
    bindMethod: ropeBindMethodSchema,
    expiresInMinutes: z.int().min(1).max(1440).default(60),
  })
  .superRefine((value, ctx) => {
    const identifiers = [value.deviceId, value.qrToken, value.rfidUid].filter(
      (v) => v !== undefined,
    ).length;
    if (identifiers !== 1)
      ctx.addIssue({
        code: "custom",
        path: ["deviceId"],
        message: "设备标识必须且只能提供一个",
      });
  });
export const autoRopeLeaseSchema = z.strictObject({
  boxId: idSchema,
  studentId: idSchema,
  expiresInMinutes: z.int().min(1).max(1440).default(60),
});
export const releaseRopeLeaseSchema = z.strictObject({
  version: versionSchema.optional(),
});
export const ropeLeaseAllowedActionSchema = z.enum(["release"]);
export const ropeLeaseSchema = z.strictObject({
  id: idSchema,
  deviceId: idSchema,
  deviceSn: text(64),
  studentId: idSchema,
  sessionId: idSchema.nullable(),
  bindMethod: ropeBindMethodSchema,
  boundAt: timestampSchema,
  expiresAt: timestampSchema,
  releasedAt: timestampSchema.nullable(),
  releaseReason: ropeReleaseReasonSchema.nullable(),
  version: versionSchema,
  allowedActions: z.array(ropeLeaseAllowedActionSchema),
});
export const ropeLeaseMutationResultSchema = ropeBoxMutationResultSchema;

export type RopeBoxListQuery = z.infer<typeof ropeBoxListQuerySchema>;
export type CreateRopeBox = z.infer<typeof createRopeBoxSchema>;
export type UpdateRopeBox = z.infer<typeof updateRopeBoxSchema>;
export type RopeDeviceListQuery = z.infer<typeof ropeDeviceListQuerySchema>;
export type CreateRopeDevice = z.infer<typeof createRopeDeviceSchema>;
export type UpdateRopeDevice = z.infer<typeof updateRopeDeviceSchema>;
export type PersonalBindRopeDevice = z.infer<
  typeof personalBindRopeDeviceSchema
>;
export type UnbindRopeDevice = z.infer<typeof unbindRopeDeviceSchema>;
export type DockRopeDevice = z.infer<typeof dockRopeDeviceSchema>;
export type CreateRopeLease = z.infer<typeof createRopeLeaseSchema>;
export type AutoRopeLease = z.infer<typeof autoRopeLeaseSchema>;
export type ReleaseRopeLease = z.infer<typeof releaseRopeLeaseSchema>;
export type RopeBox = z.infer<typeof ropeBoxSchema>;
export type RopeDevice = z.infer<typeof ropeDeviceSchema>;
export type RopeLease = z.infer<typeof ropeLeaseSchema>;

export const ropeOverviewSchema = z.strictObject({
  devices: z.strictObject({
    total: z.int().min(0),
    idle: z.int().min(0),
    inUse: z.int().min(0),
    lowBattery: z.int().min(0),
    maintenance: z.int().min(0),
    personal: z.int().min(0),
  }),
  sessions: z.strictObject({
    total: z.int().min(0),
    finished: z.int().min(0),
    running: z.int().min(0),
    totalRecords: z.int().min(0),
    avgJumps: z.int().min(0),
    passRate: z.int().min(0).max(100),
  }),
  classRankings: z.array(
    z.strictObject({
      classId: idSchema,
      className: z.string().min(1),
      participantCount: z.int().min(0),
      avgJumps: z.int().min(0),
      maxJumps: z.int().min(0),
      passRate: z.int().min(0).max(100),
    }),
  ),
  studentLeaderboard: z.array(
    z.strictObject({
      studentId: idSchema,
      studentName: z.string().min(1),
      className: z.string().min(1),
      bestJumps: z.int().min(0),
      rpmPeak: z.int().min(0),
    }),
  ),
  alertDevices: z.array(
    z.strictObject({
      id: idSchema,
      deviceSn: z.string().min(1),
      boxName: z.string().nullable(),
      slotNo: z.int().nullable(),
      status: ropeDeviceStatusSchema,
      battery: z.int().nullable(),
    }),
  ),
});
export type RopeOverview = z.infer<typeof ropeOverviewSchema>;

export const ropeBoxExample: RopeBox = {
  id: "01955635-2780-7000-8000-000000000101",
  boxCode: "BOX-01",
  name: "体育馆充电箱一号",
  location: "体育馆器材室",
  capacity: 30,
  version: 0,
  allowedActions: ["update"],
};
export const ropeDeviceExample: RopeDevice = {
  id: "01955635-2780-7000-8000-000000000102",
  deviceSn: "SN-ROPE-0001",
  qrToken: "qr-token-0001",
  rfidUid: "RFID-0001",
  deviceKind: "hardware",
  ownership: "school_pool",
  boxId: ropeBoxExample.id,
  slotNo: 1,
  ownerStudentId: null,
  dockStatus: "docked",
  status: "idle",
  battery: 100,
  lastSeenAt: null,
  version: 0,
  allowedActions: ["update", "delete", "bind", "dock"],
};
export const ropeLeaseExample: RopeLease = {
  id: "01955635-2780-7000-8000-000000000103",
  deviceId: ropeDeviceExample.id,
  deviceSn: ropeDeviceExample.deviceSn,
  studentId: "01955635-2780-7000-8000-000000000104",
  sessionId: "01955635-2780-7000-8000-000000000105",
  bindMethod: "face_qr",
  boundAt: "2026-09-01T08:00:00+08:00",
  expiresAt: "2026-09-01T09:00:00+08:00",
  releasedAt: null,
  releaseReason: null,
  version: 0,
  allowedActions: ["release"],
};
