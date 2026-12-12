import { Button, Modal, Spinner } from "@heroui/react";
import type { CreateRopeSession, RopeSession } from "@smart-sport/contracts";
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

export function RopeSessionDetail({
  scopeKey,
  target,
  row,
  records,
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
  records: readonly import("@smart-sport/contracts").RopeRecord[];
  loading: boolean;
  error: boolean;
  classOptions: readonly ClassOption[];
  onClose: () => void;
  onRetry: () => void;
  mutations: ReturnType<typeof useRopeMutations>;
}) {
  const [syncText, setSyncText] = useState<string | null>(null);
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
                  <h3>成绩明细</h3>
                  {records.length === 0 ? (
                    <p className="rope-session-detail-state">暂无成绩记录。</p>
                  ) : (
                    <div className="rope-session-detail-records">
                      {[...records]
                        .sort((a, b) => b.jumps - a.jumps)
                        .map((r, i) => (
                          <div
                            key={r.id}
                            className="rope-session-detail-record"
                          >
                            <span>
                              {i + 1}. 第 {i + 1} 名（学生明细以本校记录为准）
                            </span>
                            <span>
                              {r.jumps} 次 · 断绳 {r.trips} · {r.durationSec}s
                              {r.syncedScoreId ? " · 已转存" : ""}
                            </span>
                          </div>
                        ))}
                    </div>
                  )}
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
