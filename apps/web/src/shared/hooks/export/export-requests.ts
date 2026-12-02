import {
  type ExportFeature,
  type ExportOptions,
  type ExportRequest,
  type ExportResult,
  exportOptionsSchema,
  exportResultSchema,
  type FileDownload,
  fileDownloadSchema,
} from "@smart-sport/contracts";
import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "../../api/client";

const basePath = (schoolId: string) => `/api/v1/schools/${schoolId}/exports`;

/** 列表页据此决定是否显示导出入口；失败或未加载完成时按无权限处理。 */
export function loadExportCapabilities(
  schoolId: string,
  feature: ExportFeature,
  signal?: AbortSignal,
): Promise<ExportOptions> {
  const params = new URLSearchParams({ feature });
  return apiClient.request(
    `${basePath(schoolId)}/options?${params.toString()}`,
    exportOptionsSchema,
    { ...(signal ? { signal } : {}), notify: false },
  );
}

export function exportCapabilitiesOptions(input: {
  identityId: string;
  schoolId: string;
  feature: ExportFeature;
}) {
  return queryOptions({
    queryKey: [
      input.identityId,
      "export-capabilities",
      input.schoolId,
      input.feature,
    ],
    queryFn: ({ signal }) =>
      loadExportCapabilities(input.schoolId, input.feature, signal),
    retry: false,
    staleTime: 60_000,
  });
}

/** 导出按当前筛选条件生成私有文件；成功与失败沿用统一右上角提示。 */
export function createExport(
  schoolId: string,
  input: ExportRequest,
  context: { signal?: AbortSignal; idempotencyKey?: string } = {},
): Promise<ExportResult> {
  return apiClient.request(`${basePath(schoolId)}`, exportResultSchema, {
    method: "POST",
    body: input,
    ...context,
  });
}

/** 导出产物归属导出身份，用文件下载接口换取带附件的签名链接。 */
export function loadExportFileUrl(
  schoolId: string,
  fileId: string,
  signal?: AbortSignal,
): Promise<FileDownload> {
  return apiClient.request(
    `/api/v1/schools/${schoolId}/files/${fileId}/url`,
    fileDownloadSchema,
    { ...(signal ? { signal } : {}), notify: false },
  );
}
