import {
  type FileDownload,
  fileDownloadSchema,
  type ImportBatch,
  type ImportCapabilities,
  type ImportConfirm,
  type ImportFeature,
  type ImportPreview,
  type ImportUndo,
  type ImportUndoResult,
  importBatchSchema,
  importCapabilitiesSchema,
  importMutationResultSchema,
  importPreviewSchema,
  importUndoResultSchema,
  type StoredFile,
  storedFileSchema,
} from "@smart-sport/contracts";
import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "../../api/client";

const basePath = (schoolId: string) => `/api/v1/schools/${schoolId}/imports`;

/** 列表页据此决定是否显示导入入口；失败时按无权限处理。 */
export function loadImportCapabilities(
  schoolId: string,
  feature: ImportFeature,
  signal?: AbortSignal,
): Promise<ImportCapabilities> {
  const params = new URLSearchParams({ feature });
  return apiClient.request(
    `${basePath(schoolId)}/options?${params.toString()}`,
    importCapabilitiesSchema,
    { ...(signal ? { signal } : {}), notify: false },
  );
}

export function importCapabilitiesOptions(input: {
  identityId: string;
  schoolId: string;
  feature: ImportFeature;
}) {
  return queryOptions({
    queryKey: [
      input.identityId,
      "import-capabilities",
      input.schoolId,
      input.feature,
    ],
    queryFn: ({ signal }) =>
      loadImportCapabilities(input.schoolId, input.feature, signal),
    retry: false,
    staleTime: 60_000,
  });
}

/** 先上传到私有暂存区，确认前不写任何业务数据。 */
export function uploadImportFile(
  schoolId: string,
  file: File,
  signal?: AbortSignal,
): Promise<StoredFile> {
  const formData = new FormData();
  formData.set("purpose", "import");
  formData.set("file", file, file.name);
  return apiClient.request(
    `/api/v1/schools/${schoolId}/files`,
    storedFileSchema,
    { method: "POST", formData, ...(signal ? { signal } : {}) },
  );
}

export function loadImportPreview(
  schoolId: string,
  feature: ImportFeature,
  fileId: string,
  signal?: AbortSignal,
): Promise<ImportPreview> {
  const params = new URLSearchParams({ feature, fileId });
  return apiClient.request(
    `${basePath(schoolId)}/preview?${params.toString()}`,
    importPreviewSchema,
    { ...(signal ? { signal } : {}), notify: false },
  );
}

export function confirmImport(
  schoolId: string,
  input: ImportConfirm,
  context: { signal?: AbortSignal; idempotencyKey?: string } = {},
) {
  return apiClient.request(
    `${basePath(schoolId)}/confirm`,
    importMutationResultSchema,
    { method: "POST", body: input, ...context },
  );
}

/** 确认接口只登记批次；向导轮询该详情直到 status 变为 done/failed。 */
export function loadImportBatch(
  schoolId: string,
  batchId: string,
  signal?: AbortSignal,
): Promise<ImportBatch> {
  return apiClient.request(
    `${basePath(schoolId)}/${batchId}`,
    importBatchSchema,
    { ...(signal ? { signal } : {}), notify: false },
  );
}

export function undoImport(
  schoolId: string,
  batchId: string,
  input: ImportUndo,
  context: { signal?: AbortSignal; idempotencyKey?: string } = {},
): Promise<ImportUndoResult> {
  return apiClient.request(
    `${basePath(schoolId)}/${batchId}/undo`,
    importUndoResultSchema,
    { method: "POST", body: input, ...context },
  );
}

/** 失败行文件归属确认身份，用文件下载接口换取带附件的签名链接。 */
export function loadResultFileUrl(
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
