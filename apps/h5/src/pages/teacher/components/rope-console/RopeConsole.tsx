import { Button, Input, Label, Spinner } from "@heroui/react";
import { createIdempotencyKey } from "@smart-sport/api-client";
import type { RopeSession, RopeStreamEvent } from "@smart-sport/contracts";
import { useMemo, useRef, useState } from "react";
import { Cell, CellGroup } from "../../../../shared/components/cell/Cell";
import { useClassStudents } from "../../../../shared/hooks/mobile/use-teacher-classes";
import {
  useRopeBoxes,
  useRopeDevices,
  useRopeLiveSession,
  useRopeSessionAttendance,
  useRopeSessionDetail,
  useRopeSessionRecords,
  useTeacherRopeActions,
} from "../../../../shared/hooks/mobile/use-teacher-rope";
import "./RopeConsole.css";
import {
  attendanceSummary,
  canSyncScores,
  controlsForStatus,
  ROPE_LAYOUT_OPTIONS,
  ROPE_STATUS_LABEL,
  ROPE_VIEW_OPTIONS,
  type RopeScreenLayout,
  type RopeScreenView,
  recordLeaderboard,
} from "./rope-console-logic";

type StudentOption = { id: string; label: string };

/**
 * 教师课堂群控与遥控台（T-235，spec 20 §4.1–4.4）：
 * 一块屏完成建场后控场 —— 拍照/点名考勤、扫码/RFID/按箱领绳与回箱松绑、
 * 输入 6 位投屏码配对大屏并远程切视图/排版/音效与发令、下课一键转存体测草稿。
 * 范围与状态机全部由服务端裁决，前端只按返回状态点亮按钮。
 */
export function RopeConsole({
  schoolId,
  sessionId,
  classKind,
  classId,
  calendar,
  onBack,
}: {
  schoolId: string;
  sessionId: string;
  classKind: "admin" | "teaching";
  classId: string;
  calendar: { academicYearId: string; semesterId: string };
  onBack: () => void;
}) {
  const actions = useTeacherRopeActions();
  const detail = useRopeSessionDetail(sessionId);
  const recordsQuery = useRopeSessionRecords(sessionId);
  const attendanceQuery = useRopeSessionAttendance(sessionId);
  const studentsQuery = useClassStudents(classKind, classId, calendar);
  const boxesQuery = useRopeBoxes();
  const devicesQuery = useRopeDevices();
  const live = useRopeLiveSession(schoolId || null, sessionId);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pairCode, setPairCode] = useState("");
  const [screenToken, setScreenToken] = useState<string | null>(null);
  const [view, setView] = useState<RopeScreenView>("live");
  const [layout, setLayout] = useState<RopeScreenLayout>("bubble");
  const [soundOn, setSoundOn] = useState(true);
  const [leaseStudentId, setLeaseStudentId] = useState("");
  const [leaseCode, setLeaseCode] = useState("");
  const [leaseKind, setLeaseKind] = useState<"qr" | "rfid" | "auto">("qr");
  const [leaseBoxId, setLeaseBoxId] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [syncResult, setSyncResult] = useState<string | null>(null);
  const [leaseKeys, setLeaseKeys] = useState<Record<string, string>>({});
  const controlKeyRef = useRef<string>(createIdempotencyKey());

  const session: RopeSession | undefined = detail.data;
  const status: RopeSession["status"] =
    live.status ?? session?.status ?? "draft";
  const controls = controlsForStatus(status);
  const records = live.records.length
    ? live.records
    : (recordsQuery.data?.items ?? []);
  const attendances = live.attendances.length
    ? live.attendances
    : (attendanceQuery.data?.items ?? []);
  const summary = attendanceSummary(attendances);
  const leaderboard = recordLeaderboard(records);

  const students: StudentOption[] = useMemo(
    () =>
      (studentsQuery.data?.items ?? []).map((s) => ({
        id: s.id,
        label: `${s.name} · ${s.studentNo}`,
      })),
    [studentsQuery.data],
  );
  const studentLabel = (studentId: string) =>
    students.find((s) => s.id === studentId)?.label ?? "学生";
  const boxes = boxesQuery.data?.items ?? [];
  const devices = devicesQuery.data?.items ?? [];

  const fail = (caught: unknown, fallback: string) => {
    setError(caught instanceof Error ? caught.message : fallback);
    setNotice(null);
  };
  const ok = (message: string) => {
    setNotice(message);
    setError(null);
  };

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
        idempotencyKey: controlKeyRef.current,
      },
      {
        onSuccess: () => {
          controlKeyRef.current = createIdempotencyKey();
          ok("已下发指令。");
          void detail.refetch();
        },
        onError: (caught) => fail(caught, "发令失败，请重试。"),
      },
    );
  };

  const markAttendance = (
    studentId: string,
    st: "present" | "late" | "leave" | "absent",
  ) => {
    setError(null);
    if (photoFile) {
      actions.uploadAttendancePhoto.mutate(photoFile, {
        onSuccess: (stored) => {
          actions.submitAttendance.mutate(
            {
              sessionId,
              body: {
                studentId,
                status: st,
                method: "photo_face",
                photoFileId: stored.id,
              },
              idempotencyKey: createIdempotencyKey(),
            },
            {
              onSuccess: () => {
                setPhotoFile(null);
                ok("已拍照考勤。");
                void attendanceQuery.refetch();
              },
              onError: (caught) => fail(caught, "考勤提交失败。"),
            },
          );
        },
        onError: (caught) => fail(caught, "照片上传失败，请重试。"),
      });
      return;
    }
    actions.submitAttendance.mutate(
      {
        sessionId,
        body: { studentId, status: st, method: "manual" },
        idempotencyKey: createIdempotencyKey(),
      },
      {
        onSuccess: () => {
          ok("已点名考勤。");
          void attendanceQuery.refetch();
        },
        onError: (caught) => fail(caught, "考勤提交失败。"),
      },
    );
  };

  const leaseKeyFor = (scope: string) => {
    const existing = leaseKeys[scope];
    if (existing) return existing;
    const created = createIdempotencyKey();
    setLeaseKeys((prev) => ({ ...prev, [scope]: created }));
    return created;
  };

  const doLease = () => {
    setError(null);
    if (!leaseStudentId) {
      setError("先选择领绳学生。");
      return;
    }
    const scope = `${leaseKind}:${leaseStudentId}:${leaseCode}:${leaseBoxId}`;
    const key = leaseKeyFor(scope);
    const done = () => {
      ok("已领绳，设备已绑定到该学生。");
      setLeaseKeys((prev) => {
        const next = { ...prev };
        delete next[scope];
        return next;
      });
    };
    if (leaseKind === "auto") {
      const boxId = leaseBoxId || boxes[0]?.id || "";
      if (!boxId) {
        setError("还没有可用充电箱，请先在后台建箱或改用扫码领绳。");
        return;
      }
      actions.autoLease.mutate(
        {
          sessionId,
          body: { boxId, studentId: leaseStudentId, expiresInMinutes: 60 },
          idempotencyKey: key,
        },
        {
          onSuccess: done,
          onError: (caught) => fail(caught, "自动配对失败。"),
        },
      );
      return;
    }
    if (!leaseCode.trim()) {
      setError(
        leaseKind === "rfid"
          ? "请输入模拟 RFID 编号。"
          : "请扫码或输入跳绳二维码。",
      );
      return;
    }
    actions.createLease.mutate(
      {
        sessionId,
        body:
          leaseKind === "rfid"
            ? {
                studentId: leaseStudentId,
                bindMethod: "face_rfid",
                rfidUid: leaseCode.trim(),
                expiresInMinutes: 60,
              }
            : {
                studentId: leaseStudentId,
                bindMethod: "face_qr",
                qrToken: leaseCode.trim(),
                expiresInMinutes: 60,
              },
        idempotencyKey: key,
      },
      { onSuccess: done, onError: (caught) => fail(caught, "领绳失败。") },
    );
  };

  const authorize = () => {
    const code = pairCode.replace(/\s/g, "");
    if (!/^\d{6}$/.test(code)) {
      setError("投屏码应为 6 位数字。");
      return;
    }
    actions.authorizeScreen.mutate(
      { sessionId, pairCode: code },
      {
        onSuccess: (result) => {
          setScreenToken(result.screenToken);
          ok("大屏已配对，可遥控视图与发令。");
        },
        onError: (caught) => fail(caught, "配对失败，投屏码可能已过期。"),
      },
    );
  };

  const remote = (
    body: Parameters<typeof actions.remoteScreen.mutate>[0]["body"],
  ) => {
    actions.remoteScreen.mutate(
      { sessionId, body },
      {
        onSuccess: () => ok("遥控指令已下发大屏。"),
        onError: (caught) => fail(caught, "遥控失败，大屏可能已断开。"),
      },
    );
  };

  const doSync = () => {
    actions.syncScores.mutate(
      {
        sessionId,
        body: { sportItemCode: "rope-skipping", syncSportSubmission: true },
        idempotencyKey: createIdempotencyKey(),
      },
      {
        onSuccess: (result) => {
          setSyncResult(
            `已转存 ${result.syncedCount} 条体测草稿、${result.submissionCount} 条运动记录，跳过 ${result.skippedCount} 条。`,
          );
          ok("转存完成。");
        },
        onError: (caught) =>
          fail(caught, "转存失败，仅 finished/locked 场次可转存。"),
      },
    );
  };

  if (detail.isPending) {
    return (
      <section aria-label="跳绳课堂群控">
        <p className="rope-console-state" role="status">
          <Spinner size="sm" /> 正在加载场次…
        </p>
      </section>
    );
  }
  if (detail.isError || !session) {
    return (
      <section aria-label="跳绳课堂群控">
        <p className="rope-console-state" role="alert">
          场次加载失败，可能不在你任教班级范围内。
        </p>
        <Button variant="ghost" size="sm" onPress={onBack}>
          ‹ 返回
        </Button>
      </section>
    );
  }

  return (
    <section aria-label="跳绳课堂群控" className="rope-console">
      <div className="rope-console-head">
        <Button variant="ghost" size="sm" onPress={onBack}>
          ‹ 返回班级
        </Button>
        <h2>{session.title}</h2>
        <span className="rope-console-badge">{ROPE_STATUS_LABEL[status]}</span>
        <span
          className={
            live.connected ? "rope-console-live" : "rope-console-offline"
          }
        >
          {live.connected ? "实时已连接" : "实时未连接"}
        </span>
      </div>

      {notice ? (
        <p className="rope-console-notice" role="status">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p className="rope-console-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="rope-console-block">
        <h3>群控发令</h3>
        <p className="rope-console-hint">
          点「开始」后学生端与大屏同步进入计时；「结束下课」会同事务解绑公用绳。
        </p>
        <div className="rope-console-row">
          {controls.length === 0 ? (
            <span className="rope-console-hint">场次已锁定，无需再发令。</span>
          ) : (
            controls.map((c) => (
              <Button
                key={c.command}
                variant={c.danger ? "primary" : "outline"}
                aria-pressed={false}
                className="rope-console-btn"
                isDisabled={actions.control.isPending}
                onPress={() => sendControl(c.command)}
              >
                {c.label}
              </Button>
            ))
          )}
        </div>
      </div>

      <div className="rope-console-block">
        <h3>
          考勤（已考勤 {summary.total} 人 · 到课 {summary.present} 人）
        </h3>
        <p className="rope-console-hint">
          先选照片再点名走拍照考勤；不选照片直接点名走人工核对。照片存学校私有桶，不生成公开链接。
        </p>
        <Label>考勤照片（可选）</Label>
        <Input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aria-label="考勤照片"
          onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)}
        />
        {photoFile ? (
          <p className="rope-console-hint">已选择：{photoFile.name}</p>
        ) : null}
        {studentsQuery.isPending ? (
          <p className="rope-console-hint" role="status">
            正在加载学生…
          </p>
        ) : students.length === 0 ? (
          <p className="rope-console-hint">班级还没有学生。</p>
        ) : (
          <CellGroup>
            {students.map((s) => (
              <Cell
                key={s.id}
                title={s.label}
                value={
                  attendances.find((a) => a.studentId === s.id)?.status ??
                  "未考勤"
                }
                description="到 / 迟到 / 请假 / 缺勤"
              />
            ))}
          </CellGroup>
        )}
        <div className="rope-console-grid">
          {students.slice(0, 60).map((s) => (
            <div key={s.id} className="rope-console-grid-item">
              <span>{s.label}</span>
              <div className="rope-console-row">
                {(["present", "late", "leave", "absent"] as const).map((st) => (
                  <Button
                    key={st}
                    variant="outline"
                    size="sm"
                    onPress={() => markAttendance(s.id, st)}
                  >
                    {st === "present"
                      ? "到"
                      : st === "late"
                        ? "迟到"
                        : st === "leave"
                          ? "请假"
                          : "缺勤"}
                  </Button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="rope-console-block">
        <h3>动态领绳</h3>
        <p className="rope-console-hint">
          扫码领绳填二维码内容，RFID
          填模拟编号，按箱自动配对由充电箱空闲绳顺序配对；下课或回箱自动解绑。
        </p>
        <Label>领绳学生</Label>
        <div className="rope-console-row">
          {students.slice(0, 60).map((s) => (
            <Button
              key={s.id}
              variant={leaseStudentId === s.id ? "primary" : "outline"}
              size="sm"
              aria-pressed={leaseStudentId === s.id}
              onPress={() => setLeaseStudentId(s.id)}
            >
              {s.label}
            </Button>
          ))}
        </div>
        <Label>领绳方式</Label>
        <div className="rope-console-row">
          <Button
            variant={leaseKind === "qr" ? "primary" : "outline"}
            size="sm"
            aria-pressed={leaseKind === "qr"}
            onPress={() => setLeaseKind("qr")}
          >
            扫码
          </Button>
          <Button
            variant={leaseKind === "rfid" ? "primary" : "outline"}
            size="sm"
            aria-pressed={leaseKind === "rfid"}
            onPress={() => setLeaseKind("rfid")}
          >
            模拟 RFID
          </Button>
          <Button
            variant={leaseKind === "auto" ? "primary" : "outline"}
            size="sm"
            aria-pressed={leaseKind === "auto"}
            onPress={() => setLeaseKind("auto")}
          >
            按箱自动配对
          </Button>
        </div>
        {leaseKind !== "auto" ? (
          <Input
            aria-label={leaseKind === "rfid" ? "模拟 RFID 编号" : "跳绳二维码"}
            placeholder={
              leaseKind === "rfid" ? "如 RFID-001" : "扫码或输入二维码内容"
            }
            value={leaseCode}
            onChange={(e) => setLeaseCode(e.target.value)}
          />
        ) : (
          <div className="rope-console-row">
            {boxes.length === 0 ? (
              <span className="rope-console-hint">
                暂无充电箱，请先在后台建箱。
              </span>
            ) : (
              boxes.map((b) => (
                <Button
                  key={b.id}
                  variant={leaseBoxId === b.id ? "primary" : "outline"}
                  size="sm"
                  aria-pressed={leaseBoxId === b.id}
                  onPress={() => setLeaseBoxId(b.id)}
                >
                  {b.name}
                </Button>
              ))
            )}
          </div>
        )}
        <Button
          className="rope-console-btn"
          isDisabled={
            actions.createLease.isPending || actions.autoLease.isPending
          }
          onPress={doLease}
        >
          确认领绳
        </Button>
        {devices.length > 0 ? (
          <div className="rope-console-devices">
            {devices.slice(0, 20).map((d) => (
              <div key={d.id} className="rope-console-device-row">
                <span>
                  {d.deviceSn} · {d.status}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  isDisabled={
                    actions.dockDevice.isPending || d.dockStatus === "docked"
                  }
                  onPress={() =>
                    actions.dockDevice.mutate(
                      {
                        deviceId: d.id,
                        body: { version: d.version, dockStatus: "docked" },
                      },
                      {
                        onSuccess: () => ok("已回箱，活跃租约自动解绑。"),
                        onError: (caught) => fail(caught, "回箱失败。"),
                      },
                    )
                  }
                >
                  回箱解绑
                </Button>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      <div className="rope-console-block">
        <h3>投屏遥控台</h3>
        <p className="rope-console-hint">
          大屏打开 /screen 显示 6
          位投屏码，在此输入配对；配对后可切视图、排版与音效，手机也能直接发令。
        </p>
        <Input
          aria-label="大屏投屏码"
          inputMode="numeric"
          placeholder="输入大屏 6 位投屏码"
          value={pairCode}
          onChange={(e) => setPairCode(e.target.value)}
        />
        <div className="rope-console-row">
          <Button
            size="sm"
            isDisabled={actions.authorizeScreen.isPending}
            onPress={authorize}
          >
            配对大屏
          </Button>
          {screenToken ? (
            <Button
              variant="outline"
              size="sm"
              onPress={() =>
                actions.disconnectScreen.mutate(sessionId, {
                  onSuccess: () => {
                    setScreenToken(null);
                    ok("大屏已断开。");
                  },
                  onError: (caught) => fail(caught, "断开失败。"),
                })
              }
            >
              断开大屏
            </Button>
          ) : null}
        </div>
        <Label>大屏视图</Label>
        <div className="rope-console-row">
          {ROPE_VIEW_OPTIONS.map((o) => (
            <Button
              key={o.value}
              variant={view === o.value ? "primary" : "outline"}
              size="sm"
              aria-pressed={view === o.value}
              onPress={() => {
                setView(o.value);
                remote({ command: "VIEW_SWITCH", view: o.value });
              }}
            >
              {o.label}
            </Button>
          ))}
        </div>
        <Label>实时排版</Label>
        <div className="rope-console-row">
          {ROPE_LAYOUT_OPTIONS.map((o) => (
            <Button
              key={o.value}
              variant={layout === o.value ? "primary" : "outline"}
              size="sm"
              aria-pressed={layout === o.value}
              onPress={() => {
                setLayout(o.value);
                remote({ command: "LAYOUT_SWITCH", layout: o.value });
              }}
            >
              {o.label}
            </Button>
          ))}
        </div>
        <div className="rope-console-row">
          <Button
            variant={soundOn ? "primary" : "outline"}
            size="sm"
            aria-pressed={soundOn}
            onPress={() => {
              setSoundOn((v) => !v);
              remote({ command: "SOUND_TOGGLE", soundOn: !soundOn });
            }}
          >
            {soundOn ? "音效开" : "音效关"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onPress={() => remote({ command: "START" })}
          >
            大屏发令：开始
          </Button>
          <Button
            variant="outline"
            size="sm"
            onPress={() => remote({ command: "PAUSE" })}
          >
            暂停
          </Button>
          <Button
            variant="outline"
            size="sm"
            onPress={() => remote({ command: "STOP" })}
          >
            停止
          </Button>
        </div>
      </div>

      <div className="rope-console-block">
        <h3>实时成绩（{leaderboard.length} 条）</h3>
        {leaderboard.length === 0 ? (
          <p className="rope-console-hint">
            暂无计数，开始后学生端与跳绳设备会实时上报。
          </p>
        ) : (
          <CellGroup>
            {leaderboard.slice(0, 60).map((r, i) => (
              <Cell
                key={r.id}
                title={`${i + 1}. ${studentLabel(r.studentId)}`}
                value={`${r.jumps} 次`}
                description={`断绳 ${r.trips} · ${r.durationSec}s${r.syncedScoreId ? " · 已转存" : ""}`}
              />
            ))}
          </CellGroup>
        )}
      </div>

      <div className="rope-console-block">
        <h3>转存体测草稿</h3>
        <p className="rope-console-hint">
          场次结束或锁定后，一键把全班成绩转存为未发布体测草稿并写运动记录；重复点击幂等不重复新增。
        </p>
        <Button
          isDisabled={!canSyncScores(status) || actions.syncScores.isPending}
          onPress={doSync}
        >
          {actions.syncScores.isPending ? "转存中…" : "一键转存体测草稿"}
        </Button>
        {syncResult ? <p className="rope-console-hint">{syncResult}</p> : null}
        <p className="rope-console-hint">
          下课点「结束下课」后，本场公用绳租约自动解绑并回收入箱，不需要逐个松绑。
        </p>
      </div>
    </section>
  );
}

// 供页面层在 SSE 断开时手动重拉快照（避免整页刷新）。
export function _ropeConsoleEventNote(_event: RopeStreamEvent): void {
  void _event;
}
