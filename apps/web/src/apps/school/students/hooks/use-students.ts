import { useQuery } from "@tanstack/react-query";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import {
  type StudentScope,
  studentCapabilitiesOptions,
  studentClassOptions,
  studentsOptions,
  studentTeachingClassOptions,
} from "./student-requests";

export function useStudents(scope: StudentScope, query: TableQuery) {
  return {
    list: useQuery(studentsOptions(scope, query)),
    capabilities: useQuery(studentCapabilitiesOptions(scope)),
    classes: useQuery(studentClassOptions(scope)),
    teachingClasses: useQuery(studentTeachingClassOptions(scope)),
  };
}
