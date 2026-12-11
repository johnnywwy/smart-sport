import type { UserSessionItem } from "@smart-sport/contracts";
import { DataTable } from "../../../../../shared/components/data-table/DataTable";
import type {
  DataTableProps,
  TableQuery,
} from "../../../../../shared/components/data-table/types";
import "./SessionList.css";

export function sessionTime(value: string) {
  return new Date(value).toLocaleString("zh-CN", { hour12: false });
}

export function SessionList({
  identityId,
  data,
  query,
  onQueryChange,
  status,
  onRevoke,
}: {
  identityId: string;
  data: DataTableProps<UserSessionItem>["data"];
  query: TableQuery;
  onQueryChange: (query: TableQuery) => void;
  status?: DataTableProps<UserSessionItem>["status"];
  onRevoke: (row: UserSessionItem) => void;
}) {
  return (
    <div className="personal-session-list">
      <DataTable
        scopeKey={`${identityId}:personal-sessions`}
        data={data}
        query={query}
        onQueryChange={onQueryChange}
        {...(status ? { status } : {})}
        config={{
          title: "登录设备",
          description:
            "当前账号的在线会话。当前设备不能在这里下线，请用右上角头像菜单退出登录。",
          searchable: false,
          permissions: [],
          rowLabel: (row) =>
            row.current
              ? "当前设备会话"
              : (row.identity?.orgName ?? "登录设备"),
          columns: [
            {
              id: "device",
              label: "设备",
              required: true,
              render: (row) => (
                <span>
                  {row.current ? "当前设备" : "其他设备"}
                  {row.userAgent ? (
                    <span className="personal-session-ua">
                      {" "}
                      · {row.userAgent}
                    </span>
                  ) : null}
                </span>
              ),
            },
            {
              id: "identity",
              label: "当前身份",
              render: (row) =>
                row.identity ? (
                  <span>
                    {row.identity.orgName} · {row.identity.typeName}
                  </span>
                ) : (
                  "尚未选择组织"
                ),
            },
            {
              id: "ip",
              label: "IP地址",
              render: (row) => row.ip ?? "未记录",
            },
            {
              id: "lastActiveAt",
              label: "最近活跃",
              sortable: true,
              render: (row) => (
                <time dateTime={row.lastActiveAt}>
                  {sessionTime(row.lastActiveAt)}
                </time>
              ),
            },
            {
              id: "expiresAt",
              label: "到期时间",
              render: (row) => (
                <time dateTime={row.expiresAt}>
                  {sessionTime(row.expiresAt)}
                </time>
              ),
            },
          ],
          rowActions: [
            {
              action: "revoke",
              label: "下线",
              danger: true,
              opensDialog: true,
              onPress: onRevoke,
            },
          ],
        }}
      />
    </div>
  );
}
