import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { TableQuery } from "../../../../shared/components/data-table/types";
import { loadTask } from "../../../../shared/hooks/tasks/task-requests";
import { useApiEvents } from "../../../../shared/stores/api-events";
import { agentGrantOverviewExportRequest } from "../agent-grant-overview-state";
import {
  agentGrantOverviewListOptions,
  agentGrantOverviewOptionsOptions,
  createAgentGrantOverviewExport,
  loadAgentGrantOverviewFileUrl,
} from "./agent-grant-overview-requests";

const terminal = new Set(["succeeded", "partial", "failed", "cancelled"]);

/** 轮询平台导出任务终态；超时返回 null，交给任务中心继续跟踪。 */
async function waitForOverviewExport(taskId: string) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const task = await loadTask(taskId);
    if (terminal.has(task.status)) return task;
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  return null;
}

export function useAgentGrantOverviewQuery() {
  const [query, setQuery] = useState<TableQuery>(() => ({
    page: 1,
    pageSize: 20,
    keyword: "",
    filters: {},
    deleted: false,
  }));
  return { query, setQuery };
}

export function useAgentGrantOverview(identityId: string, query: TableQuery) {
  return {
    list: useQuery(agentGrantOverviewListOptions(identityId, query)),
    options: useQuery(agentGrantOverviewOptionsOptions(identityId)),
  };
}

/**
 * 平台导出弹窗状态机：确认后只登记任务，轮询终态后经平台文件入口下载。
 * 与单校导出共用统一的右上角提示与任务中心兜底说明。
 */
export function useAgentGrantOverviewExport(query: TableQuery) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const requestExport = async () => {
    setBusy(true);
    try {
      const result = await createAgentGrantOverviewExport(
        agentGrantOverviewExportRequest(query),
      );
      const task = await waitForOverviewExport(result.task.id);
      if (!task) {
        useApiEvents
          .getState()
          .notifySuccess("导出任务已创建，完成后可在任务中心下载");
        setOpen(false);
        return;
      }
      if (task.status !== "succeeded" || !task.resultFileId) {
        useApiEvents
          .getState()
          .notifyError(
            task.status === "cancelled" ? "导出任务已取消" : "导出任务失败",
          );
        return;
      }
      const file = await loadAgentGrantOverviewFileUrl(task.resultFileId);
      window.location.assign(file.url);
      setOpen(false);
    } catch (error) {
      if (!(error instanceof Error && "code" in error))
        useApiEvents.getState().notifyError("导出失败，请稍后重试");
    } finally {
      setBusy(false);
    }
  };

  return {
    open,
    setOpen: (next: boolean) => {
      if (!busy) setOpen(next);
    },
    busy,
    requestExport,
  };
}
