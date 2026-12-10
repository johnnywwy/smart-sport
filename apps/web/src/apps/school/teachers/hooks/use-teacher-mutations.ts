import type {
  BatchSetAssignments,
  CopyAssignmentsFromLastYear,
  CreateTeacher,
  RestoreTeacher,
  UpdateTeacher,
} from "@smart-sport/contracts";
import { useQueryClient } from "@tanstack/react-query";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";
import { useApiEvents } from "../../../../shared/stores/api-events";
import {
  batchSetAssignments,
  copyAssignmentsFromLastYear,
  createTeacher,
  deleteTeacher,
  restoreTeacher,
  type TeacherScope,
  teacherKey,
  updateTeacher,
} from "./teacher-requests";
export function useTeacherMutations(scope: TeacherScope) {
  const client = useQueryClient();
  const invalidateAll = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: teacherKey(scope) }),
      client.invalidateQueries({
        queryKey: [scope.identityId, "classes", scope.schoolId],
      }),
    ]);
  };
  return {
    create: async (values: CreateTeacher, context: FormSubmissionContext) => {
      try {
        await createTeacher(scope, values, context);
        if (!context.signal.aborted)
          useApiEvents.getState().notifySuccess("教师已新增。");
      } finally {
        await invalidateAll();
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
        await invalidateAll();
      }
    },
    remove: async (id: string, version: number, signal?: AbortSignal) => {
      try {
        await deleteTeacher(scope, id, { version }, signal);
        if (!signal?.aborted)
          useApiEvents.getState().notifySuccess("教师已停用。");
      } finally {
        await invalidateAll();
      }
    },
    restore: async (
      id: string,
      input: RestoreTeacher,
      context: FormSubmissionContext,
    ) => {
      try {
        await restoreTeacher(scope, id, input, context);
        if (!context.signal.aborted)
          useApiEvents.getState().notifySuccess("教师已恢复。");
      } finally {
        await invalidateAll();
      }
    },
    batchSetAssignments: async (
      values: BatchSetAssignments,
      context: FormSubmissionContext,
    ) => {
      try {
        const result = await batchSetAssignments(scope, values, context);
        if (!context.signal.aborted)
          useApiEvents.getState().notifySuccess("任课安排已保存。");
        return result;
      } finally {
        await invalidateAll();
      }
    },
    copyAssignmentsFromLastYear: async (
      values: CopyAssignmentsFromLastYear,
      context: FormSubmissionContext,
    ) => {
      try {
        const result = await copyAssignmentsFromLastYear(
          scope,
          values,
          context,
        );
        if (!context.signal.aborted)
          useApiEvents
            .getState()
            .notifySuccess(
              `已复制 ${result.copiedCount} 条任课（跳过 ${result.skippedCount} 条）。`,
            );
        return result;
      } finally {
        await invalidateAll();
      }
    },
  };
}
