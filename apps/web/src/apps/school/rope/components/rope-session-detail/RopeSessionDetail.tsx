import { Button, Chip, Modal, Spinner, Tabs } from "@heroui/react";
import type {
  CreateRopeSession,
  RopeAttendance,
  RopeRecord,
  RopeSession,
} from "@smart-sport/contracts";
import { useState } from "react";
import { FormDialog } from "../../../../../shared/components/form-dialog/FormDialog";
import type { useRopeMutations } from "../../hooks/use-rope-mutations";
import {
  canSyncRopeSession,
  type RopeSessionTarget,
  ropeSessionCreateSchema,
  ropeSessionModeOptions,
  ropeSessionStatusLabel,
  ropeSessionTypeOptions,
} from "../../rope-state";
import "./RopeSessionDetail.css";

type ClassOption = { id: string; label: string };

function jumpLevel(jumps: number) {
  if (jumps >= 160) return { label: "优秀", color: "success" as const };
  if (jumps >= 140) return { label: "良好", color: "accent" as const };
  if (jumps >= 120) return { label: "及格", color: "default" as const };
  return { label: "待提升", color: "warning" as const };
}

const ATTENDANCE_LABELS: Record<RopeAttendance["status"], string> = {
  present: "到课",
  late: "迟到",
  leave: "请假",
  absent: "缺勤",
};

function exportRecordsCsv(title: string, records: readonly RopeRecord[]) {
  const sorted = [...records].sort((a, b) => b.jumps - a.jumps);
  const header = [
    "名次",
    "跳绳次数",
    "等级",
    "绊绳次数",
    "时长(秒)",
    "平均频次",
    "是否已转存",
  ];
  const lines = [
    header.join(","),
    ...sorted.map((r, i) =>
      [
        i + 1,
        r.jumps,
        jumpLevel(r.jumps).label,
        r.trips,
        r.durationSec,
        r.rpmAvg ?? r.jumps,
        r.syncedScoreId ? "已转存" : "未转存",
      ].join(","),
    ),
  ];
  const blob = new Blob([`\uFEFF${lines.join("\n")}`], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${title}-跳绳成绩.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function RopeSessionDetail({
  scopeKey,
  target,
  row,
  records,
  attendances = [],
  loading,
  error,
  classOptions,
  onClose,
  onRetry,
  mutations,
}: {
  scopeKey: string;
  target: Extract<RopeSessionTarget, { mode: "detail" | "sync" }>;
  row?: RopeSession | undefined;
  records: readonly RopeRecord[];
  attendances?: readonly RopeAttendance[];
  loading: boolean;
  error: boolean;
  classOptions: readonly ClassOption[];
  onClose: () => void;
  onRetry: () => void;
  mutations: ReturnType<typeof useRopeMutations>;
}) {
  const [syncText, setSyncText] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<"records" | "attendance">(
    "records",
  );
  const [controlling, setControlling] = useState(false);

  const sendControl = async (
    command: "START" | "PAUSE" | "RESUME" | "STOP",
  ) => {
    if (!row) return;
    setControlling(true);
    try {
      await mutations.control(
        row.id,
        { command, version: row.version },
        {
          idempotencyKey: crypto.randomUUID(),
          signal: new AbortController().signal,
        },
      );
      onRetry();
    } finally {
      setControlling(false);
    }
  };
  if (target.mode === "sync") {
    if (!row) return null;
    const enabled = canSyncRopeSession(row.status);
    return (
      <FormDialog
        isOpen
        scopeKey={scopeKey}
        dialogClassName="rope-session-detail"
        title={`转存体测草稿 · ${row.title}`}
        description={
          enabled
            ? "将全班成绩写入未发布草稿并同步运动记录，重复转存幂等不新增"
            : "仅已结束或已锁定场次可转存"
        }
        schema={ropeSessionCreateSchema()}
        fields={[]}
        beforeForm={
          <div className="rope-session-detail-sync">
            <p>
              状态：{ropeSessionStatusLabel(row.status)} · 成绩{" "}
              {row.recordCount} 条 · 到课 {row.presentCount} 人
            </p>
            {syncText ? <p role="status">{syncText}</p> : null}
          </div>
        }
        initialValues={{}}
        submitLabel={enabled ? "确认转存" : "当前状态不可转存"}
        onSubmit={async (_values, context) => {
          if (!enabled) throw new Error("仅已结束或已锁定场次可转存");
          const result = await mutations.syncScores(
            row.id,
            { sportItemCode: "rope-skipping", syncSportSubmission: true },
            context,
          );
          setSyncText(
            `已转存 ${result.syncedCount} 条草稿、${result.submissionCount} 条运动记录，跳过 ${result.skippedCount} 条。`,
          );
        }}
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      />
    );
  }

  return (
    <Modal
      isOpen
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Modal.Backdrop isDismissable>
        <Modal.Container size="lg" placement="center" scroll="inside">
          <Modal.Dialog className="rope-session-detail">
            <Modal.Header className="rope-session-detail-header">
              <div>
                <Modal.Heading>
                  {row ? `场次详情 · ${row.title}` : "场次详情"}
                </Modal.Heading>
                <p>考勤、成绩与转存状态以服务端记录为准</p>
              </div>
              <Button
                aria-label="关闭"
                isIconOnly
                variant="secondary"
                onPress={onClose}
              >
                ×
              </Button>
            </Modal.Header>
            <Modal.Body className="rope-session-detail-body">
              {loading ? (
                <p className="rope-session-detail-state" role="status">
                  <Spinner size="sm" /> 正在加载场次详情…
                </p>
              ) : error || !row ? (
                <div className="rope-session-detail-state" role="alert">
                  <span>场次详情加载失败。</span>
                  <Button variant="secondary" size="sm" onPress={onRetry}>
                    重试
                  </Button>
                </div>
              ) : (
                <>
                  <dl className="rope-session-detail-meta">
                    <div>
                      <dt>状态</dt>
                      <dd>{ropeSessionStatusLabel(row.status)}</dd>
                    </div>
                    <div>
                      <dt>类型 / 模式</dt>
                      <dd>
                        {row.sessionType === "practice"
                          ? "练习"
                          : row.sessionType === "test"
                            ? "测试"
                            : "比赛"}{" "}
                        ·{" "}
                        {row.mode === "countdown_60"
                          ? "60 秒计时"
                          : row.mode === "countdown_120"
                            ? "120 秒计时"
                            : row.mode === "free"
                              ? "自由练"
                              : `目标 ${row.targetValue ?? ""} 次`}
                      </dd>
                    </div>
                    <div>
                      <dt>到课 / 成绩</dt>
                      <dd>
                        {row.presentCount}/{row.attendanceCount} 人 ·{" "}
                        {row.recordCount} 条
                      </dd>
                    </div>
                    <div>
                      <dt>班级</dt>
                      <dd>
                        {row.classIds
                          .map(
                            (id) =>
                              classOptions.find((c) => c.id === id)?.label ??
                              "班级",
                          )
                          .join("、")}
                      </dd>
                    </div>
                  </dl>
                  <div className="rope-session-detail-toolbar">
                    {row.allowedActions.includes("control") && (
                      <>
                        {(row.status === "draft" || row.status === "ready") && (
                          <Button
                            size="sm"
                            variant="primary"
                            isDisabled={controlling}
                            onPress={() => void sendControl("START")}
                          >
                            开始计时
                          </Button>
                        )}
                        {row.status === "running" && (
                          <>
                            <Button
                              size="sm"
                              variant="secondary"
                              isDisabled={controlling}
                              onPress={() => void sendControl("PAUSE")}
                            >
                              暂停
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              isDisabled={controlling}
                              onPress={() => void sendControl("STOP")}
                            >
                              结束下课
                            </Button>
                          </>
                        )}
                        {row.status === "paused" && (
                          <>
                            <Button
                              size="sm"
                              variant="primary"
                              isDisabled={controlling}
                              onPress={() => void sendControl("RESUME")}
                            >
                              继续计时
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              isDisabled={controlling}
                              onPress={() => void sendControl("STOP")}
                            >
                              结束下课
                            </Button>
                          </>
                        )}
                      </>
                    )}
                    <Button
                      size="sm"
                      variant="secondary"
                      isDisabled={records.length === 0}
                      onPress={() => exportRecordsCsv(row.title, records)}
                    >
                      导出成绩表（CSV）
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onPress={() =>
                        window.open("/screen", "_blank", "noopener,noreferrer")
                      }
                    >
                      打开投屏大屏
                    </Button>
                  </div>

                  <Tabs
                    selectedKey={detailTab}
                    onSelectionChange={(key) =>
                      setDetailTab(
                        key === "attendance" ? "attendance" : "records",
                      )
                    }
                  >
                    <Tabs.ListContainer>
                      <Tabs.List aria-label="场次明细视图">
                        <Tabs.Tab id="records">
                          成绩明细（{records.length}）
                          <Tabs.Indicator />
                        </Tabs.Tab>
                        <Tabs.Tab id="attendance">
                          考勤名单（{attendances.length}）
                          <Tabs.Indicator />
                        </Tabs.Tab>
                      </Tabs.List>
                    </Tabs.ListContainer>
                    <Tabs.Panel id="records">
                      {records.length === 0 ? (
                        <p className="rope-session-detail-state">
                          暂无成绩记录。
                        </p>
                      ) : (
                        <div className="rope-session-detail-records">
                          {[...records]
                            .sort((a, b) => b.jumps - a.jumps)
                            .map((r, i) => {
                              const lv = jumpLevel(r.jumps);
                              return (
                                <div
                                  key={r.id}
                                  className="rope-session-detail-record"
                                >
                                  <span className="rope-record-left">
                                    <strong>第 {i + 1} 名</strong>
                                    <Chip
                                      size="sm"
                                      color={lv.color}
                                      variant="soft"
                                    >
                                      {lv.label}
                                    </Chip>
                                  </span>
                                  <span>
                                    <strong>{r.jumps} 次</strong> · 绊绳{" "}
                                    {r.trips} · {r.durationSec}s
                                    {r.syncedScoreId ? " · 已转存" : ""}
                                  </span>
                                </div>
                              );
                            })}
                        </div>
                      )}
                    </Tabs.Panel>
                    <Tabs.Panel id="attendance">
                      {attendances.length === 0 ? (
                        <p className="rope-session-detail-state">
                          暂无考勤记录（可在手机端拍照或点名考勤）。
                        </p>
                      ) : (
                        <div className="rope-session-detail-records">
                          {attendances.map((a, i) => (
                            <div
                              key={a.id}
                              className="rope-session-detail-record"
                            >
                              <span>
                                {i + 1}.{" "}
                                {a.method === "photo_face"
                                  ? "拍照点名"
                                  : "人工点名"}
                              </span>
                              <Chip
                                size="sm"
                                color={
                                  a.status === "present"
                                    ? "success"
                                    : a.status === "late"
                                      ? "warning"
                                      : "default"
                                }
                                variant="soft"
                              >
                                {ATTENDANCE_LABELS[a.status]}
                              </Chip>
                            </div>
                          ))}
                        </div>
                      )}
                    </Tabs.Panel>
                  </Tabs>
                </>
              )}
            </Modal.Body>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}

export function RopeSessionForm({
  scopeKey,
  target,
  row,
  period,
  classOptions,
  onClose,
  mutations,
  onReload,
}: {
  scopeKey: string;
  target: Extract<RopeSessionTarget, { mode: "create" | "update" }>;
  row?: RopeSession | undefined;
  period: { academicYearId: string; semesterId: string };
  classOptions: readonly ClassOption[];
  onClose: () => void;
  mutations: ReturnType<typeof useRopeMutations>;
  onReload: () => Promise<RopeSession>;
}) {
  const common = {
    isOpen: true,
    scopeKey,
    dialogClassName: "rope-session-detail",
    onOpenChange: (open: boolean) => {
      if (!open) onClose();
    },
  };
  const classSelect = classOptions.map((c) => ({
    value: c.id,
    label: c.label,
  }));
  if (target.mode === "create") {
    return (
      <FormDialog
        {...common}
        title="新建跳绳场次"
        schema={ropeSessionCreateSchema()}
        fields={sessionFields(classSelect, true)}
        initialValues={{
          academicYearId: period.academicYearId,
          semesterId: period.semesterId,
          sessionType: "practice",
          title: "",
          mode: "free",
          targetValue: null,
          classIds: [],
        }}
        submitLabel="建场"
        rule="班级必须在本人跳绳范围内；目标计数模式必须填目标值。"
        onSubmit={async (values, context) => {
          const body: CreateRopeSession = {
            academicYearId: period.academicYearId,
            semesterId: period.semesterId,
            sessionType: values.sessionType,
            title: values.title,
            mode: values.mode,
            targetValue:
              values.mode === "target_count"
                ? (values.targetValue ?? null)
                : null,
            classIds: values.classIds,
          };
          await mutations.createSession(body, context);
        }}
      />
    );
  }
  if (!row) return null;
  return (
    <FormDialog
      {...common}
      title={`编辑场次 · ${row.title}`}
      schema={ropeSessionCreateSchema()}
      version={row.version}
      fields={sessionFields(classSelect, false)}
      initialValues={{
        academicYearId: row.academicYearId,
        semesterId: row.semesterId,
        sessionType: row.sessionType,
        title: row.title,
        mode: row.mode,
        targetValue: row.targetValue ?? null,
        classIds: row.classIds,
      }}
      submitLabel="保存"
      onSubmit={async (values, context) => {
        await mutations.updateSession(
          row.id,
          {
            academicYearId: period.academicYearId,
            semesterId: period.semesterId,
            sessionType: values.sessionType,
            title: values.title,
            mode: values.mode,
            targetValue:
              values.mode === "target_count"
                ? (values.targetValue ?? null)
                : null,
            classIds: values.classIds,
            version: row.version,
          },
          context,
        );
      }}
      onReload={async () => {
        const next = await onReload();
        return {
          values: {
            academicYearId: next.academicYearId,
            semesterId: next.semesterId,
            sessionType: next.sessionType,
            title: next.title,
            mode: next.mode,
            targetValue: next.targetValue ?? null,
            classIds: next.classIds,
          },
          version: next.version,
        };
      }}
    />
  );
}

function sessionFields(
  classSelect: readonly { value: string; label: string }[],
  creating: boolean,
) {
  return [
    {
      name: "title",
      label: "场次标题",
      required: true,
      placeholder: "如 初二三班跳绳练习",
      validationMessage: "请填写场次标题",
    },
    {
      name: "sessionType",
      label: "场次类型",
      type: "select" as const,
      required: true,
      options: [...ropeSessionTypeOptions],
      validationMessage: "请选择场次类型",
    },
    {
      name: "mode",
      label: "计时模式",
      type: "select" as const,
      required: true,
      options: [...ropeSessionModeOptions],
      validationMessage: "请选择计时模式",
    },
    {
      name: "targetValue",
      label: "目标次数（目标计数模式必填）",
      type: "number" as const,
      validationMessage: "目标计数模式必须填写目标值",
    },
    {
      name: "classIds",
      label: creating ? "上课班级" : "上课班级（逗号分隔多个）",
      type: "select" as const,
      required: true,
      options: classSelect,
      validationMessage: "请至少选择一个班级",
      description: "多班场次在编辑时用逗号分隔班级编号。",
    },
  ];
}
