import {
  availableAppsSchema,
  availableModulesSchema,
  currentMenusSchema,
  moduleMenusSchema,
  moduleNavigationExamples,
  navigationExamples,
  navigationMenusQuerySchema,
} from "@smart-sport/contracts";
import { http } from "msw/http";
import { mockResponse } from "../../response";

/**
 * 导航只读接口 Mock（T-198）：应用/模块可用列表与当前菜单，
 * 数据直接复用契约示例（navigationExamples/moduleNavigationExamples），
 * 后端就绪后按前缀从 VITE_MOCK 移除即切回真实接口。
 */
export function createNavigationMocks(origin: string) {
  const url = (path: string) => new URL(`/api/v1/${path}`, origin).href;
  return [
    {
      path: "/api/v1/apps/available",
      handler: http.get(url("apps/available"), () =>
        mockResponse(
          200,
          0,
          "ok",
          availableAppsSchema.parse(navigationExamples.apps),
        ),
      ),
    },
    {
      path: "/api/v1/modules/available",
      handler: http.get(url("modules/available"), () =>
        mockResponse(
          200,
          0,
          "ok",
          availableModulesSchema.parse(moduleNavigationExamples.modules),
        ),
      ),
    },
    {
      path: "/api/v1/menus/current",
      handler: http.get(url("menus/current"), ({ request }) => {
        const params = new URL(request.url).searchParams;
        const parsed = navigationMenusQuerySchema.safeParse({
          ...(params.get("module") ? { module: params.get("module") } : {}),
          ...(params.get("app") ? { app: params.get("app") } : {}),
        });
        if (!parsed.success)
          return mockResponse(400, 90001, "参数校验失败", null);
        if (parsed.data.module)
          return mockResponse(
            200,
            0,
            "ok",
            moduleMenusSchema.parse(moduleNavigationExamples.menus),
          );
        return mockResponse(
          200,
          0,
          "ok",
          currentMenusSchema.parse(navigationExamples.menus),
        );
      }),
    },
  ];
}
