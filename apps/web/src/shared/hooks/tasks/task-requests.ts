import {
  type FileDownload,
  fileDownloadSchema,
  type Task,
  taskListSchema,
  taskSchema,
} from "@smart-sport/contracts";
import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "../../api/client";

export type TaskStatusFilter = "active" | Task["status"] | undefined;

/**
 * 任务中心只查看当前身份发起的任务；存在进行中任务时每 5 秒轮询一次，
 * 全部结束后停止轮询，避免空转。
 */
export function taskListOptions(input: {
  identityId: string;
  page: number;
  pageSize: number;
  status?: TaskStatusFilter;
}) {
  const params = new URLSearchParams({
    mine: "true",
    page: String(input.page),
    pageSize: String(input.pageSize),
  });
  if (input.status) params.set("status", input.status);
  return queryOptions({
    queryKey: [
      input.identityId,
      "tasks",
      input.page,
      input.pageSize,
      input.status ?? "all",
    ],
    queryFn: ({ signal }) =>
      apiClient.request(`/api/v1/tasks?${params.toString()}`, taskListSchema, {
        signal,
        notify: false,
      }),
    refetchInterval: (query) =>
      (query.state.data?.activeCount ?? 0) > 0 ? 5000 : false,
  });
}

/** 排队任务可直接取消；执行中的任务申请取消后由 worker 在安全节点确认。 */
export function cancelTask(id: string, version: number): Promise<Task> {
  return apiClient.request(`/api/v1/tasks/${id}/cancel`, taskSchema, {
    method: "POST",
    body: { version },
  });
}

/** 导出等异步任务创建后按任务ID轮询终态，再取产物。 */
export function loadTask(id: string, signal?: AbortSignal): Promise<Task> {
  return apiClient.request(`/api/v1/tasks/${id}`, taskSchema, {
    ...(signal ? { signal } : {}),
    notify: false,
  });
}

/** 任务产物是本人私有文件，按学校归属换取带附件的签名链接。 */
export function loadTaskFileUrl(
  schoolId: string | null,
  fileId: string,
  signal?: AbortSignal,
): Promise<FileDownload> {
  const path = schoolId
    ? `/api/v1/schools/${schoolId}/files/${fileId}/url`
    : `/api/v1/files/${fileId}/url`;
  return apiClient.request(path, fileDownloadSchema, {
    ...(signal ? { signal } : {}),
    notify: false,
  });
}
