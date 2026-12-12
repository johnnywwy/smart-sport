import { Button, Chip, Spinner } from "@heroui/react";
import type { RopePkRoom } from "@smart-sport/contracts";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { DataTable } from "../../../../shared/components/data-table/DataTable";
import { exportCapabilitiesOptions } from "../../../../shared/hooks/export/export-requests";
import { useExportDownload } from "../../../../shared/hooks/export/use-export-download";
import { pkReportRows } from "../competition-state";
import { ropePkRoomListOptions } from "../hooks/rope-pk-requests";
import "./RopeCompetitionsPage.css";

const MODE_LABELS: Record<RopePkRoom["mode"], string> = {
  countdown_60: "1 分钟倒计时",
  countdown_120: "2 分钟倒计时",
  free: "自由计数",
  target_count: "定数赛",
};

const STATUS_LABELS: Record<RopePkRoom["status"], string> = {
  waiting: "等待开赛",
  ready: "准备就绪",
  running: "比赛中",
  paused: "已暂停",
  finished: "已完赛",
};

function roomSummary(room: RopePkRoom) {
  if (room.participants.length === 0) return "暂无参赛班级";
  return room.participants
    .map((p) => `${p.schoolName} · ${p.classDisplayName}`)
    .join(" vs ");
}

/**
 * Web 跳绳 PK 战报榜单页：展示本校发起或参与的 PK 场次，点击查看聚合榜单与导出战报。
 */
export function RopeCompetitionsPage({
  identityId,
  schoolId,
}: {
  identityId: string;
  schoolId: string;
}) {
  const roomsQuery = useQuery(ropePkRoomListOptions(identityId, schoolId));
  const rooms = roomsQuery.data?.items ?? [];
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    if (!rooms.length) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !rooms.some((r) => r.id === selectedId)) {
      setSelectedId(rooms[0]?.id ?? null);
    }
  }, [rooms, selectedId]);

  const selectedRoom = rooms.find((r) => r.id === selectedId) ?? null;

  const capabilities = useQuery(
    exportCapabilitiesOptions({
      identityId,
      schoolId,
      feature: "rope-pk-report",
    }),
  );

  const exportDownload = useExportDownload({
    schoolId,
    request: () => ({
      feature: "rope-pk-report",
      query: { roomId: selectedRoom?.id ?? "" },
    }),
  });

  const rows = selectedRoom
    ? pkReportRows(selectedRoom).map((item, idx) => ({
        ...item,
        rank: idx + 1,
      }))
    : [];
  const canExport = Boolean(
    capabilities.data?.canExport &&
      selectedRoom &&
      selectedRoom.status === "finished",
  );

  return (
    <section className="rope-competitions-page">
      <header className="rope-competitions-header">
        <h1>跳绳 PK</h1>
        <div className="rope-competitions-actions">
          <Button
            size="sm"
            variant="secondary"
            onPress={() =>
              window.open("/screen", "_blank", "noopener,noreferrer")
            }
          >
            打开投屏大屏
          </Button>
          {selectedRoom && (
            <Button
              size="sm"
              variant="secondary"
              isDisabled={!canExport || exportDownload.busy}
              onPress={() => exportDownload.setOpen(true)}
            >
              {exportDownload.busy ? <Spinner size="sm" /> : null}
              导出战报
            </Button>
          )}
        </div>
      </header>

      {roomsQuery.isPending ? (
        <div className="rope-competitions-state" role="status">
          <Spinner size="sm" />
          <span>正在加载跳绳 PK 记录…</span>
        </div>
      ) : roomsQuery.isError ? (
        <div className="rope-competitions-state" role="alert">
          <span>跳绳 PK 记录加载失败，请稍后重试。</span>
          <Button
            size="sm"
            variant="secondary"
            onPress={() => void roomsQuery.refetch()}
          >
            重试
          </Button>
        </div>
      ) : rooms.length === 0 ? (
        <div className="rope-competitions-state" role="status">
          <span>
            当前学校暂无跳绳 PK 记录，可在教师移动端发起或加入跨班/跨校 PK。
          </span>
        </div>
      ) : (
        <div className="rope-competitions-workspace">
          <aside className="rope-competitions-list" aria-label="PK 场次列表">
            {rooms.map((room) => {
              const active = room.id === selectedRoom?.id;
              return (
                <Button
                  key={room.id}
                  variant="ghost"
                  className="rope-competitions-card"
                  data-selected={active}
                  onPress={() => setSelectedId(room.id)}
                >
                  <div className="rope-competitions-card-top">
                    <span className="rope-competitions-card-mode">
                      {MODE_LABELS[room.mode]}
                    </span>
                    <Chip
                      size="sm"
                      color={room.status === "finished" ? "success" : "accent"}
                      variant="soft"
                    >
                      {STATUS_LABELS[room.status]}
                    </Chip>
                  </div>
                  <div className="rope-competitions-card-title">
                    {roomSummary(room)}
                  </div>
                  <div className="rope-competitions-card-meta">
                    <span>
                      {room.scoringMode === "total_jumps"
                        ? "按总次数"
                        : "按人均次数"}
                    </span>
                    <span>{room.participants.length} 支队伍</span>
                  </div>
                </Button>
              );
            })}
          </aside>

          <div className="rope-competitions-detail">
            {selectedRoom && (
              <DataTable
                scopeKey={`${identityId}:${schoolId}:rope-competition:${selectedRoom.id}`}
                data={{
                  items: rows,
                  total: rows.length,
                  page: 1,
                  pageSize: 20,
                }}
                config={{
                  title:
                    selectedRoom.status === "finished"
                      ? "赛后战报"
                      : "实时榜单",
                  permissions: ["rope:competition:view"],
                  rowLabel: (row) =>
                    `${row.schoolName} · ${row.classDisplayName}`,
                  columns: [
                    {
                      id: "rank",
                      label: "名次",
                      render: (row) =>
                        row.isWinner ? (
                          <span className="rope-competitions-winner">
                            第 {row.rank} 名 · 胜出
                          </span>
                        ) : (
                          `第 ${row.rank} 名`
                        ),
                    },
                    {
                      id: "side",
                      label: "阵营",
                      render: (row) => (row.side === "red" ? "红方" : "蓝方"),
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
                      id: "participantCount",
                      label: "参测人数",
                      render: (row) => `${row.participantCount} 人`,
                    },
                    {
                      id: "totalJumps",
                      label: "总次数",
                      render: (row) => `${row.totalJumps} 次`,
                    },
                    {
                      id: "avgJumps",
                      label: "人均次数",
                      render: (row) => `${row.avgJumps} 次`,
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
            )}
          </div>
        </div>
      )}

      {exportDownload.open && (
        <div className="rope-competitions-export-confirm" role="dialog">
          <span>确认导出当前 PK 赛后战报（Excel 聚合榜单）？</span>
          <div className="rope-competitions-actions">
            <Button
              size="sm"
              variant="primary"
              isDisabled={exportDownload.busy}
              onPress={() => void exportDownload.requestExport()}
            >
              确认导出
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onPress={() => exportDownload.setOpen(false)}
            >
              取消
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
