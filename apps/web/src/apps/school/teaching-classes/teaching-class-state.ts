import {
  type CreateTeachingClass,
  createTeachingClassSchema,
  type TeachingClass,
  type UpdateTeachingClass,
  updateTeachingClassSchema,
} from "@smart-sport/contracts";
import type { FormSchema } from "../../../shared/components/schema-form/types";

export type TeachingClassTarget =
  | { mode: "create" }
  | { mode: "update"; row: TeachingClass }
  | { mode: "delete"; row: TeachingClass };

export const teachingClassStatusOptions = [
  { value: 1, label: "启用" },
  { value: 0, label: "停用" },
] as const;

export function teachingClassStatusLabel(status: 0 | 1): string {
  return status === 1 ? "启用" : "停用";
}

export function teachingClassFormSchema(
  editing: true,
): FormSchema<UpdateTeachingClass>;
export function teachingClassFormSchema(
  editing: false,
): FormSchema<CreateTeachingClass>;
export function teachingClassFormSchema(
  editing: boolean,
): FormSchema<CreateTeachingClass | UpdateTeachingClass> {
  return {
    safeParse(input: unknown) {
      const values =
        typeof input === "object" && input !== null
          ? (input as Record<string, unknown>)
          : {};
      const sportItemCode =
        typeof values.sportItemCode === "string"
          ? values.sportItemCode.trim() === ""
            ? null
            : values.sportItemCode.trim()
          : (values.sportItemCode ?? null);
      const data = {
        name: values.name,
        sportItemCode,
        status: values.status,
      };
      return editing
        ? updateTeachingClassSchema.safeParse({
            ...data,
            version: values.version,
          })
        : createTeachingClassSchema.safeParse(data);
    },
  };
}
