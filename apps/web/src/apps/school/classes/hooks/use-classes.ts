import type { CreateClass, UpdateClass } from "@smart-sport/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import type { FormSubmissionContext } from "../../../../shared/components/schema-form/types";
import { useApiEvents } from "../../../../shared/stores/api-events";
import {
  type ClassScope,
  classesOptions,
  classWorkspaceCandidatesOptions,
  createClass,
  refreshClasses,
  removeClass,
  restoreClass,
  saveClass,
} from "./class-requests";

export function useClasses(scope: ClassScope, query: TableQuery) {
  const items = useQuery(classesOptions(scope, query));
  const candidates = useQuery(classWorkspaceCandidatesOptions(scope, "view"));
  const client = useQueryClient();
  const refresh = () => refreshClasses(client, scope);
  return {
    items,
    candidates,
    create: async (values: CreateClass, context: FormSubmissionContext) => {
      try {
        await createClass(scope, values, context);
        if (!context.signal.aborted)
          useApiEvents.getState().notifySuccess("班级已新增。");
      } finally {
        await refresh();
      }
    },
    save: async (
      id: string,
      values: UpdateClass,
      context: FormSubmissionContext,
    ) => {
      try {
        await saveClass(scope, id, values, context);
        if (!context.signal.aborted)
          useApiEvents.getState().notifySuccess("班级已保存。");
      } finally {
        await refresh();
      }
    },
    remove: async (
      id: string,
      version: number,
      context: FormSubmissionContext,
    ) => {
      try {
        await removeClass(scope, id, version, context);
        if (!context.signal.aborted)
          useApiEvents.getState().notifySuccess("班级已删除。");
      } finally {
        await refresh();
      }
    },
    restore: async (
      id: string,
      version: number,
      context: FormSubmissionContext,
    ) => {
      try {
        await restoreClass(scope, id, version, context);
        if (!context.signal.aborted)
          useApiEvents.getState().notifySuccess("班级已恢复。");
      } finally {
        await refresh();
      }
    },
  };
}
