import {
  type ModuleCode,
  type PortalKpis,
  portalKpisSchema,
} from "@smart-sport/contracts";
import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "../../api/client";

/**
 * 工作台指标按身份与模块隔离缓存；接口一次返回全部指标，
 * 无真实来源的变化与趋势由服务端省略，前端不补造。
 */
export function portalKpisOptions(input: {
  identityId: string;
  module: ModuleCode;
}) {
  const params = new URLSearchParams({ module: input.module });
  return queryOptions({
    queryKey: [input.identityId, "portal-kpis", input.module],
    queryFn: ({ signal }) =>
      apiClient.request<PortalKpis>(
        `/api/v1/portal/kpis?${params.toString()}`,
        portalKpisSchema,
        { signal, notify: false },
      ),
  });
}
