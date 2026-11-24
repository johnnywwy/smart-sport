import { useQuery } from "@tanstack/react-query";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import type { TeacherScope } from "./teacher-requests";
import { assignmentsOptions, teachersOptions } from "./teacher-requests";
export function useTeachers(
  scope: TeacherScope,
  teacherQuery: TableQuery,
  assignmentQuery: TableQuery,
) {
  const teachers = useQuery(teachersOptions(scope, teacherQuery));
  const assignments = useQuery(assignmentsOptions(scope, assignmentQuery));
  return { teachers, assignments };
}
