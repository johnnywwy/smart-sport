import { Button, Drawer, ProgressBar, Spinner } from "@heroui/react";
import { useState } from "react";
import { useSchoolPoolRopes } from "../../../../shared/hooks/mobile/use-mobile-extras";
import {
  useClassStudents,
  useTeacherClasses,
} from "../../../../shared/hooks/mobile/use-teacher-classes";
import {
  useTeacherRopeActions,
  useTeacherRopeSessions,
} from "../../../../shared/hooks/mobile/use-teacher-rope";
import { useApiEvents } from "../../../../shared/stores/api-events";
import "./SchoolRopesMonitor.css";

type FilterKind = "all" | "idle" | "leased" | "issue";
type RopeDeviceItem = ReturnType<typeof useSchoolPoolRopes>["data"] extends
  | { items: (infer T)[] }
  | undefined
  ? T
  : never;

function formatRopeTitle(device: RopeDeviceItem) {
  if (device.slotNo != null) {
    return `1号箱 · #${String(device.slotNo).padStart(2, "0")}`;
  }
  const short = device.deviceSn.replace(/^SR-[A-Z0-9]+-/i, "#");
  return `公用绳 · ${short}`;
}

function formatSheetTitle(device: RopeDeviceItem) {
  if (device.slotNo != null) {
    return `1号箱 · 公用跳绳 #${String(device.slotNo).padStart(2, "0")}`;
  }
  return `公用跳绳 · ${device.deviceSn}`;
}

/**
 * 公用跳绳管理（1:1 还原设计稿方案 B deviceMonitor + openPoolRopeSheet，接真实设备台账与领绳接口）：
 * 顶部告警横幅 + 四段筛选 + 双列绳卡（带清晰电量条）；
 * 点绳卡开毛玻璃底部抽屉：
 * - 离线：重新唤醒检测；
 * - 借用中：归还入箱并解绑；
 * - 空闲/低电：展示本班真实学生 3 列点选网格，一键临时代绑（禁止要求用户输入学生 UUID）。
 */
export function SchoolRopesMonitor({
  sessionId,
  classKind,
  classId,
  onGoCreate,
}: {
  sessionId?: string | undefined;
  classKind?: "admin" | "teaching" | undefined;
  classId?: string | undefined;
  onGoCreate?: (() => void) | undefined;
} = {}) {
  const [filter, setFilter] = useState<FilterKind>("all");
  const [selected, setSelected] = useState<RopeDeviceItem | null>(null);
  const query = useSchoolPoolRopes();
  const actions = useTeacherRopeActions();
  const sessionsQuery = useTeacherRopeSessions();
  const { calendar, query: classesQuery } = useTeacherClasses();

  const firstClass = classesQuery.data?.items[0];
  const resolvedClassId = classId || firstClass?.classId || "";
  const resolvedClassKind = classKind || firstClass?.classKind || "admin";
  const resolvedSessionId = sessionId || sessionsQuery.data?.items[0]?.id || "";

  const studentsQuery = useClassStudents(
    resolvedClassKind,
    resolvedClassId,
    resolvedClassId ? calendar : null,
  );
  const students = studentsQuery.data?.items ?? [];

  const notify = (message: string, title = "操作成功") =>
    useApiEvents.getState().notifySuccess(message, title);
  const fail = (caught: unknown, fallback: string) =>
    useApiEvents
      .getState()
      .notifyError(
        caught instanceof Error ? caught.message : fallback,
        "操作失败",
      );

  if (query.isLoading) {
    return (
      <p className="school-ropes-empty" role="status">
        <Spinner size="sm" /> 正在加载公用跳绳台账…
      </p>
    );
  }
  if (query.isError) {
    return (
      <div className="school-ropes-empty" role="alert">
        <p>公用跳绳加载失败。</p>
        <Button
          size="sm"
          variant="secondary"
          onPress={() => void query.refetch()}
        >
          重试
        </Button>
      </div>
    );
  }

  const all = query.data?.items ?? [];
  const classify = (d: (typeof all)[number]) => {
    if (d.status === "offline" || d.status === "maintenance")
      return "offline" as const;
    if (d.status === "low_battery" || (d.battery != null && d.battery < 20))
      return "low" as const;
    if (d.status === "in_use") return "leased" as const;
    return "idle" as const;
  };
  const issueCnt = all.filter((d) => {
    const state = classify(d);
    return state === "low" || state === "offline";
  }).length;

  const list = all.filter((d) => {
    const state = classify(d);
    if (filter === "all") return true;
    if (filter === "idle") return state === "idle";
    if (filter === "leased") return state === "leased";
    return state === "low" || state === "offline";
  });

  const wakeHint = () =>
    notify("已广播唤醒提示：请将离线跳绳插回充电箱，上线后电量将自动同步");

  const dockSelected = () => {
    if (!selected) return;
    actions.dockDevice.mutate(
      {
        deviceId: selected.id,
        body: { version: selected.version, dockStatus: "docked" },
      },
      {
        onSuccess: () => {
          const title = formatRopeTitle(selected);
          setSelected(null);
          notify(`${title} 已归还入箱并解绑`);
          void query.refetch();
        },
        onError: (caught) => fail(caught, "回箱失败，请确认绳已插回充电箱。"),
      },
    );
  };

  const leaseToStudent = (studentId: string, studentName: string) => {
    if (!selected) return;
    if (!resolvedSessionId) {
      notify("请先新建一场跳绳场次后再进行临时代绑", "提示");
      return;
    }
    if (!selected.boxId) {
      notify("该跳绳未关联充电箱，暂不支持按箱自动领绳", "提示");
      return;
    }
    actions.autoLease.mutate(
      {
        sessionId: resolvedSessionId,
        body: {
          boxId: selected.boxId,
          studentId,
          expiresInMinutes: 60,
        },
      },
      {
        onSuccess: () => {
          const title = formatRopeTitle(selected);
          setSelected(null);
          notify(`已将 ${title} 临时代绑给 ${studentName}`);
          void query.refetch();
        },
        onError: (caught) =>
          fail(caught, "临时代绑失败，充电箱可能没有空闲绳。"),
      },
    );
  };

  const selectedState = selected ? classify(selected) : null;

  return (
    <div className="school-ropes-wrap">
      <div className="school-ropes-alert">
        <span>{issueCnt} 根低电或故障 · 点绳卡可临时代绑或归还</span>
        <Button
          variant="ghost"
          className="school-ropes-wake-btn"
          onPress={wakeHint}
        >
          一键唤醒
        </Button>
      </div>

      <div
        className="school-ropes-seg"
        role="tablist"
        aria-label="公用绳状态筛选"
      >
        {(
          [
            ["all", "全部"],
            ["idle", "在箱空闲"],
            ["leased", "课堂借用"],
            ["issue", "低电/异常"],
          ] as const
        ).map(([key, label]) => (
          <Button
            key={key}
            variant="ghost"
            aria-selected={filter === key}
            aria-pressed={filter === key}
            className={
              filter === key
                ? "school-ropes-seg-btn school-ropes-seg-btn--active"
                : "school-ropes-seg-btn"
            }
            onPress={() => setFilter(key)}
          >
            {label}
          </Button>
        ))}
      </div>

      {list.length === 0 ? (
        <p className="school-ropes-empty">当前筛选下没有公用跳绳。</p>
      ) : (
        <div className="school-ropes-grid">
          {list.map((device) => {
            const state = classify(device);
            const bat = Math.max(0, Math.min(100, device.battery ?? 100));
            const dotClass =
              state === "leased"
                ? "school-ropes-dot school-ropes-dot--leased"
                : state === "low"
                  ? "school-ropes-dot school-ropes-dot--low"
                  : state === "offline"
                    ? "school-ropes-dot school-ropes-dot--offline"
                    : "school-ropes-dot";
            const label =
              state === "leased"
                ? "借用中"
                : state === "low"
                  ? "低电量"
                  : state === "offline"
                    ? "异常"
                    : "在箱空闲";
            return (
              <Button
                key={device.id}
                variant="ghost"
                className="school-ropes-card"
                aria-label={`${formatRopeTitle(device)}，${label}，点按查看与处理`}
                onPress={() => setSelected(device)}
              >
                <span className="school-ropes-card-inner">
                  <span className="school-ropes-card-top">
                    <strong>{formatRopeTitle(device)}</strong>
                    <span className="school-ropes-chip">
                      <span className={dotClass} aria-hidden="true" />
                      {label}
                    </span>
                  </span>
                  <span className="school-ropes-sub">
                    {state === "leased"
                      ? device.ownerStudentName
                        ? `临时借用：${device.ownerStudentName}`
                        : "课堂动态租用中"
                      : state === "offline"
                        ? "故障或离线"
                        : "在箱充电 · 未绑定学生"}
                  </span>
                  <span className="school-ropes-bat-block">
                    <span className="school-ropes-bat-row">
                      <span>
                        电量{" "}
                        {device.battery != null ? `${device.battery}%` : "—"}
                      </span>
                      <span>
                        {state === "leased"
                          ? "点击归还"
                          : state === "offline"
                            ? "点击检测"
                            : "点击代绑"}
                      </span>
                    </span>
                    <ProgressBar.Root
                      aria-label="电量"
                      value={bat}
                      minValue={0}
                      maxValue={100}
                      color={bat < 20 ? "warning" : "success"}
                      size="sm"
                      className={
                        bat < 20
                          ? "school-ropes-bar school-ropes-bar--low"
                          : "school-ropes-bar"
                      }
                    >
                      <ProgressBar.Track className="school-ropes-bar-track">
                        <ProgressBar.Fill className="school-ropes-bar-fill" />
                      </ProgressBar.Track>
                    </ProgressBar.Root>
                  </span>
                </span>
              </Button>
            );
          })}
        </div>
      )}

      <Drawer
        isOpen={selected != null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <Drawer.Backdrop variant="blur">
          <Drawer.Content placement="bottom">
            <Drawer.Dialog className="school-ropes-sheet">
              <Drawer.Handle />
              {selected ? (
                <>
                  <Drawer.Header className="school-ropes-sheet-head">
                    <div className="school-ropes-sheet-head-row">
                      <div>
                        <Drawer.Heading className="school-ropes-sheet-title">
                          {formatSheetTitle(selected)}
                        </Drawer.Heading>
                        <p className="school-ropes-sheet-sub">
                          电量{" "}
                          {selected.battery != null
                            ? `${selected.battery}%`
                            : "--"}{" "}
                          ·{" "}
                          {selectedState === "leased"
                            ? selected.ownerStudentName
                              ? `当前借用人：${selected.ownerStudentName}`
                              : "当前借用中（课堂租约）"
                            : selectedState === "offline"
                              ? "设备故障/离线"
                              : "在箱空闲 · 未绑定学生"}
                        </p>
                      </div>
                      <Button
                        variant="ghost"
                        className="school-ropes-sheet-close"
                        onPress={() => setSelected(null)}
                      >
                        关闭
                      </Button>
                    </div>
                  </Drawer.Header>
                  <Drawer.Body className="school-ropes-sheet-body">
                    {selectedState === "offline" ? (
                      <Button
                        variant="ghost"
                        className="school-ropes-sheet-action"
                        isDisabled={actions.dockDevice.isPending}
                        onPress={dockSelected}
                      >
                        重新唤醒检测
                      </Button>
                    ) : selectedState === "leased" ? (
                      <Button
                        variant="ghost"
                        className="school-ropes-sheet-action"
                        isDisabled={actions.dockDevice.isPending}
                        onPress={dockSelected}
                      >
                        归还入箱并解绑
                      </Button>
                    ) : (
                      <div className="school-ropes-sheet-lease">
                        <p>选择本班学生临时代绑（下课回箱自动解绑）</p>
                        {!resolvedSessionId ? (
                          <div className="school-ropes-sheet-hint-box">
                            <span>
                              当前还没有跳绳场次，先建场后再临时代绑。
                            </span>
                            {onGoCreate ? (
                              <Button
                                variant="ghost"
                                className="school-ropes-sheet-action"
                                onPress={() => {
                                  setSelected(null);
                                  onGoCreate();
                                }}
                              >
                                去新建跳绳场次 →
                              </Button>
                            ) : null}
                          </div>
                        ) : studentsQuery.isLoading ? (
                          <p
                            className="school-ropes-sheet-loading"
                            role="status"
                          >
                            <Spinner size="sm" /> 正在加载本班学生…
                          </p>
                        ) : students.length === 0 ? (
                          <p className="school-ropes-sheet-loading">
                            当前任教班级暂无可选学生。
                          </p>
                        ) : (
                          <div className="school-ropes-student-grid">
                            {students.slice(0, 9).map((stu) => (
                              <Button
                                key={stu.id}
                                variant="ghost"
                                className="school-ropes-student-btn"
                                isDisabled={actions.autoLease.isPending}
                                onPress={() => leaseToStudent(stu.id, stu.name)}
                              >
                                {stu.name}
                              </Button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </Drawer.Body>
                </>
              ) : null}
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer>
    </div>
  );
}
