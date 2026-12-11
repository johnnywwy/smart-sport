import {
  type CreateSportTask,
  createSportTaskSchema,
  type DeleteSportTask,
  deleteSportTaskSchema,
  type UpdateSportTask,
  updateSportTaskSchema,
} from "@smart-sport/contracts";
import type { FormSchema } from "../../../shared/components/schema-form/types";

export type SportTaskTarget =
  | { mode: "create" }
  | { mode: "update"; id: string }
  | { mode: "delete"; id: string }
  | { mode: "detail"; id: string };

export const sportTaskStatusOptions = [
  { value: "active", label: "进行中" },
  { value: "closed", label: "已关闭" },
] as const;

export function sportTaskStatusLabel(status: "active" | "closed") {
  return status === "active" ? "进行中" : "已关闭";
}

export function formatShanghaiDateTime(iso: string) {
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

/** 截止输入框（上海时区）与 ISO 互转，与 H5 布置表单同一口径。 */
export function toShanghaiLocalInput(iso: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

export function fromShanghaiLocalInput(value: string) {
  if (!value) return "";
  const date = new Date(`${value}:00+08:00`);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

/**
 * 运动任务表单校验：直接复用 contracts 的 create/update/delete schema，
 * 只在前端做截止时间本地输入转换，不另造校验规则。
 */
export function sportTaskCreateSchema(): FormSchema<CreateSportTask> {
  return {
    safeParse(input: unknown) {
      const values =
        typeof input === "object" && input !== null
          ? (input as Record<string, unknown>)
          : {};
      const deadline =
        typeof values.deadline === "string"
          ? fromShanghaiLocalInput(values.deadline)
          : values.deadline;
      return createSportTaskSchema.safeParse({ ...values, deadline });
    },
  };
}

export function sportTaskUpdateSchema(): FormSchema<UpdateSportTask> {
  return {
    safeParse(input: unknown) {
      const values =
        typeof input === "object" && input !== null
          ? (input as Record<string, unknown>)
          : {};
      const deadline =
        typeof values.deadline === "string" && values.deadline !== ""
          ? fromShanghaiLocalInput(values.deadline)
          : undefined;
      return updateSportTaskSchema.safeParse({
        version: values.version,
        requirementValue: values.requirementValue,
        label: values.label === "" ? undefined : values.label,
        deadline,
        status: values.status,
      });
    },
  };
}

export function sportTaskDeleteSchema(): FormSchema<DeleteSportTask> {
  return deleteSportTaskSchema;
}
