import {
  type CreateRopeBox,
  type CreateRopeDevice,
  type CreateRopeSession,
  createRopeBoxSchema,
  createRopeDeviceSchema,
  createRopeSessionSchema,
  type DockRopeDevice,
  deleteRopeDeviceSchema,
  dockRopeDeviceSchema,
  type PersonalBindRopeDevice,
  personalBindRopeDeviceSchema,
  type RopeBox,
  type RopeDevice,
  type RopeSession,
  type UnbindRopeDevice,
  type UpdateRopeBox,
  type UpdateRopeDevice,
  unbindRopeDeviceSchema,
  updateRopeBoxSchema,
  updateRopeDeviceSchema,
} from "@smart-sport/contracts";
import type { FormSchema } from "../../../shared/components/schema-form/types";

/** 删除设备只有 version 一个字段，契约未单独导出类型别名。 */
export type DeleteRopeDevice = { version: number };

/** 设备页弹窗目标：箱与绳共用一个入口，按 mode 分流表单。 */
export type RopeDeviceTarget =
  | { mode: "create-box" }
  | { mode: "update-box"; id: string }
  | { mode: "create-device" }
  | { mode: "update-device"; id: string }
  | { mode: "delete-device"; id: string }
  | { mode: "bind-device"; id: string }
  | { mode: "unbind-device"; id: string }
  | { mode: "dock-device"; id: string }
  | { mode: "qr-device"; id: string };

export type RopeSessionTarget =
  | { mode: "create" }
  | { mode: "update"; id: string }
  | { mode: "detail"; id: string }
  | { mode: "sync"; id: string };

export const ropeDeviceStatusOptions = [
  { value: "idle", label: "空闲" },
  { value: "in_use", label: "使用中" },
  { value: "low_battery", label: "电量低" },
  { value: "offline", label: "离线" },
  { value: "maintenance", label: "故障报修" },
] as const;

export function ropeDeviceStatusLabel(status: RopeDevice["status"]) {
  return (
    ropeDeviceStatusOptions.find((o) => o.value === status)?.label ?? status
  );
}

export const ropeDockStatusOptions = [
  { value: "docked", label: "已回箱" },
  { value: "undocked", label: "未回箱" },
] as const;

export const ropeOwnershipOptions = [
  { value: "school_pool", label: "学校公用" },
  { value: "personal", label: "学生个人" },
] as const;

export const ropeDeviceKindOptions = [
  { value: "hardware", label: "硬件跳绳" },
  { value: "phone_sim", label: "手机模拟" },
] as const;

export const ropeSessionStatusOptions = [
  { value: "draft", label: "待准备" },
  { value: "ready", label: "已就绪" },
  { value: "running", label: "进行中" },
  { value: "paused", label: "已暂停" },
  { value: "finished", label: "已结束" },
  { value: "locked", label: "已锁定" },
] as const;

export function ropeSessionStatusLabel(status: RopeSession["status"]) {
  return (
    ropeSessionStatusOptions.find((o) => o.value === status)?.label ?? status
  );
}

export const ropeSessionTypeOptions = [
  { value: "practice", label: "练习" },
  { value: "test", label: "测试" },
  { value: "competition", label: "比赛" },
] as const;

export const ropeSessionModeOptions = [
  { value: "countdown_60", label: "60 秒计时" },
  { value: "countdown_120", label: "120 秒计时" },
  { value: "free", label: "自由练" },
  { value: "target_count", label: "目标计数" },
] as const;

export function formatShanghaiDateTime(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

/**
 * 表单校验直接复用 contracts：前端只把空串规范成 null，
 * personal 归属与负责人组合、标识唯一等跨字段规则由服务端裁决。
 */
function nullableText(value: unknown): string | null | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function nullableNumber(value: unknown): number | null | undefined {
  if (value === "" || value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function ropeBoxCreateSchema(): FormSchema<CreateRopeBox> {
  return {
    safeParse(input: unknown) {
      const values = record(input);
      return createRopeBoxSchema.safeParse({
        boxCode: values.boxCode,
        name: values.name,
        location: nullableText(values.location),
        capacity: nullableNumber(values.capacity) ?? 0,
      });
    },
  };
}

export function ropeBoxUpdateSchema(): FormSchema<UpdateRopeBox> {
  return {
    safeParse(input: unknown) {
      const values = record(input);
      return updateRopeBoxSchema.safeParse({
        name: values.name,
        location: nullableText(values.location),
        capacity: nullableNumber(values.capacity),
        version: values.version,
      });
    },
  };
}

export function ropeDeviceCreateSchema(): FormSchema<CreateRopeDevice> {
  return {
    safeParse(input: unknown) {
      const values = record(input);
      return createRopeDeviceSchema.safeParse({
        deviceSn: values.deviceSn,
        qrToken: values.qrToken,
        rfidUid: nullableText(values.rfidUid),
        deviceKind: values.deviceKind,
        ownership: values.ownership,
        boxId: values.boxId === "" ? null : values.boxId,
        slotNo: nullableNumber(values.slotNo),
        ownerStudentId:
          values.ownerStudentId === "" ? null : values.ownerStudentId,
        battery: nullableNumber(values.battery),
        status: values.status === "" ? undefined : values.status,
        dockStatus: values.dockStatus === "" ? undefined : values.dockStatus,
      });
    },
  };
}

export function ropeDeviceUpdateSchema(): FormSchema<UpdateRopeDevice> {
  return {
    safeParse(input: unknown) {
      const values = record(input);
      return updateRopeDeviceSchema.safeParse({
        deviceSn: values.deviceSn,
        qrToken: values.qrToken,
        rfidUid: nullableText(values.rfidUid),
        deviceKind: values.deviceKind,
        ownership: values.ownership,
        boxId: values.boxId === "" ? null : values.boxId,
        slotNo: nullableNumber(values.slotNo),
        ownerStudentId:
          values.ownerStudentId === "" ? null : values.ownerStudentId,
        battery: nullableNumber(values.battery),
        status: values.status,
        dockStatus: values.dockStatus,
        version: values.version,
      });
    },
  };
}

export function ropeDeviceDeleteSchema(): FormSchema<DeleteRopeDevice> {
  return deleteRopeDeviceSchema;
}

export function ropePersonalBindSchema(): FormSchema<PersonalBindRopeDevice> {
  return personalBindRopeDeviceSchema;
}

export function ropeUnbindSchema(): FormSchema<UnbindRopeDevice> {
  return unbindRopeDeviceSchema;
}

export function ropeDockSchema(): FormSchema<DockRopeDevice> {
  return dockRopeDeviceSchema;
}

export function ropeSessionCreateSchema(): FormSchema<CreateRopeSession> {
  return {
    safeParse(input: unknown) {
      const values = record(input);
      const classIds = normalizeClassIds(values.classIds);
      return createRopeSessionSchema.safeParse({
        academicYearId: values.academicYearId,
        semesterId: values.semesterId,
        sessionType: values.sessionType || "practice",
        title: values.title,
        mode: values.mode || "free",
        targetValue:
          values.mode === "target_count"
            ? nullableNumber(values.targetValue)
            : null,
        classIds,
      });
    },
  };
}

function record(input: unknown): Record<string, unknown> {
  return typeof input === "object" && input !== null
    ? (input as Record<string, unknown>)
    : {};
}

/** 班级多选值：字符串数组直接用，单串按逗号拆（表单编辑态回显兼容）。 */
export function normalizeClassIds(value: unknown): string[] {
  if (Array.isArray(value))
    return value.filter(
      (item): item is string => typeof item === "string" && item !== "",
    );
  if (typeof value === "string" && value !== "")
    return value.split(",").filter(Boolean);
  return [];
}

export function canSyncRopeSession(status: RopeSession["status"]) {
  return status === "finished" || status === "locked";
}

export function ropeQrPayload(
  device: Pick<RopeDevice, "qrToken" | "deviceSn">,
) {
  return device.qrToken || device.deviceSn;
}

export function ropeBoxLabel(box: RopeBox | undefined) {
  return box ? `${box.name}（${box.boxCode}）` : "—";
}
