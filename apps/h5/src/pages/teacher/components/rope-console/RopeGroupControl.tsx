import { Button, Spinner, Switch } from "@heroui/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useClassStudents } from "../../../../shared/hooks/mobile/use-teacher-classes";
import {
  useRopeDevices,
  useRopeLiveSession,
  useRopeSessionAttendance,
  useRopeSessionDetail,
  useRopeSessionRecords,
  useTeacherRopeActions,
} from "../../../../shared/hooks/mobile/use-teacher-rope";
import { useApiEvents } from "../../../../shared/stores/api-events";
import "./RopeGroupControl.css";
import { createIdempotencyKey } from "@smart-sport/api-client";
import {
  RopeStudentSheet,
  type RopeStudentSheetTarget,
} from "./RopeStudentSheet";
import {
  controlsForStatus,
  formatClock,
  modeSeconds,
  ROPE_MODE_OPTIONS,
  ROPE_STATUS_LABEL,
  recordLeaderboard,
} from "./rope-console-logic";

type ViewMode = "matrix" | "list";

/**
 * 课堂群控发令（1:1 还原设计稿方案 B classroomControl，接真实 T-232 接口）：
 * 翡翠 Hero 卡：班级标题与在线数、三段模式（1分钟/2分钟/自由跳，PATCH 场次 mode）、
 * 大倒计时、主按钮按状态机点亮（▶ 一键统一开始 / ■ 结束并保存）、设备状态（低电）入口；
 * 下方白卡为全班实时监控，矩阵/榜单可切，点学生卡开换绳/见习抽屉。
 * 模式切换只在未开赛（draft/ready）时可用，开赛后保持模式避免中途改规则；
 * 自动保存/低电提醒两开关只影响本机提示节奏（结束后自动同步由服务端落盘）。
 */
export function RopeGroupControl({
  schoolId,
  sessionId,
  classKind: initialKind,
  classId: initialClassId,
  className,
  calendar,
  onBack,
  onOpenScreen,
  onOpenDevices,
  onOpenStudentProfile,
  onOpenAttendance,
}: {
  schoolId: string;
  sessionId: string;
  classKind: "admin" | "teaching";
  classId: string;
  className: string;
  calendar: { academicYearId: string; semesterId: string };
  onBack: () => void;
  onOpenScreen: () => void;
  onOpenDevices: () => void;
  onOpenStudentProfile: (studentId: string) => void;
  onOpenAttendance: () => void;
}) {
  const actions = useTeacherRopeActions();
  const detail = useRopeSessionDetail(sessionId);
  const recordsQuery = useRopeSessionRecords(sessionId);
  const attendanceQuery = useRopeSessionAttendance(sessionId);
  const devicesQuery = useRopeDevices();
  const live = useRopeLiveSession(schoolId || null, sessionId);

  const session = detail.data;
  const status = live.status ?? session?.status ?? "draft";
  const controls = controlsForStatus(status);
  const records = live.records.length
    ? live.records
    : (recordsQuery.data?.items ?? []);
  const attendances = live.attendances.length
    ? live.attendances
    : (attendanceQuery.data?.items ?? []);
  const devices = devicesQuery.data?.items ?? [];

  const [viewMode, setViewMode] = useState<ViewMode>("matrix");
  const [sheetTarget, setSheetTarget] = useState<RopeStudentSheetTarget | null>(
    null,
  );
  const [autoSave, setAutoSave] = useState(true);
  const [lowBatteryAlert, setLowBatteryAlert] = useState(true);
  const [remain, setRemain] = useState<number | null>(null);
  const [controlKey, setControlKey] = useState(() => createIdempotencyKey());

  const mode = session?.mode ?? "countdown_60";
  const modeLabel =
    ROPE_MODE_OPTIONS.find((o) => o.value === mode)?.label ?? "自由跳";
  const canChangeMode = status === "draft" || status === "ready";
  const running = status === "running";

  const onlineCount = devices.filter(
    (d) => d.status !== "offline" && d.status !== "maintenance",
  ).length;
  const lowCount = devices.filter(
    (d) =>
      (d.status === "low_battery" || (d.battery != null && d.battery < 20)) &&
      d.status !== "offline",
  ).length;

  // 倒计时只做本地展示：开始时按模式秒数递减，服务端 serverStartAt 为准刷新时以状态覆盖。
  useEffect(() => {
    if (!running) return;
    setRemain((prev) => prev ?? modeSeconds(mode));
    const timer = window.setInterval(() => {
      setRemain((prev) => (prev == null ? prev : Math.max(0, prev - 1)));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [running, mode]);
  useEffect(() => {
    if (!running) setRemain(null);
  }, [running]);

  const remainSeconds =
    remain ?? (status === "paused" ? modeSeconds(mode) : modeSeconds(mode));

  const recordByStudent = useMemo(() => {
    const map = new Map<string, number>();
    for (const record of records) map.set(record.studentId, record.jumps);
    return map;
  }, [records]);

  const attendanceByStudent = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of attendances) map.set(item.studentId, item.status);
    return map;
  }, [attendances]);

  const leaderboard = recordLeaderboard(records);
  // 学生姓名来自班级名单（群控矩阵需要姓名）；仅取 id→姓名映射，名单接口不下发证件。
  const studentsQuery = useClassStudents(
    initialKind as "admin" | "teaching",
    initialClassId,
    calendar,
  );
  const studentLabels = useMemo(() => {
    const map = new Map<string, string>();
    for (const student of studentsQuery.data?.items ?? [])
      map.set(student.id, student.name);
    return map;
  }, [studentsQuery.data]);

  const nameOf = useCallback(
    (studentId: string) => studentLabels.get(studentId) ?? "学生",
    [studentLabels],
  );

  const matrixStudents = useMemo(() => {
    const ids = new Set<string>([
      ...recordByStudent.keys(),
      ...attendanceByStudent.keys(),
      ...studentLabels.keys(),
    ]);
    return [...ids].map((id) => {
      const att = attendanceByStudent.get(id);
      const stateLabel =
        att === "leave"
          ? "见习"
          : att === "absent"
            ? "缺勤"
            : att === "present" || att === "late"
              ? "出勤"
              : "待点名";
      const device = devices.find(
        (d) => d.ownerStudentId === id || d.status === "in_use",
      );
      const low = device?.battery != null && device.battery < 20;
      return {
        id,
        name: studentLabels.get(id) ?? "学生",
        count: recordByStudent.get(id) ?? null,
        stateLabel,
        low: Boolean(low),
        battery: device?.battery ?? null,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordByStudent, attendanceByStudent, studentLabels, devices]);

  const notify = (message: string) =>
    useApiEvents.getState().notifySuccess(message, "操作成功");
  const fail = (caught: unknown, fallback: string) =>
    useApiEvents
      .getState()
      .notifyError(
        caught instanceof Error ? caught.message : fallback,
        "操作失败",
      );

  const sendControl = (command: (typeof controls)[number]["command"]) => {
    actions.control.mutate(
      {
        sessionId,
        body: {
          command,
          ...(live.version != null
            ? { version: live.version }
            : session?.version != null
              ? { version: session.version }
              : {}),
        },
        idempotencyKey: controlKey,
      },
      {
        onSuccess: () => {
          setControlKey(createIdempotencyKey());
          notify(
            command === "START"
              ? "全班已统一开始"
              : command === "STOP"
                ? autoSave
                  ? "已结束并自动保存全班跳绳记录"
                  : "已结束本轮计时"
                : "指令已下发",
          );
          void detail.refetch();
        },
        onError: (caught) => fail(caught, "发令失败，请重试。"),
      },
    );
  };

  const changeMode = (next: (typeof ROPE_MODE_OPTIONS)[number]["value"]) => {
    if (!session || next === mode || !canChangeMode) return;
    actions.updateSession.mutate(
      {
        sessionId,
        body: {
          academicYearId: session.academicYearId,
          semesterId: session.semesterId,
          sessionType: session.sessionType,
          title: session.title,
          mode: next,
          targetValue:
            next === "target_count"
              ? (session.targetValue ?? undefined)
              : undefined,
          classIds: session.classIds.length
            ? session.classIds
            : [initialClassId],
          version: session.version,
          ...(session.competitionRule &&
          Object.keys(session.competitionRule).length > 0
            ? { competitionRule: session.competitionRule }
            : {}),
        },
        idempotencyKey: createIdempotencyKey(),
      },
      {
        onSuccess: () => {
          notify(
            `跳绳模式已切换为${next === "countdown_60" ? "1分钟定时" : next === "countdown_120" ? "2分钟耐力" : "自由跳"}`,
          );
          void detail.refetch();
        },
        onError: (caught) => fail(caught, "模式切换失败，开赛后不可更改。"),
      },
    );
  };

  const swapRope = (studentId: string) => {
    setSheetTarget(null);
    // 换绳走按箱自动配对：取第一只在箱充电箱；真实满电绳由服务端挑空闲绳。
    const box = devices.find((d) => d.boxId)?.boxId;
    if (!box) {
      useApiEvents
        .getState()
        .notifySuccess("现场换绳请先在「动态领绳」选充电箱自动配对", "提示");
      return;
    }
    actions.autoLease.mutate(
      {
        sessionId,
        body: { boxId: box, studentId, expiresInMinutes: 60 },
        idempotencyKey: createIdempotencyKey(),
      },
      {
        onSuccess: () => notify(`已为 ${nameOf(studentId)} 更换满电备用绳`),
        onError: (caught) => fail(caught, "换绳失败，充电箱可能没有空闲绳。"),
      },
    );
  };

  const toggleExempt = (studentId: string, exempt: boolean) => {
    setSheetTarget(null);
    actions.submitAttendance.mutate(
      {
        sessionId,
        body: {
          studentId,
          status: exempt ? "leave" : "present",
          method: "manual",
        },
        idempotencyKey: createIdempotencyKey(),
      },
      {
        onSuccess: () => {
          notify(
            exempt
              ? `已标记 ${nameOf(studentId)} 为见习`
              : `已恢复 ${nameOf(studentId)} 参训`,
          );
          void attendanceQuery.refetch();
        },
        onError: (caught) => fail(caught, "见习标记失败，请重试。"),
      },
    );
  };

  if (detail.isPending) {
    return (
      <p className="rope-group-state" role="status">
        <Spinner size="sm" /> 正在加载课堂群控台…
      </p>
    );
  }
  if (detail.isError || !session) {
    return (
      <div className="rope-group-state" role="alert">
        <span>场次加载失败，可能不在你任教班级范围内。</span>
        <Button variant="ghost" size="sm" onPress={onBack}>
          ‹ 返回
        </Button>
      </div>
    );
  }

  const primaryControl = running
    ? controls.find((c) => c.command === "STOP")
    : (controls.find((c) => c.command === "START") ??
      controls.find((c) => c.command === "READY"));
  const secondaryControls = controls.filter((c) => c !== primaryControl);

  return (
    <section className="rope-group" aria-label="课堂群控发令">
      <div className="rope-group-hero">
        <div className="rope-group-hero-top">
          <div>
            <p>课堂群控发令</p>
            <h2>
              {className} · {onlineCount}/
              {devices.length || matrixStudents.length} 根在线
            </h2>
          </div>
          <span className="rope-group-status-pill">
            {ROPE_STATUS_LABEL[status]}
          </span>
        </div>

        <div
          className="rope-group-modes"
          role="radiogroup"
          aria-label="跳绳模式"
        >
          {ROPE_MODE_OPTIONS.map((option) => (
            <Button
              key={option.value}
              variant="ghost"
              aria-checked={option.value === mode}
              aria-pressed={option.value === mode}
              className={
                option.value === mode
                  ? "rope-group-mode rope-group-mode--active"
                  : "rope-group-mode"
              }
              isDisabled={!canChangeMode || actions.updateSession.isPending}
              onPress={() => changeMode(option.value)}
            >
              {option.label}
            </Button>
          ))}
        </div>
        {!canChangeMode ? (
          <p className="rope-group-mode-hint">
            已开赛，模式保持 {modeLabel}；结束后自动保存全班记录。
          </p>
        ) : null}

        <div className="rope-group-timer">
          <strong className="tabular-nums">{formatClock(remainSeconds)}</strong>
          <span>
            {running
              ? "全班跳绳数据实时回传中…"
              : "点击学生卡片可现场换备用绳或标记见习"}
          </span>
        </div>

        <div className="rope-group-actions">
          {primaryControl ? (
            <Button
              variant="ghost"
              className={
                primaryControl.command === "STOP"
                  ? "rope-group-main rope-group-main--stop"
                  : "rope-group-main"
              }
              isDisabled={actions.control.isPending}
              onPress={() => sendControl(primaryControl.command)}
            >
              {primaryControl.command === "START"
                ? "▶ 一键统一开始"
                : primaryControl.command === "READY"
                  ? "▶ 准备就绪"
                  : "■ 结束并保存"}
            </Button>
          ) : (
            <span className="rope-group-maintext">场次已锁定</span>
          )}
          <Button
            variant="ghost"
            className="rope-group-devices"
            onPress={onOpenDevices}
          >
            设备状态（{lowCount} 低电）
          </Button>
        </div>

        {secondaryControls.length > 0 ? (
          <div className="rope-group-secondary">
            {secondaryControls.map((control) => (
              <Button
                key={control.command}
                variant="ghost"
                className="rope-group-secondary-btn"
                isDisabled={actions.control.isPending}
                onPress={() => sendControl(control.command)}
              >
                {control.label}
              </Button>
            ))}
            <Button
              variant="ghost"
              className="rope-group-secondary-btn"
              onPress={onOpenAttendance}
            >
              随堂考勤
            </Button>
            <Button
              variant="ghost"
              className="rope-group-secondary-btn"
              onPress={onOpenScreen}
            >
              大屏遥控
            </Button>
          </div>
        ) : (
          <div className="rope-group-secondary">
            <Button
              variant="ghost"
              className="rope-group-secondary-btn"
              onPress={onOpenAttendance}
            >
              随堂考勤
            </Button>
            <Button
              variant="ghost"
              className="rope-group-secondary-btn"
              onPress={onOpenScreen}
            >
              大屏遥控
            </Button>
          </div>
        )}
      </div>

      <div className="rope-group-card">
        <div className="rope-group-card-head">
          <h3>全班实时监控（{matrixStudents.length}人）</h3>
          <div
            className="rope-group-viewseg"
            role="tablist"
            aria-label="监控视图"
          >
            <Button
              variant="ghost"
              aria-selected={viewMode === "matrix"}
              aria-pressed={viewMode === "matrix"}
              className={
                viewMode === "matrix"
                  ? "rope-group-viewbtn rope-group-viewbtn--active"
                  : "rope-group-viewbtn"
              }
              onPress={() => setViewMode("matrix")}
            >
              矩阵
            </Button>
            <Button
              variant="ghost"
              aria-selected={viewMode === "list"}
              aria-pressed={viewMode === "list"}
              className={
                viewMode === "list"
                  ? "rope-group-viewbtn rope-group-viewbtn--active"
                  : "rope-group-viewbtn"
              }
              onPress={() => setViewMode("list")}
            >
              榜单
            </Button>
          </div>
        </div>

        {matrixStudents.length === 0 ? (
          <p className="rope-group-hint">
            还没有学生数据，先做随堂考勤或等设备上报后这里会实时刷新。
          </p>
        ) : viewMode === "matrix" ? (
          <div className="rope-group-matrix">
            {matrixStudents.map((student) => (
              <Button
                key={student.id}
                variant="ghost"
                className="rope-group-student"
                aria-label={`${student.name}，${student.stateLabel}，${student.count != null ? `${student.count}次` : "暂无计数"}，点按换绳或标记见习`}
                onPress={() =>
                  setSheetTarget({
                    studentId: student.id,
                    name: student.name,
                    count: student.count,
                    battery: student.battery,
                    stateLabel: student.stateLabel,
                  })
                }
              >
                <span className="rope-group-student-name">
                  {student.name}
                  <span
                    className={
                      student.low
                        ? "rope-group-dot rope-group-dot--low"
                        : student.stateLabel === "见习"
                          ? "rope-group-dot rope-group-dot--amber"
                          : student.stateLabel === "缺勤"
                            ? "rope-group-dot rope-group-dot--rose"
                            : "rope-group-dot"
                    }
                    aria-hidden="true"
                  />
                </span>
                <span className="rope-group-student-count tabular-nums">
                  {student.count != null ? student.count : "--"}
                </span>
              </Button>
            ))}
          </div>
        ) : (
          <div className="rope-group-board">
            {leaderboard.slice(0, 10).map((record, index) => (
              <div key={record.id} className="rope-group-board-row">
                <span className="rope-group-board-rank tabular-nums">
                  {index + 1}
                </span>
                <span className="rope-group-board-name">
                  {nameOf(record.studentId)}
                </span>
                <span className="rope-group-board-count tabular-nums">
                  {record.jumps} 次
                </span>
              </div>
            ))}
            {leaderboard.length === 0 ? (
              <p className="rope-group-hint">
                暂无计数，开始后这里按次数实时排名。
              </p>
            ) : null}
          </div>
        )}

        <div className="rope-group-switch-row">
          <span>结束后自动保存跳绳记录</span>
          <Switch.Root
            aria-label="结束后自动保存跳绳记录"
            isSelected={autoSave}
            onChange={setAutoSave}
          >
            <Switch.Content>
              <Switch.Control>
                <Switch.Thumb />
              </Switch.Control>
            </Switch.Content>
          </Switch.Root>
        </div>
        <div className="rope-group-switch-row">
          <span>低电量跳绳提醒</span>
          <Switch.Root
            aria-label="低电量跳绳提醒"
            isSelected={lowBatteryAlert}
            onChange={setLowBatteryAlert}
          >
            <Switch.Content>
              <Switch.Control>
                <Switch.Thumb />
              </Switch.Control>
            </Switch.Content>
          </Switch.Root>
        </div>
        {lowBatteryAlert && lowCount > 0 ? (
          <p className="rope-group-lowhint" role="status">
            本班还有 {lowCount} 根跳绳低电，请在学生卡点按换满电备用绳。
          </p>
        ) : null}
      </div>

      <RopeStudentSheet
        isOpen={sheetTarget != null}
        target={sheetTarget}
        onClose={() => setSheetTarget(null)}
        onSwapRope={swapRope}
        onToggleExempt={toggleExempt}
        onOpenProfile={(studentId) => {
          setSheetTarget(null);
          onOpenStudentProfile(studentId);
        }}
      />
    </section>
  );
}
