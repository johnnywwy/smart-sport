import {
  type CreateStudent,
  createStudentSchema,
  type Student,
  type StudentStatus,
  type UpdateStudent,
  updateStudentSchema,
} from "@smart-sport/contracts";
import type { FormSchema } from "../../../shared/components/schema-form/types";

export type StudentTarget =
  | { mode: "create" }
  | { mode: "update"; row: Student }
  | { mode: "delete"; row: Student };

export const studentGenderOptions = [
  { value: 1, label: "男" },
  { value: 2, label: "女" },
] as const;

export const studentStatusOptions = [
  { value: "studying", label: "在读" },
  { value: "suspended", label: "休学" },
  { value: "graduated", label: "毕业" },
  { value: "transferred_out", label: "转出" },
] as const;

export function studentGenderLabel(gender: 1 | 2) {
  return gender === 1 ? "男" : "女";
}

export function studentStatusLabel(status: StudentStatus) {
  if (status === "studying") return "在读";
  if (status === "suspended") return "休学";
  if (status === "graduated") return "毕业";
  return "转出";
}

export function formatBirthdayDate(iso: string) {
  return iso.slice(0, 10);
}

function toBirthdayIso(value: unknown) {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return `${trimmed}T00:00:00.000Z`;
  return trimmed;
}

function toGenderNumber(value: unknown) {
  if (value === 1 || value === "1") return 1;
  if (value === 2 || value === "2") return 2;
  return value;
}

export function studentCreateFormSchema(): FormSchema<CreateStudent> {
  return {
    safeParse: (input) => {
      const raw = (input ?? {}) as Record<string, unknown>;
      return createStudentSchema.safeParse({
        studentNo: raw.studentNo,
        name: raw.name,
        gender: toGenderNumber(raw.gender),
        birthday: toBirthdayIso(raw.birthday),
        idType: raw.idType,
        idNo: raw.idNo,
        classId: raw.classId,
      });
    },
  };
}

export function studentUpdateFormSchema(): FormSchema<UpdateStudent> {
  return {
    safeParse: (input) => {
      const raw = (input ?? {}) as Record<string, unknown>;
      const idNo = typeof raw.idNo === "string" ? raw.idNo.trim() : "";
      const idType = typeof raw.idType === "string" ? raw.idType.trim() : "";
      return updateStudentSchema.safeParse({
        version: raw.version,
        studentNo: raw.studentNo,
        name: raw.name,
        gender: toGenderNumber(raw.gender),
        birthday: toBirthdayIso(raw.birthday),
        classId: raw.classId,
        status: raw.status,
        ...(idNo ? { idType, idNo } : {}),
      });
    },
  };
}
