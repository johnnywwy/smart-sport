import { Button, Input, Spinner } from "@heroui/react";
import type { RopePkRoom } from "@smart-sport/contracts";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { DataTable } from "../../../../shared/components/data-table/DataTable";
import { exportCapabilitiesOptions } from "../../../../shared/hooks/export/export-requests";
import { useExportDownload } from "../../../../shared/hooks/export/use-export-download";
import { useAcademicSelection } from "../../../../shared/hooks/use-academic-selection";
import { useApiEvents } from "../../../../shared/stores/api-events";
import { pkReportRows } from "../competition-state";
import { ropePkRoomOptions } from "../hooks/rope-pk-requests";
import "./RopeCompetitionsPage.css";

/**
 * Web 跳绳 PK 战报榜单页（T-240）：按房间 id 查聚合榜单（只含校名、班级展示名
 * 与计数），结束后房主凭 publish 权限导出战报 xlsx。
 * 不展示邀请码与学生明细；房间不存在或非参赛校按服务端 404 提示处理。
 */
export function RopeCompetitionsPage({
  identityId,
  schoolId,
  schoolPicker,
}: {
  identityId: string;
  schoolId: string;
  schoolPicker?: ReactNode;
}) {
  const academic = useAcademicSelection(identityId);
  const [roomIdInput, setRoomIdInput] = useState("");
  const [roomId, setRoomId] = useState<string | null>(null);
  const capabilities = useQuery(
    exportCapabilitiesOptions({
      identityId,
      schoolId,
      feature: "rope-pk-report",
    }),
  );
  const roomQuery = useQuery(ropePkRoomOptions(identityId, schoolId, roomId));
  const room: RopePkRoom | undefined = roomQuery.data;
  const exportDownload = useExportDownload({
    schoolId,
    request: () => ({
      feature: "rope-pk-report",
      query: { roomId: roomId ?? "" },
    }),
  });

  const lookUp = () => {
    const trimmed = roomIdInput.trim();
    if (!trimmed) {
      useApiEvents.getState().notifyError("先粘贴 PK 房间 id 再查询榜单");
      return;
    }
    setRoomId(trimmed);
  };

  if (
    academic.status.loading ||
    academic.status.error ||
    !academic.queryPeriod
  ) {
    return (
      <section className="rope-competitions-page">
        <header className="rope-competitions-header">
          <h1>跳绳 PK 战报</h1>
          {schoolPicker}
        </header>
        <div role={academic.status.error ? "alert" : "status"}>
          {academic.status.loading ? (
            <>
              <Spinner size="sm" /> 正在加载学年学期…
            </>
          ) : (
            <p>学年学期加载失败，无法进入战报页。</p>
          )}
        </div>
      </section>
    );
  }

  const rows = room ? pkReportRows(room) : [];
  const canExport = Boolean(capabilities.data?.canExport && roomId);

  return (
    <section className="rope-competitions-page">
      <header className="rope-competitions-header">
        <h1>跳绳 PK 战报</h1>
        {schoolPicker}
      </header>
      <div className="rope-competitions-block">
        <h2>按房间查榜</h2>
        <div className="rope-competitions-actions">
          <Input
            aria-label="PK 房间 id"
            placeholder="粘贴 PK 房间 id（如老师手机端分享）"
            value={roomIdInput}
            onChange={(event) => setRoomIdInput(event.target.value)}
          />
          <Button onPress={lookUp}>查询榜单</Button>
          <Button
            variant="ghost"
            isDisabled={!canExport || exportDownload.busy}
            onPress={() => exportDownload.setOpen(true)}
          >
            {exportDownload.busy ? <Spinner size="sm" /> : null}
            导出战报
          </Button>
        </div>
        <p>
          榜单只展示校名、班级展示名、人数与总/人均次数；非参赛校查询返回
          404。导出需房主 publish 权限，产物为聚合榜单 xlsx，不含学生明细。
        </p>
      </div>
      {roomQuery.isPending && roomId ? (
        <p>
          <Spinner size="sm" /> 正在加载战报…
        </p>
      ) : room ? (
        <div className="rope-competitions-block">
          <h2>
            {room.status === "finished" ? "赛后战报" : "实时榜单"} ·{" "}
            {room.scoringMode === "total_jumps" ? "按总次数" : "按人均次数"}
          </h2>
          <DataTable
            scopeKey={`${identityId}:${schoolId}:rope-competition:${room.id}`}
            data={{
              items: rows,
              total: rows.length,
              page: 1,
              pageSize: 20,
            }}
            config={{
              title: "PK 排名",
              description: "按计分口径降序，仅聚合字段",
              permissions: ["rope:competition:view"],
              rowLabel: (row) => `${row.schoolName} · ${row.classDisplayName}`,
              columns: [
                {
                  id: "rank",
                  label: "名次",
                  render: (row) => {
                    const index = rows.findIndex((item) => item.id === row.id);
                    return `第 ${index + 1} 名`;
                  },
                },
                {
                  id: "schoolName",
                  label: "学校",
                  render: (row) => row.schoolName,
                },
                {
                  id: "classDisplayName",
                  label: "班级",
                  render: (row) => row.classDisplayName,
                },
                {
                  id: "side",
                  label: "红/蓝方",
                  render: (row) => (row.side === "red" ? "红方" : "蓝方"),
                },
                {
                  id: "participantCount",
                  label: "参测人数",
                  render: (row) => row.participantCount,
                },
                {
                  id: "score",
                  label:
                    room.scoringMode === "total_jumps" ? "总次数" : "人均次数",
                  render: (row) =>
                    room.scoringMode === "total_jumps"
                      ? row.totalJumps
                      : row.avgJumps,
                },
                {
                  id: "winner",
                  label: "胜方",
                  render: (row) =>
                    row.isWinner ? (
                      <span className="rope-competitions-winner">胜方</span>
                    ) : (
                      "—"
                    ),
                },
              ],
            }}
            query={{
              page: 1,
              pageSize: 20,
              keyword: "",
              filters: {},
              deleted: false,
            }}
            onQueryChange={() => {}}
          />
        </div>
      ) : roomId ? (
        <p>未查到该房间：可能已结束、房间 id 有误，或本校不是参赛校。</p>
      ) : (
        <p>
          输入房间 id 后显示榜单；也可以先在手机端建房拿到房间 id 再来查询。
        </p>
      )}
      {exportDownload.open ? (
        <div className="rope-competitions-block">
          <h2>导出战报</h2>
          <p>将生成聚合榜单 xlsx（不含学生明细），完成后自动下载。</p>
          <div className="rope-competitions-actions">
            <Button
              isDisabled={exportDownload.busy}
              onPress={() => void exportDownload.requestExport()}
            >
              {exportDownload.busy ? <Spinner size="sm" /> : null}
              确认导出
            </Button>
            <Button
              variant="ghost"
              isDisabled={exportDownload.busy}
              onPress={() => exportDownload.setOpen(false)}
            >
              取消
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
