import type {
  CreateStudent,
  DeleteStudent,
  RestoreStudent,
  UpdateStudent,
} from "@smart-sport/contracts";
import { useQueryClient } from "@tanstack/react-query";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";
import { useApiEvents } from "../../../../shared/stores/api-events";
import {
  createStudent,
  deleteStudent,
  refreshStudents,
  restoreStudent,
  type StudentScope,
  updateStudent,
} from "./student-requests";

export function useStudentMutations(scope: StudentScope) {
  const client = useQueryClient();
  async function mutate<T>(
    action: () => Promise<T>,
    message: string,
    context: FormSubmissionContext,
  ) {
    try {
      const result = await action();
      if (!context.signal.aborted) {
        useApiEvents.getState().notifySuccess(message);
      }
      return result;
    } finally {
      await refreshStudents(client, scope);
    }
  }
  return {
    create: (input: CreateStudent, context: FormSubmissionContext) =>
      mutate(
        () => createStudent(scope, input, context),
        "学生档案已新增。",
        context,
      ),
    update: (
      id: string,
      input: UpdateStudent,
      context: FormSubmissionContext,
    ) =>
      mutate(
        () => updateStudent(scope, id, input, context),
        "学生档案已更新。",
        context,
      ),
    remove: (
      id: string,
      input: DeleteStudent,
      context: FormSubmissionContext,
    ) =>
      mutate(
        () => deleteStudent(scope, id, input, context),
        "学生档案已删除。",
        context,
      ),
    restore: (
      id: string,
      input: RestoreStudent,
      context: FormSubmissionContext,
    ) =>
      mutate(
        () => restoreStudent(scope, id, input, context),
        "学生档案已恢复。",
        context,
      ),
  };
}
