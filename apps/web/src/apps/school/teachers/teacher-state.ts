import {
  createTeacherSchema,
  type Teacher,
  updateTeacherSchema,
} from "@smart-sport/contracts";
export type TeacherCreateMode = "new" | "existing";
export function teacherCreateSchema(mode: TeacherCreateMode) {
  return {
    safeParse(input: unknown) {
      const values =
        typeof input === "object" && input !== null
          ? (input as Record<string, unknown>)
          : {};
      const account =
        mode === "new"
          ? {
              mode: "new" as const,
              username: values.username,
              realName: values.name,
              phone: values.phone || undefined,
              email: values.email || undefined,
            }
          : {
              mode: "existing" as const,
              account: values.account,
              confirmed: values.confirmed,
            };
      return createTeacherSchema.safeParse({
        account,
        name: values.name,
        gender: values.gender,
        phone: values.phone || undefined,
        title: values.title || null,
      });
    },
  };
}
export function teacherCreateValues(
  mode: TeacherCreateMode,
): Record<string, unknown> {
  return mode === "new"
    ? { username: "", name: "", gender: 1, phone: "", email: "", title: "" }
    : {
        account: "",
        name: "",
        gender: 1,
        phone: "",
        title: "",
        confirmed: false,
      };
}
export function teacherUpdateSchema(version: number) {
  return {
    safeParse(input: unknown) {
      const values =
        typeof input === "object" && input !== null
          ? (input as Record<string, unknown>)
          : {};
      return updateTeacherSchema.safeParse({
        version,
        name: values.name,
        gender: values.gender,
        phone: values.clearPhone ? null : values.phone || undefined,
        title: values.title === "" ? undefined : (values.title ?? undefined),
      });
    },
  };
}
export function teacherUpdateValues(teacher: Teacher): Record<string, unknown> {
  return {
    name: teacher.name,
    gender: teacher.gender,
    phone: "",
    clearPhone: false,
    title: "",
  };
}
