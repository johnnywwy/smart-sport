import { Button, Spinner } from "@heroui/react";
import { type Transfer, transferCancelSchema } from "@smart-sport/contracts";
import type { ReactNode } from "react";
import { useState } from "react";
import { FormDialog } from "../../../../../shared/components/form-dialog/FormDialog";
import { SchemaForm } from "../../../../../shared/components/schema-form/SchemaForm";
import { StepFlow } from "../../../../../shared/components/step-flow/StepFlow";
import type { TransferFilterOption } from "../../hooks/transfers-requests";
import type { useTransferFlow } from "../../hooks/use-transfer-flow";
import {
  formatTransferDate,
  transferGenderOptions,
  transferInfoFormSchema,
  transferLookupFormSchema,
} from "../../transfers-state";
import "./TransferFlow.css";

const steps = ["查找学生", "填写信息", "等待确认", "完成"] as const;

function checkMessage(status: string, schoolName: string | null) {
  switch (status) {
    case "studying_elsewhere":
      return `该证件号当前在${schoolName ?? "其他学校"}在读，可以发起转入。`;
    case "studying_here":
      return "该证件号在本校已在读，无需转入。";
    case "graduated_elsewhere":
      return `该学生已从${schoolName ?? "其他学校"}毕业，请改用“新增学生”建档。`;
    default:
      return "全平台没有该证件号的在读记录，请改用“新增学生”建档。";
  }
}

export function TransferFlow({
  flow,
  classOptions,
  documentTypes,
  onExit,
}: {
  flow: ReturnType<typeof useTransferFlow>;
  classOptions: readonly TransferFilterOption[];
  documentTypes: readonly { value: string; label: string }[];
  onExit: () => void;
}) {
  const [cancelOpen, setCancelOpen] = useState(false);
  const { transfer } = flow;
  const classChoices = classOptions.map((item) => ({
    value: item.id,
    label: item.label,
  }));
  const cancelDialog = transfer ? (
    <FormDialog
      isOpen={cancelOpen}
      scopeKey={`transfer-cancel:${transfer.id}`}
      dialogClassName="transfer-flow-cancel"
      title={`撤回 ${transfer.studentName} 的转入申请？`}
      description="撤回后本条申请结束，对方学校不用再处理，需要时可以重新发起。"
      schema={transferCancelSchema}
      fields={[]}
      initialValues={{}}
      version={transfer.version}
      submitLabel="撤回"
      onOpenChange={(open) => setCancelOpen(open)}
      onSubmit={async (_values, context) => {
        await flow.cancelCurrent(context);
      }}
    />
  ) : null;

  return (
    <section className="transfer-flow">
      <header className="transfer-flow-heading">
        <div>
          <h1>发起转入</h1>
          <p>查找学生 → 填写转入信息 → 等待原学校确认 → 完成</p>
        </div>
        <Button variant="ghost" onPress={onExit}>
          返回列表
        </Button>
      </header>
      <StepFlow steps={steps} current={flow.step} columns={steps.length}>
        {flow.step === 1 && (
          <div className="transfer-flow-panel">
            <SchemaForm
              scopeKey="transfer-lookup"
              schema={transferLookupFormSchema()}
              fields={[
                {
                  name: "idType",
                  label: "证件类型",
                  type: "select" as const,
                  required: true,
                  options: documentTypes,
                },
                {
                  name: "idNo",
                  label: "证件号",
                  required: true,
                  placeholder: "输入与档案一致的证件号",
                  validationMessage: "请填写证件号，最多 64 字",
                },
              ]}
              submitLabel="查找学生"
              columns={2}
              onSubmit={async (values) => {
                await flow.lookupStudent(values);
              }}
            />
            {flow.checkError && (
              <div className="transfer-flow-notice danger" role="alert">
                {flow.checkError}
              </div>
            )}
            {flow.checkResult && (
              <div
                className={`transfer-flow-notice${
                  flow.checkResult.status === "studying_elsewhere"
                    ? " success"
                    : " danger"
                }`}
                role="status"
              >
                {checkMessage(
                  flow.checkResult.status,
                  flow.checkResult.schoolName,
                )}
              </div>
            )}
            <div className="transfer-flow-actions">
              <Button
                onPress={flow.toInfoStep}
                isDisabled={flow.checkResult?.status !== "studying_elsewhere"}
              >
                下一步：填写转入信息
              </Button>
            </div>
          </div>
        )}
        {flow.step === 2 && flow.lookup && (
          <div className="transfer-flow-panel">
            <p className="transfer-flow-hint">
              证件号 <strong>{flow.lookup.idNo}</strong> 已在原学校在读，填写
              转入信息后提交，由原学校确认。
            </p>
            <SchemaForm
              scopeKey="transfer-info"
              schema={transferInfoFormSchema(
                flow.lookup.idType,
                flow.lookup.idNo,
              )}
              fields={[
                {
                  name: "studentName",
                  label: "姓名",
                  required: true,
                  placeholder: "与证件号一致的姓名",
                  validationMessage: "请填写姓名，最多 64 字",
                },
                {
                  name: "gender",
                  label: "性别",
                  type: "select" as const,
                  required: true,
                  options: transferGenderOptions,
                },
                {
                  name: "birthday",
                  label: "出生日期",
                  type: "date" as const,
                  required: true,
                  validationMessage: "请选择出生日期",
                },
                {
                  name: "classId",
                  label: "转入行政班",
                  type: "select" as const,
                  required: true,
                  options: classChoices,
                  validationMessage: "请选择转入的行政班",
                },
                {
                  name: "studentNo",
                  label: "学号",
                  required: true,
                  placeholder: "校内唯一学号",
                  validationMessage: "请填写学号，最多 64 字",
                },
              ]}
              initialValues={{ gender: 1 }}
              submitLabel="提交转入申请"
              columns={2}
              onCancel={flow.backToLookup}
              onSubmit={async (values, context) => {
                await flow.submit(values, context);
              }}
            />
          </div>
        )}
        {flow.step === 3 && transfer && (
          <div className="transfer-flow-panel">
            <WaitingPanel
              transfer={transfer}
              refreshing={flow.refreshing}
              onRefresh={() => void flow.refresh()}
              onCancel={() => setCancelOpen(true)}
            />
          </div>
        )}
        {flow.step === 4 && transfer && (
          <div className="transfer-flow-panel">
            <ResultPanel
              transfer={transfer}
              onExit={onExit}
              onRestart={flow.restart}
            />
          </div>
        )}
      </StepFlow>
      {cancelDialog}
    </section>
  );
}

function WaitingPanel({
  transfer,
  refreshing,
  onRefresh,
  onCancel,
}: {
  transfer: Transfer;
  refreshing: boolean;
  onRefresh: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="transfer-flow-card">
      <h2>等待原学校确认</h2>
      <p>
        申请 <strong>{transfer.no}</strong> 已提交，
        {transfer.fromSchoolName} 处理后会通知发起人。
      </p>
      <dl className="transfer-flow-fields">
        <div>
          <dt>学生</dt>
          <dd>{transfer.studentName}</dd>
        </div>
        <div>
          <dt>证件号</dt>
          <dd>{transfer.maskedIdNo}</dd>
        </div>
        <div>
          <dt>原学校</dt>
          <dd>{transfer.fromSchoolName}</dd>
        </div>
        <div>
          <dt>发起时间</dt>
          <dd>{formatTransferDate(transfer.createdAt)}</dd>
        </div>
      </dl>
      <div className="transfer-flow-actions">
        <Button variant="secondary" onPress={onRefresh} isDisabled={refreshing}>
          {refreshing ? <Spinner size="sm" /> : null}刷新状态
        </Button>
        <Button variant="ghost" onPress={onCancel}>
          撤回申请
        </Button>
      </div>
    </div>
  );
}

function ResultPanel({
  transfer,
  onExit,
  onRestart,
}: {
  transfer: Transfer;
  onExit: () => void;
  onRestart: () => void;
}): ReactNode {
  const approved = transfer.status === "approved";
  const title = approved
    ? "转学完成"
    : transfer.status === "rejected"
      ? "原学校已拒绝"
      : transfer.status === "expired"
        ? "申请已超时关闭"
        : "申请已撤回";
  return (
    <div className="transfer-flow-card">
      <h2>{title}</h2>
      <p>
        {approved
          ? `${transfer.studentName} 已在本校建档，可在学生管理中查看。`
          : `${transfer.no} 已结束。`}
        {transfer.comment ? `处理说明：${transfer.comment}` : ""}
      </p>
      <dl className="transfer-flow-fields">
        <div>
          <dt>学生</dt>
          <dd>{transfer.studentName}</dd>
        </div>
        <div>
          <dt>状态</dt>
          <dd>
            {approved
              ? "已同意"
              : transfer.status === "rejected"
                ? "已拒绝"
                : transfer.status === "expired"
                  ? "已超时"
                  : "已撤回"}
          </dd>
        </div>
        <div>
          <dt>原学校</dt>
          <dd>{transfer.fromSchoolName}</dd>
        </div>
        <div>
          <dt>处理时间</dt>
          <dd>
            {transfer.decidedAt ? formatTransferDate(transfer.decidedAt) : "—"}
          </dd>
        </div>
      </dl>
      <div className="transfer-flow-actions">
        <Button onPress={onExit}>返回列表</Button>
        {!approved && (
          <Button variant="secondary" onPress={onRestart}>
            重新发起
          </Button>
        )}
      </div>
    </div>
  );
}
