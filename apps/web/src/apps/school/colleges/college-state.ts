import {
  type CreateMajor,
  createMajorSchema,
  type UpdateMajor,
  updateMajorSchema,
} from "@smart-sport/contracts";
import type { FormSchema } from "../../../shared/components/schema-form/types";
export type CollegeTarget = {
  kind: "college" | "major";
  mode: "create" | "update" | "delete";
  id?: string;
};
/** 所属学院固定为当前授权目标，不接受表单伪造归属；校验仍来自共享契约。 */
export function majorFormSchema(
  collegeId: string,
  editing: true,
): FormSchema<UpdateMajor>;
export function majorFormSchema(
  collegeId: string,
  editing: false,
): FormSchema<CreateMajor>;
export function majorFormSchema(
  collegeId: string,
  editing: boolean,
): FormSchema<CreateMajor | UpdateMajor> {
  return {
    safeParse(input: unknown) {
      const values =
        typeof input === "object" && input !== null
          ? (input as Record<string, unknown>)
          : {};
      const data = { name: values.name, collegeId };
      return editing
        ? updateMajorSchema.safeParse({ ...data, version: values.version })
        : createMajorSchema.safeParse(data);
    },
  };
}
