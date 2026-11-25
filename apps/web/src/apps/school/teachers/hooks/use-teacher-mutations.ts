import type { CreateTeacher } from "@smart-sport/contracts";
import { useQueryClient } from "@tanstack/react-query";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";
import { useApiEvents } from "../../../../shared/stores/api-events";
import {
  createTeacher,
  type TeacherScope,
  teacherKey,
} from "./teacher-requests";
export function useTeacherMutations(scope: TeacherScope) {
  const client = useQueryClient();
  return {
    create: async (values: CreateTeacher, context: FormSubmissionContext) => {
      try {
        await createTeacher(scope, values, context);
        if (!context.signal.aborted)
          useApiEvents.getState().notifySuccess("教师已新增。");
      } finally {
        await client.invalidateQueries({ queryKey: teacherKey(scope) });
      }
    },
  };
}
