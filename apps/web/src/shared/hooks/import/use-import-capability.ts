import type { ImportFeature } from "@smart-sport/contracts";
import { useQuery } from "@tanstack/react-query";
import { importCapabilitiesOptions } from "./import-requests";

/** 请求失败或未加载完成时按无权限处理，避免提前暴露导入入口。 */
export function useImportCapability(
  identityId: string,
  schoolId: string,
  feature: ImportFeature,
): boolean {
  const query = useQuery(
    importCapabilitiesOptions({ identityId, schoolId, feature }),
  );
  return query.data?.canImport ?? false;
}
