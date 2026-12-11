import {
  type AdministrativeClass,
  type ClassGradeOption,
  type ClassWorkspaceOptions,
  createClassSchema,
  updateClassSchema,
} from "@smart-sport/contracts";
import type { TableQuery } from "../../../shared/components/data-table/types";

export const initialClassQuery = (): TableQuery => ({
  page: 1,
  pageSize: 20,
  keyword: "",
  filters: {},
  deleted: false,
});
export const classNames = (row: AdministrativeClass, kind: "head" | "pe") =>
  [
    ...new Set(
      row.teachers
        .filter((teacher) =>
          kind === "head" ? teacher.isHead : teacher.subject === "pe",
        )
        .map((teacher) => teacher.name),
    ),
  ].join("、");
export const classEditValues = (row: AdministrativeClass) => ({
  name: row.name ?? "",
  gradeName: row.gradeName,
  entryYear: row.entryYear,
});
/** 只编辑名称；年级、入学年份和院系归属保持服务端原值。 */
export function classEditSchema(row: AdministrativeClass) {
  return {
    safeParse(input: unknown) {
      const values = (
        typeof input === "object" && input !== null ? input : {}
      ) as Record<string, unknown>;
      return updateClassSchema.safeParse({
        stage: row.stage,
        entryYear: row.entryYear,
        classNo: row.classNo,
        collegeId: row.college?.id ?? null,
        majorId: row.major?.id ?? null,
        status: row.status,
        name:
          typeof values.name === "string" && !values.name.trim()
            ? null
            : values.name,
        version: values.version,
      });
    },
  };
}

/** 年级选择只映射服务端候选，入学年份与学段不信任表单传值。 */
export function classCreateSchema(
  grades: readonly ClassGradeOption[],
  structure?: Pick<ClassWorkspaceOptions, "colleges" | "majors">,
) {
  return {
    safeParse(input: unknown) {
      const values = (
        typeof input === "object" && input !== null ? input : {}
      ) as Record<string, unknown>;
      const grade = grades.find(
        (item) =>
          item.code === values.grade && (item.stage !== 4 || !!structure),
      );
      if (grade?.stage === 4 && structure) {
        const college = structure.colleges.find(
          (c) => c.id === values.collegeId && c.gradeCodes.includes(grade.code),
        );
        const major = structure.majors.find(
          (m) => m.id === values.majorId && m.collegeId === college?.id,
        );
        if (!college || !major)
          return {
            success: false as const,
            error: {
              issues: [
                {
                  path: [!college ? "collegeId" : "majorId"],
                  message: "请选择当前年级可新增的学院及其专业",
                },
              ],
            },
          };
      }
      const result = createClassSchema.safeParse({
        stage: grade?.stage,
        entryYear: grade?.entryYear,
        classNo: values.classNo,
        name:
          typeof values.name === "string" && !values.name.trim()
            ? null
            : values.name,
        collegeId: grade?.stage === 4 ? values.collegeId : null,
        majorId: grade?.stage === 4 ? values.majorId : null,
        status: 1,
      });
      if (result.success) return result;
      return {
        success: false as const,
        error: {
          issues: result.error.issues.map((issue) => ({
            ...issue,
            path:
              issue.path[0] === "stage" || issue.path[0] === "entryYear"
                ? ["grade"]
                : issue.path,
          })),
        },
      };
    },
  };
}
