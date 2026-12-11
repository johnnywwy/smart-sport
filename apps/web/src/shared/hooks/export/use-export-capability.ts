import type { ExportFeature } from "@smart-sport/contracts";
import { useQuery } from "@tanstack/react-query";
import { exportCapabilitiesOptions } from "./export-requests";

export function useExportCapabilities(
  identityId: string,
  schoolId: string,
  feature: ExportFeature,
) {
  const query = useQuery(
    exportCapabilitiesOptions({ identityId, schoolId, feature }),
  );
  return {
    canExport: query.data?.canExport ?? false,
    canViewSensitive: query.data?.canViewSensitive ?? false,
  };
}
