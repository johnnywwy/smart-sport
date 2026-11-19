import {
  type AdministrativeClass,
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
