import type { Transfer } from "@smart-sport/contracts";
import { expect, it } from "vitest";
import { transferInfoFormSchema, transferStatusLabel } from "./transfers-state";

const row = (patch: Partial<Transfer>) =>
  ({ status: "pending", direction: "out", ...patch }) as Transfer;

it("待确认按方向区分等对方还是等本校", () => {
  expect(transferStatusLabel(row({ direction: "out" }))).toBe("待本校确认");
  expect(transferStatusLabel(row({ direction: "in" }))).toBe("等待对方确认");
  expect(transferStatusLabel(row({ status: "approved" }))).toBe("已同意");
  expect(transferStatusLabel(row({ status: "rejected" }))).toBe("已拒绝");
  expect(transferStatusLabel(row({ status: "expired" }))).toBe("已超时");
});

it("转入信息复用公共契约并补上证件类型与证件号", () => {
  const schema = transferInfoFormSchema("resident_id", "330106201909120000");
  const parsed = schema.safeParse({
    studentName: "李明轩",
    gender: 1,
    birthday: "2019-09-12",
    classId: "0193a000-0000-7000-8000-000000000001",
    studentNo: "20260101",
  });
  expect(parsed.success).toBe(true);
  if (parsed.success) {
    expect(parsed.data.idType).toBe("resident_id");
    expect(parsed.data.birthday).toBe("2019-09-12T00:00:00.000Z");
    expect(parsed.data.idNo).toBe("330106201909120000");
  }
  expect(
    schema.safeParse({
      studentName: "",
      gender: 1,
      birthday: "2019-09-12",
      classId: "0193a000-0000-7000-8000-000000000001",
      studentNo: "20260101",
    }).success,
  ).toBe(false);
});
