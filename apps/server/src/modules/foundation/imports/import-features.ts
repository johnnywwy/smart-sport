import type {
  DeclaredPermissionCode,
  ImportFeature,
} from "@smart-sport/contracts";

/** 预览、确认与撤销共用同一份功能级权限映射，避免按 feature 放行过宽。 */
export const importPermissionFor: Record<
  ImportFeature,
  DeclaredPermissionCode
> = {
  class: "school:class:import",
  student: "school:student:import",
  teacher: "school:teacher:import",
  "teaching-class": "school:teaching-class:import",
  college: "school:college:import",
  major: "school:college:import",
  score: "school:score:import",
};
