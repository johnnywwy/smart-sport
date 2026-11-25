import type {
  CreateTeachingClass,
  DeleteTeachingClass,
  SetTeachingClassStudents,
  UpdateTeachingClass,
} from "@smart-sport/contracts";
import { useQueryClient } from "@tanstack/react-query";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";
import { useApiEvents } from "../../../../shared/stores/api-events";
import {
  createTeachingClass,
  deleteTeachingClass,
  refreshTeachingClasses,
  setTeachingClassStudents,
  type TeachingClassScope,
  updateTeachingClass,
} from "./teaching-class-requests";

export function useTeachingClassMutations(scope: TeachingClassScope) {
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
      await refreshTeachingClasses(client, scope);
    }
  }
  return {
    create: (input: CreateTeachingClass, context: FormSubmissionContext) =>
      mutate(
        () => createTeachingClass(scope, input, context),
        "教学班已新增。",
        context,
      ),
    update: (
      id: string,
      input: UpdateTeachingClass,
      context: FormSubmissionContext,
    ) =>
      mutate(
        () => updateTeachingClass(scope, id, input, context),
        "教学班已更新。",
        context,
      ),
    remove: (
      id: string,
      input: DeleteTeachingClass,
      context: FormSubmissionContext,
    ) =>
      mutate(
        () => deleteTeachingClass(scope, id, input, context),
        "教学班已删除。",
        context,
      ),
    setStudents: (
      id: string,
      input: SetTeachingClassStudents,
      context: FormSubmissionContext,
    ) =>
      mutate(
        () => setTeachingClassStudents(scope, id, input, context),
        "教学班学生名单已更新。",
        context,
      ),
  };
}
