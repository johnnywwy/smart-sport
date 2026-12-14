import {
  Button,
  Chip,
  Input,
  ListBox,
  Modal,
  Select,
  Spinner,
} from "@heroui/react";
import type { RopePkRoom, RopePkScoringMode } from "@smart-sport/contracts";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { DataTable } from "../../../../shared/components/data-table/DataTable";
import { exportCapabilitiesOptions } from "../../../../shared/hooks/export/export-requests";
import { useExportDownload } from "../../../../shared/hooks/export/use-export-download";
import { useAcademicSelection } from "../../../../shared/hooks/use-academic-selection";
import { useApiEvents } from "../../../../shared/stores/api-events";
import { pkReportRows } from "../competition-state";
import {
  controlRopePkRoom,
  createRopePkRoom,
  joinRopePkRoom,
  publishRopePkRoom,
  readyRopePkRoom,
  ropePkRoomListOptions,
} from "../hooks/rope-pk-requests";
import { initialRopeQuery, ropeSessionsOptions } from "../hooks/rope-requests";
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
 * Web 跳绳 PK 战报与控场页：支持新建 PK 房、凭 6 位邀请码加入、实时发令与发布战报。
 */
export function RopeCompetitionsPage({
  identityId,
  schoolId,
}: {
  identityId: string;
  schoolId: string;
}) {
  const academic = useAcademicSelection(identityId);
  const roomsQuery = useQuery(ropePkRoomListOptions(identityId, schoolId));
  const rooms = roomsQuery.data?.items ?? [];
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dialogMode, setDialogMode] = useState<"create" | "join" | null>(null);
  const [sessionId, setSessionId] = useState("");
  const [scoringMode, setScoringMode] =
    useState<RopePkScoringMode>("avg_jumps");
  const [inviteCode, setInviteCode] = useState("");
  const [busy, setBusy] = useState(false);

  const sessionsQuery = useQuery({
    ...ropeSessionsOptions(
      {
        identityId,
        schoolId,
        period: academic.queryPeriod ?? { academicYearId: "", semesterId: "" },
      },
      { ...initialRopeQuery(), pageSize: 50 },
    ),
    enabled: Boolean(dialogMode && academic.queryPeriod),
  });
  const schoolSessions = sessionsQuery.data?.items ?? [];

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
  const myParticipant = selectedRoom?.participants.find(
    (p) => p.schoolId === schoolId,
  );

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

  const runAction = async (fn: () => Promise<unknown>, okMsg: string) => {
    setBusy(true);
    try {
      await fn();
      useApiEvents.getState().notifySuccess(okMsg);
      await roomsQuery.refetch();
    } catch (e) {
      useApiEvents
        .getState()
        .notifyError(e instanceof Error ? e.message : "操作失败，请重试");
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitDialog = async () => {
    if (!sessionId) {
      useApiEvents.getState().notifyError("请先选择本校一个跳绳场次");
      return;
    }
    if (dialogMode === "create") {
      await runAction(async () => {
        const created = await createRopePkRoom({
          schoolId,
          sessionId,
          scoringMode,
        });
        setSelectedId(created.id);
        setDialogMode(null);
      }, "PK 房间创建成功");
    } else if (dialogMode === "join") {
      const code = inviteCode.trim();
      if (!/^\d{6}$/.test(code)) {
        useApiEvents.getState().notifyError("请输入 6 位数字邀请码");
        return;
      }
      await runAction(async () => {
        const joined = await joinRopePkRoom({
          inviteCode: code,
          schoolId,
          sessionId,
        });
        setSelectedId(joined.id);
        setDialogMode(null);
        setInviteCode("");
      }, "已加入 PK 房间");
    }
  };

  return (
    <section className="rope-competitions-page">
      <header className="rope-competitions-header">
        <h1>跳绳 PK</h1>
        <div className="rope-competitions-actions">
          <Button
            size="sm"
            variant="primary"
            onPress={() => {
              setSessionId(schoolSessions[0]?.id ?? "");
              setDialogMode("create");
            }}
          >
            发起 PK 房
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onPress={() => {
              setSessionId(schoolSessions[0]?.id ?? "");
              setInviteCode("");
              setDialogMode("join");
            }}
          >
            输入 6 位码加入
          </Button>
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
            当前学校暂无跳绳 PK 记录，可点击右上角「发起 PK 房」或「输入 6
            位码加入」。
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
              <>
                <div className="rope-pk-control-bar">
                  <div className="rope-pk-control-info">
                    <Chip
                      size="sm"
                      color={
                        selectedRoom.status === "finished"
                          ? "success"
                          : "accent"
                      }
                      variant="soft"
                    >
                      {STATUS_LABELS[selectedRoom.status]}
                    </Chip>
                    {selectedRoom.inviteCode && (
                      <span className="rope-pk-invite-pill">
                        邀请码：<strong>{selectedRoom.inviteCode}</strong>
                      </span>
                    )}
                    <span className="rope-pk-mode-note">
                      {MODE_LABELS[selectedRoom.mode]} ·{" "}
                      {selectedRoom.scoringMode === "total_jumps"
                        ? "按总次数计分"
                        : "按人均次数计分"}
                    </span>
                  </div>
                  <div className="rope-competitions-actions">
                    {selectedRoom.allowedActions.includes("ready") &&
                      myParticipant && (
                        <Button
                          size="sm"
                          variant="secondary"
                          isDisabled={busy}
                          onPress={() =>
                            void runAction(
                              () =>
                                readyRopePkRoom(selectedRoom.id, {
                                  schoolId,
                                  sessionId: myParticipant.sessionId,
                                  ready: !myParticipant.ready,
                                  version: selectedRoom.version,
                                }),
                              myParticipant.ready ? "已取消就绪" : "已确认就绪",
                            )
                          }
                        >
                          {myParticipant.ready ? "取消就绪" : "确认就绪"}
                        </Button>
                      )}
                    {selectedRoom.allowedActions.includes("start") && (
                      <Button
                        size="sm"
                        variant="primary"
                        isDisabled={busy}
                        onPress={() =>
                          void runAction(
                            () =>
                              controlRopePkRoom(selectedRoom.id, {
                                schoolId,
                                command: "START",
                                version: selectedRoom.version,
                              }),
                            "PK 已发令开赛",
                          )
                        }
                      >
                        发令开始
                      </Button>
                    )}
                    {selectedRoom.allowedActions.includes("pause") && (
                      <Button
                        size="sm"
                        variant="secondary"
                        isDisabled={busy}
                        onPress={() =>
                          void runAction(
                            () =>
                              controlRopePkRoom(selectedRoom.id, {
                                schoolId,
                                command: "PAUSE",
                                version: selectedRoom.version,
                              }),
                            "已暂停比赛",
                          )
                        }
                      >
                        暂停
                      </Button>
                    )}
                    {selectedRoom.allowedActions.includes("resume") && (
                      <Button
                        size="sm"
                        variant="primary"
                        isDisabled={busy}
                        onPress={() =>
                          void runAction(
                            () =>
                              controlRopePkRoom(selectedRoom.id, {
                                schoolId,
                                command: "RESUME",
                                version: selectedRoom.version,
                              }),
                            "已继续比赛",
                          )
                        }
                      >
                        继续
                      </Button>
                    )}
                    {selectedRoom.allowedActions.includes("stop") && (
                      <Button
                        size="sm"
                        variant="danger"
                        isDisabled={busy}
                        onPress={() =>
                          void runAction(
                            () =>
                              controlRopePkRoom(selectedRoom.id, {
                                schoolId,
                                command: "STOP",
                                version: selectedRoom.version,
                              }),
                            "已急停结束比赛",
                          )
                        }
                      >
                        急停结束
                      </Button>
                    )}
                    {selectedRoom.allowedActions.includes("publish") && (
                      <Button
                        size="sm"
                        variant="primary"
                        isDisabled={busy}
                        onPress={() =>
                          void runAction(
                            () =>
                              publishRopePkRoom(selectedRoom.id, {
                                schoolId,
                                version: selectedRoom.version,
                              }),
                            "战报已发布锁定",
                          )
                        }
                      >
                        发布锁定战报
                      </Button>
                    )}
                  </div>
                </div>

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
                    hideTitle: true,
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
              </>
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

      <Modal
        isOpen={Boolean(dialogMode)}
        onOpenChange={(open) => {
          if (!open) setDialogMode(null);
        }}
      >
        <Modal.Backdrop isDismissable>
          <Modal.Container size="sm" placement="center">
            <Modal.Dialog>
              <Modal.Header>
                <Modal.Heading>
                  {dialogMode === "create"
                    ? "发起跨班 / 跨校 PK 房"
                    : "输入 6 位邀请码加入 PK"}
                </Modal.Heading>
              </Modal.Header>
              <Modal.Body className="rope-pk-dialog-body">
                {dialogMode === "join" && (
                  <div className="rope-pk-field">
                    <span className="rope-pk-field-label">6 位数字邀请码</span>
                    <Input
                      aria-label="6 位数字邀请码"
                      placeholder="例如 652918"
                      maxLength={6}
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value)}
                    />
                  </div>
                )}
                <div className="rope-pk-field">
                  <span className="rope-pk-field-label">选择本校参赛场次</span>
                  <Select
                    aria-label="选择本校参赛场次"
                    selectedKey={sessionId || null}
                    onSelectionChange={(k) => setSessionId(String(k ?? ""))}
                  >
                    <Select.Trigger>
                      <Select.Value />
                      <Select.Indicator />
                    </Select.Trigger>
                    <Select.Popover>
                      <ListBox>
                        {schoolSessions.map((s) => (
                          <ListBox.Item
                            key={s.id}
                            id={s.id}
                            textValue={s.title}
                          >
                            {s.title}
                          </ListBox.Item>
                        ))}
                      </ListBox>
                    </Select.Popover>
                  </Select>
                </div>
                {dialogMode === "create" && (
                  <div className="rope-pk-field">
                    <span className="rope-pk-field-label">计分方式</span>
                    <Select
                      aria-label="计分方式"
                      selectedKey={scoringMode}
                      onSelectionChange={(k) =>
                        setScoringMode(
                          k === "total_jumps" ? "total_jumps" : "avg_jumps",
                        )
                      }
                    >
                      <Select.Trigger>
                        <Select.Value />
                        <Select.Indicator />
                      </Select.Trigger>
                      <Select.Popover>
                        <ListBox>
                          <ListBox.Item
                            id="avg_jumps"
                            textValue="按人均次数（推荐）"
                          >
                            按人均次数（推荐）
                          </ListBox.Item>
                          <ListBox.Item
                            id="total_jumps"
                            textValue="按班级总次数"
                          >
                            按班级总次数
                          </ListBox.Item>
                        </ListBox>
                      </Select.Popover>
                    </Select>
                  </div>
                )}
              </Modal.Body>
              <Modal.Footer>
                <Button variant="secondary" onPress={() => setDialogMode(null)}>
                  取消
                </Button>
                <Button
                  variant="primary"
                  isDisabled={busy}
                  onPress={() => void handleSubmitDialog()}
                >
                  {dialogMode === "create" ? "创建房间" : "立即加入"}
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </section>
  );
}
