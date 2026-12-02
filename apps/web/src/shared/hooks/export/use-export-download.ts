import type { ExportRequest } from "@smart-sport/contracts";
import { useState } from "react";
import { createExport, loadExportFileUrl } from "./export-requests";

/**
 * 导出弹窗的状态机：确认后按当前筛选条件生成文件，再换取签名链接下载。
 * 失败沿用统一右上角提示，弹窗保留并允许重试。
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
      const file = await loadExportFileUrl(input.schoolId, result.fileId);
      window.location.assign(file.url);
      setOpen(false);
      setIncludeSensitive(false);
      input.onExported?.();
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
