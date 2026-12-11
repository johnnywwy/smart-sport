import type { ExportRequest } from "@smart-sport/contracts";
import { useState } from "react";
import { useApiEvents } from "../../stores/api-events";
import { loadTask } from "../tasks/task-requests";
import { createExport, loadExportFileUrl } from "./export-requests";

const terminal = new Set(["succeeded", "partial", "failed", "cancelled"]);

/** 轮询导出任务终态；超时会返回 null，交给任务中心继续跟踪。 */
async function waitForExport(taskId: string) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const task = await loadTask(taskId);
    if (terminal.has(task.status)) return task;
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  return null;
}

/**
 * 导出弹窗的状态机：确认后请求线程只登记任务，这里轮询任务终态，
 * 完成后再换取签名链接下载。失败沿用统一右上角提示，弹窗保留并允许重试。
 */
export function useExportDownload(input: {
  schoolId: string;
  request: (includeSensitive: boolean) => ExportRequest;
  onExported?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [includeSensitive, setIncludeSensitive] = useState(false);
  const [busy, setBusy] = useState(false);

  const requestExport = async () => {
    setBusy(true);
    try {
      const result = await createExport(
        input.schoolId,
        input.request(includeSensitive),
      );
      const task = await waitForExport(result.task.id);
      if (!task) {
        useApiEvents
          .getState()
          .notifySuccess("导出任务已创建，完成后可在任务中心下载");
        setOpen(false);
        setIncludeSensitive(false);
        input.onExported?.();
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
      const file = await loadExportFileUrl(input.schoolId, task.resultFileId);
      window.location.assign(file.url);
      setOpen(false);
      setIncludeSensitive(false);
      input.onExported?.();
    } catch (error) {
      // 请求失败已由 apiClient 统一提示；这里兜住轮询或下载异常避免未处理拒绝。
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
    includeSensitive,
    setIncludeSensitive,
    busy,
    requestExport,
  };
}
