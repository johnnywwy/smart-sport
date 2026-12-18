import { describe, expect, it } from "vitest";
import { qrCells } from "./components/rope-qr-code/RopeQrCode";
import {
  canSyncRopeSession,
  normalizeClassIds,
  ropeDeviceCreateSchema,
  ropeDeviceUpdateSchema,
  ropeQrPayload,
  ropeSessionCreateSchema,
} from "./rope-state";

describe("后台跳绳表单口径（T-236）", () => {
  it("设备创建校验复用契约：二维码必填", () => {
    const result = ropeDeviceCreateSchema().safeParse({
      deviceSn: "ROPE-001",
      qrToken: "",
      deviceKind: "hardware",
      ownership: "school_pool",
      boxId: "",
      slotNo: "",
      ownerStudentId: "",
      battery: "",
    });
    expect(result.success).toBe(false);
  });

  it("设备更新把空串规范成 null，个人绳保留负责人", () => {
    const result = ropeDeviceUpdateSchema().safeParse({
      deviceSn: "ROPE-001",
      qrToken: "QR-001",
      rfidUid: "",
      deviceKind: "hardware",
      ownership: "personal",
      boxId: "",
      slotNo: "",
      ownerStudentId: "01900000-0000-7000-8000-000000000099",
      battery: "",
      status: "maintenance",
      dockStatus: "undocked",
      version: 2,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.rfidUid).toBeNull();
      expect(result.data.ownerStudentId).toBe(
        "01900000-0000-7000-8000-000000000099",
      );
    }
  });

  it("场次创建：目标计数模式必须有目标值，班级字符串可拆分", () => {
    expect(normalizeClassIds("a,b,c")).toEqual(["a", "b", "c"]);
    const result = ropeSessionCreateSchema().safeParse({
      academicYearId: "01900000-0000-7000-8000-000000000004",
      semesterId: "01900000-0000-7000-8000-000000000005",
      sessionType: "practice",
      title: "测试场",
      mode: "target_count",
      targetValue: "",
      classIds: ["01900000-0000-7000-8000-000000000006"],
    });
    expect(result.success).toBe(false);
  });

  it("只有 finished/locked 可转存，二维码载荷与方块图案确定", () => {
    expect(canSyncRopeSession("running")).toBe(false);
    expect(canSyncRopeSession("finished")).toBe(true);
    expect(ropeQrPayload({ qrToken: "QR-1", deviceSn: "SN-1" })).toBe("QR-1");
    expect(qrCells("QR-1")).toEqual(qrCells("QR-1"));
    expect(qrCells("QR-1")).not.toEqual(qrCells("QR-2"));
    expect(qrCells("QR-1")).toHaveLength(21 * 21);
  });
});
