import type { UserSessionItem } from "@smart-sport/contracts";
import type {
  TablePage,
  TableQuery,
} from "../../../shared/components/data-table/types";

export const initialSessionQuery = (): TableQuery => ({
  page: 1,
  pageSize: 20,
  keyword: "",
  filters: {},
  deleted: false,
});

/** 会话数量很少，服务端一次返回，在前端切片分页；当前设备优先显示。 */
export function toSessionPage(
  items: readonly UserSessionItem[],
  query: TableQuery,
): TablePage<UserSessionItem> {
  const sorted = [...items].sort((a, b) => {
    if (a.current !== b.current) return a.current ? -1 : 1;
    return b.lastActiveAt.localeCompare(a.lastActiveAt);
  });
  const total = sorted.length;
  const start = (query.page - 1) * query.pageSize;
  return {
    items: sorted.slice(start, start + query.pageSize),
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}
