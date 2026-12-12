import type {
  PermissionCode,
  paginatedSchema,
  paginationQuerySchema,
} from "@smart-sport/contracts";
import type { ReactNode } from "react";

export type TableRecord = { id: string; allowedActions: readonly string[] };
export type TablePage<T> = Omit<
  ReturnType<ReturnType<typeof paginatedSchema>["parse"]>,
  "items"
> & { items: T[] };
export type TableQuery = ReturnType<typeof paginationQuerySchema.parse> & {
  keyword: string;
  filters: Record<string, string>;
  sort?: { column: string; direction: "ascending" | "descending" };
  deleted: boolean;
};
export type TableColumn<T> = {
  id: string;
  label: string;
  render: (item: T) => ReactNode;
  sortable?: boolean;
  required?: boolean;
};
export type TableFilter = {
  id: string;
  label: string;
  options: readonly { id: string; label: string }[];
};
export type TableAction = {
  id: "create" | "secondary" | "import" | "export";
  label: string;
  permission: PermissionCode;
  onPress: () => void;
};
export type TableRowAction<T> = {
  action: string;
  label: string;
  danger?: boolean;
  /** 调用方打开自己的确认弹窗，避免再套一层通用确认。 */
  opensDialog?: boolean;
  confirmation?: string;
  onPress: (item: T) => void;
};
export type TableConfig<T> = {
  title: string;
  hideTitle?: boolean;
  description?: string;
  /** 接口没有关键字查询时关闭搜索输入，仍保留筛选。 */
  searchable?: boolean;
  searchPlaceholder?: string;
  searchMaxLength?: number;
  columns: readonly TableColumn<T>[];
  filters?: readonly TableFilter[];
  permissions: readonly PermissionCode[];
  actions?: readonly TableAction[];
  rowActions?: readonly TableRowAction<T>[];
  /** 只查看列表已返回内容，不赋予任何写操作。 */
  rowDetails?: { label: string; onPress: (item: T) => void };
  batchActions?: readonly {
    id: string;
    label: string;
    permission: PermissionCode;
    requiredAction: string;
    onPress: (items: readonly T[]) => void;
  }[];
  /** 写入后递增，清除旧版本的选择。 */
  selectionRevision?: number;
  activeRowId?: string | undefined;
  batchDelete?: {
    permission: PermissionCode;
    onPress: (items: readonly T[]) => void;
    confirmation?: string;
  };
  recycleBin?: boolean;
  rowLabel: (item: T) => string;
  reorder?: {
    requiredAction: string;
    disabled?: boolean;
    canDrop: (source: T, target: T) => boolean;
    onReorder: (source: T, target: T, position: "before" | "after") => void;
  };
};
export type DataTableProps<T extends TableRecord> = {
  /** 身份 id；学校数据还需包含学校 id。改变后重置勾选与列设置。 */
  scopeKey: string;
  config: TableConfig<T>;
  sidebar?: ReactNode;
  /** 当前学校等与标题并排显示的上下文选择器。 */
  headingAccessory?: ReactNode;
  /** 复杂查询区替换默认筛选，分页、列设置与表格仍由通用组件管理。 */
  filterBar?: ReactNode;
  data: TablePage<T>;
  query: TableQuery;
  onQueryChange: (query: TableQuery) => void;
  status?: {
    loading?: boolean;
    error?: boolean;
    onRetry?: () => void;
  };
};
