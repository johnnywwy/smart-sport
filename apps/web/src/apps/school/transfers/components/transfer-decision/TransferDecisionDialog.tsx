import { Button, Modal } from "@heroui/react";
import {
  type TransferApprove,
  transferApproveSchema,
  transferCancelSchema,
  transferRejectSchema,
} from "@smart-sport/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { FormDialog } from "../../../../../shared/components/form-dialog/FormDialog";
import type { FormSchema } from "../../../../../shared/components/schema-form/types";
import {
  type TransferScope,
  transferDetailOptions,
} from "../../hooks/transfers-requests";
import type { useTransferMutations } from "../../hooks/use-transfer-mutations";
import {
  formatTransferDate,
  type TransferTarget,
  transferDirectionLabel,
  transferStatusLabel,
} from "../../transfers-state";
import "./TransferDecisionDialog.css";

/** 同意可空说明，空串必须剔除，否则会被可选的 min(1) 拒绝。 */
function approveSchema(version: number): FormSchema<TransferApprove> {
  return {
    safeParse: (input) => {
      const raw = (input ?? {}) as Record<string, unknown>;
      const comment = typeof raw.comment === "string" ? raw.comment.trim() : "";
      return transferApproveSchema.safeParse({
        version,
        ...(comment ? { comment } : {}),
      });
    },
  };
}

function Summary({ target }: { target: TransferTarget }) {
  const row = target.row;
  return (
    <dl className="transfer-decision-summary">
      <div>
        <dt>申请编号</dt>
        <dd>{row.no}</dd>
      </div>
      <div>
        <dt>学生</dt>
        <dd>{row.studentName}</dd>
      </div>
      <div>
        <dt>原学校</dt>
        <dd>{row.fromSchoolName}</dd>
      </div>
      <div>
        <dt>转入学校</dt>
        <dd>{row.toSchoolName}</dd>
      </div>
      <div>
        <dt>发起时间</dt>
        <dd>{formatTransferDate(row.createdAt)}</dd>
      </div>
      <div>
        <dt>状态</dt>
        <dd>{transferStatusLabel(row)}</dd>
      </div>
    </dl>
  );
}

function DetailDialog({
  target,
  onClose,
}: {
  target: TransferTarget;
  onClose: () => void;
}) {
  const row = target.row;
  return (
    <Modal isOpen onOpenChange={(open) => !open && onClose()}>
      <Modal.Backdrop>
        <Modal.Container>
          <Modal.Dialog className="transfer-detail-dialog">
            <Modal.Header>
              <Modal.Heading>转学详情 · {row.no}</Modal.Heading>
            </Modal.Header>
            <Modal.Body>
              <dl className="transfer-detail-grid">
                <div className="transfer-detail-item">
                  <dt>学生</dt>
                  <dd>{row.studentName}</dd>
                </div>
                <div className="transfer-detail-item">
                  <dt>证件号</dt>
                  <dd>{row.maskedIdNo}</dd>
                </div>
                <div className="transfer-detail-item">
                  <dt>方向</dt>
                  <dd>{transferDirectionLabel(row.direction)}</dd>
                </div>
                <div className="transfer-detail-item">
                  <dt>状态</dt>
                  <dd>{transferStatusLabel(row)}</dd>
                </div>
                <div className="transfer-detail-item">
                  <dt>原学校</dt>
                  <dd>{row.fromSchoolName}</dd>
                </div>
                <div className="transfer-detail-item">
                  <dt>转入学校</dt>
                  <dd>{row.toSchoolName}</dd>
                </div>
                <div className="transfer-detail-item">
                  <dt>发起时间</dt>
                  <dd>{formatTransferDate(row.createdAt)}</dd>
                </div>
                <div className="transfer-detail-item">
                  <dt>处理时间</dt>
                  <dd>
                    {row.decidedAt ? formatTransferDate(row.decidedAt) : "—"}
                  </dd>
                </div>
                <div className="transfer-detail-item transfer-detail-full">
                  <dt>处理说明</dt>
                  <dd>{row.comment ?? "—"}</dd>
                </div>
              </dl>
            </Modal.Body>
            <Modal.Footer>
              <Button variant="secondary" onPress={onClose}>
                关闭
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}

export function TransferDecisionDialog({
  scope,
  scopeKey,
  target,
  mutations,
  onClose,
}: {
  scope: TransferScope;
  scopeKey: string;
  target: TransferTarget;
  mutations: ReturnType<typeof useTransferMutations>;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const row = target.row;
  const common = {
    isOpen: true,
    scopeKey,
    dialogClassName: "transfer-decision-dialog",
    onOpenChange: (open: boolean) => {
      if (!open) onClose();
    },
  };
  const reloadLatest = () =>
    client.fetchQuery(transferDetailOptions(scope, row.id));

  if (target.mode === "view")
    return <DetailDialog target={target} onClose={onClose} />;

  if (target.mode === "approve") {
    return (
      <FormDialog
        {...common}
        title={`同意 ${row.studentName} 转出？`}
        description="确认后学生在本校状态变为“转出”，由对方学校建档分班。"
        beforeForm={<Summary target={target} />}
        schema={approveSchema(row.version)}
        fields={[
          {
            name: "comment",
            label: "同意说明",
            type: "textarea" as const,
            placeholder: "可选，例如：已完成学籍交接",
            validationMessage: "说明最多 500 字",
          },
        ]}
        initialValues={{ comment: "" }}
        version={row.version}
        submitLabel="同意转出"
        rule="同意后学生在本校的记录变为只读，历史数据保留。"
        onSubmit={async (values, context) => {
          await mutations.approve(row.id, values, context);
        }}
        onReload={async () => {
          const next = await reloadLatest();
          return { values: { comment: "" }, version: next.version };
        }}
      />
    );
  }

  if (target.mode === "reject") {
    return (
      <FormDialog
        {...common}
        title={`拒绝 ${row.studentName} 的转出申请？`}
        description="填写原因后本条申请结束，对方学校会看到原因，需要时可重新发起。"
        beforeForm={<Summary target={target} />}
        schema={transferRejectSchema}
        fields={[
          {
            name: "comment",
            label: "拒绝原因",
            type: "textarea" as const,
            required: true,
            placeholder: "例如：学生没有申请转学，信息有误",
            validationMessage: "请填写拒绝原因，最多 500 字",
          },
        ]}
        initialValues={{ comment: "" }}
        version={row.version}
        submitLabel="拒绝"
        onSubmit={async (values, context) => {
          await mutations.reject(row.id, values, context);
        }}
        onReload={async () => {
          const next = await reloadLatest();
          return { values: { comment: "" }, version: next.version };
        }}
      />
    );
  }

  return (
    <FormDialog
      {...common}
      title={`撤回 ${row.studentName} 的转入申请？`}
      description="撤回后本条申请结束，对方学校不用再处理，需要时可以重新发起。"
      beforeForm={<Summary target={target} />}
      schema={transferCancelSchema}
      fields={[]}
      initialValues={{}}
      version={row.version}
      submitLabel="撤回"
      disabled={!row.allowedActions.includes("cancel")}
      onSubmit={async (values, context) => {
        await mutations.cancel(row.id, values, context);
      }}
      onReload={async () => {
        const next = await reloadLatest();
        return { values: {}, version: next.version };
      }}
    />
  );
}
