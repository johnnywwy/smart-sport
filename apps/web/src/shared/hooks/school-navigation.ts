import {
  type ModuleMenuDefinition,
  moduleDefinitions,
  scopePermissionSchema,
} from "@smart-sport/contracts";
import type { TableQuery } from "../components/data-table/types";

const schoolMenus = new Set([
  "colleges",
  "classes",
  "teaching-class",
  "students",
  "teachers",
  "sports",
  "scores",
  "rollover",
  "transfers",
  "agent-grants",
  "accessors",
]);
/** 引用真实导航声明，不另造菜单或权限。 */
export function schoolMenuPermissions(key: string) {
  const isRopeMenu =
    key === "rope-device" ||
    key === "rope-session" ||
    key === "rope-competition";
  if (!schoolMenus.has(key) && !isRopeMenu) return [];
  let menu: ModuleMenuDefinition | undefined;
  for (const item of moduleDefinitions) {
    for (const group of item.groups) {
      const found = group.menus.find((candidate) => candidate.key === key);
      if (found) {
        menu = found as ModuleMenuDefinition;
        break;
      }
    }
    if (menu) break;
  }
  return (menu?.features ?? []).flatMap((feature) => {
    const parsed = scopePermissionSchema.safeParse(
      `${feature.app}:${feature.feature}:view`,
    );
    return parsed.success ? [parsed.data] : [];
  });
}
export const initialSchoolQuery = (): TableQuery => ({
  page: 1,
  pageSize: 20,
  keyword: "",
  filters: {},
  deleted: false,
});
