import type { ScoreRecordListItem } from "@smart-sport/contracts";
import { DataTable } from "../../../../../shared/components/data-table/DataTable";
import type { DataTableProps } from "../../../../../shared/components/data-table/types";
import { type ScoreTarget, scoreLevelLabel } from "../../score-state";
import "./ScoreList.css";

export function ScoreList({
  canImport,
  canExport,
  onOpen,
  onImport,
  onExport,
  ...table
}: Omit<DataTableProps<ScoreRecordListItem>, "config"> & {
  canImport: boolean;
  canExport: boolean;
  onOpen: (target: ScoreTarget) => void;
  onImport: () => void;
  onExport: () => void;
}) {
  return (
    <div className="score-list">
      <DataTable
        {...table}
        config={{
          title: "班级成绩表",
          description: "按任教范围录入与发布成绩；得分由服务端按评分标准计算",
          searchPlaceholder: "学生姓名",
          searchMaxLength: 100,
          permissions: [
            "school:score:create",
            ...(canImport ? ["school:score:import" as const] : []),
            ...(canExport ? ["school:score:export" as const] : []),
          ],
          filters: [
            {
              id: "published",
              label: "发布状态",
              options: [
                { id: "false", label: "未发布" },
                { id: "true", label: "已发布" },
              ],
            },
          ],
          actions: [
            ...(canImport
              ? [
                  {
                    id: "import" as const,
                    label: "导入",
                    permission: "school:score:import" as const,
                    onPress: onImport,
                  },
                ]
              : []),
            ...(canExport
              ? [
                  {
                    id: "export" as const,
                    label: "导出",
                    permission: "school:score:export" as const,
                    onPress: onExport,
                  },
                ]
              : []),
            {
              id: "create",
              label: "录入成绩",
              permission: "school:score:create",
              onPress: () => onOpen({ mode: "create-record" }),
            },
            {
              id: "secondary",
              label: "新建评分标准",
              permission: "school:score:create",
              onPress: () => onOpen({ mode: "create-standard" }),
            },
          ],
          columns: [
            {
              id: "studentName",
              label: "学生",
              required: true,
              render: (row) => `${row.studentName}（${row.studentNo}）`,
            },
            { id: "className", label: "班级", render: (row) => row.className },
            {
              id: "sportItemName",
              label: "项目",
              render: (row) => row.sportItemName,
            },
            {
              id: "rawValue",
              label: "原始成绩",
              render: (row) => `${row.rawValue} ${row.unit}`,
            },
            {
              id: "score",
              label: "得分",
              render: (row) => (row.score === null ? "—" : row.score),
            },
            {
              id: "level",
              label: "等级",
              render: (row) => scoreLevelLabel(row.level),
            },
            {
              id: "published",
              label: "状态",
              render: (row) => (row.published ? "已发布" : "未发布"),
            },
          ],
          rowLabel: (row) => `${row.studentName} · ${row.sportItemName}`,
          rowActions: [
            {
              action: "update",
              label: "编辑",
              onPress: (row) => onOpen({ mode: "update-record", id: row.id }),
            },
            {
              action: "publish",
              label: "发布",
              onPress: (row) => onOpen({ mode: "publish", id: row.id }),
            },
          ],
        }}
      />
    </div>
  );
}
