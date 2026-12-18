import { Button, Input, Label, Spinner } from "@heroui/react";
import { createIdempotencyKey } from "@smart-sport/api-client";
import type { RopeSession, RopeStreamEvent } from "@smart-sport/contracts";
import { useMemo, useState } from "react";
import { useClassStudents } from "../../../../shared/hooks/mobile/use-teacher-classes";
import {
  useRopeBoxes,
  useRopeDevices,
  useRopeLiveSession,
  useRopeSessionDetail,
  useTeacherRopeActions,
} from "../../../../shared/hooks/mobile/use-teacher-rope";
import "./RopeConsole.css";
import { canSyncScores } from "./rope-console-logic";

type StudentOption = { id: string; label: string };

/**
 * 课堂群控台工具区（T-235 保留区）：动态领绳（扫码/RFID/按箱自动配对、回箱解绑）
 * 与下课后一键转存体测草稿。群控发令主卡已按设计稿拆到 RopeGroupControl，
 * 大屏遥控拆到 ScreenRemote，随堂考勤拆到 RopeAttendance；本组件只留此二段，
 * 范围与状态机全部由服务端裁决。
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
  const studentsQuery = useClassStudents(classKind, classId, calendar);
  const boxesQuery = useRopeBoxes();
  const devicesQuery = useRopeDevices();
  const live = useRopeLiveSession(schoolId || null, sessionId);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [leaseStudentId, setLeaseStudentId] = useState("");
  const [leaseCode, setLeaseCode] = useState("");
  const [leaseKind, setLeaseKind] = useState<"qr" | "rfid" | "auto">("qr");
  const [leaseBoxId, setLeaseBoxId] = useState("");
  const [syncResult, setSyncResult] = useState<string | null>(null);
  const [leaseKeys, setLeaseKeys] = useState<Record<string, string>>({});

  const session: RopeSession | undefined = detail.data;
  const status: RopeSession["status"] =
    live.status ?? session?.status ?? "draft";

  const students: StudentOption[] = useMemo(
    () =>
      (studentsQuery.data?.items ?? []).map((s) => ({
        id: s.id,
        label: `${s.name} · ${s.studentNo}`,
      })),
    [studentsQuery.data],
  );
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
    <section aria-label="课堂群控台工具区" className="rope-console">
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
