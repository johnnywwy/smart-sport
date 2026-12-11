import type { MenuNode } from "@smart-sport/contracts";
import { currentMenusSchema } from "@smart-sport/contracts";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../../api/client";
import { useSession } from "../../stores/session";

export type MobileMenuItem = {
  key: string;
  name: string;
  path: string;
};

/** 递归菜单树拍平为标签项；子节点同样收录（移动端只有一级）。 */
export function flattenMobileMenus(
  nodes: readonly MenuNode[],
): MobileMenuItem[] {
  const out: MobileMenuItem[] = [];
  const walk = (list: readonly MenuNode[]) => {
    for (const node of list) {
      out.push({ key: node.key, name: node.name, path: node.path });
      // 与后台 AppEntryPage 同口径：children 再经 schema 收敛类型。
      walk(currentMenusSchema.parse(node.children) as readonly MenuNode[]);
    }
  };
  walk(nodes);
  return out;
}

/**
 * 移动端菜单（T-215）：服务端已按身份、订阅开通应用与功能开关过滤，
 * 前端只消费返回结果；接口失败时由 MobileShell 回退到内置标签兜底。
 */
export function useMobileMenus() {
  const generation = useSession((s) => s.generation);
  const identityId = useSession((s) => s.currentIdentity?.id);
  return useQuery({
    queryKey: ["mobile", generation, "menus", identityId],
    enabled: Boolean(identityId),
    queryFn: ({ signal }) =>
      apiClient.request(
        "/api/v1/menus/current?app=school&client=mobile",
        currentMenusSchema,
        { signal, notify: false },
      ),
  });
}
