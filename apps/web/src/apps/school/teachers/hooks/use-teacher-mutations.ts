import type { CreateTeacher, UpdateTeacher } from "@smart-sport/contracts";
import { useQueryClient } from "@tanstack/react-query";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";
import { useApiEvents } from "../../../../shared/stores/api-events";
import {
  createTeacher,
  deleteTeacher,
  type TeacherScope,
  teacherKey,
  updateTeacher,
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
    update: async (
      id: string,
      values: UpdateTeacher,
      context: FormSubmissionContext,
    ) => {
      try {
        await updateTeacher(scope, id, values, context);
        if (!context.signal.aborted)
          useApiEvents.getState().notifySuccess("教师资料已更新。");
      } finally {
        await client.invalidateQueries({ queryKey: teacherKey(scope) });
      }
    },
    remove: async (id: string, version: number, signal?: AbortSignal) => {
      try {
        await deleteTeacher(scope, id, { version }, signal);
        if (!signal?.aborted)
          useApiEvents.getState().notifySuccess("教师已停用。");
      } finally {
        await client.invalidateQueries({ queryKey: teacherKey(scope) });
      }
    },
  };
}
