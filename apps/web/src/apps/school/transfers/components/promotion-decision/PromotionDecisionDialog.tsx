import { Button, Modal } from "@heroui/react";
import {
  promotionTransferCancelSchema,
  promotionTransferRejectSchema,
} from "@smart-sport/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { FormDialog } from "../../../../../shared/components/form-dialog/FormDialog";
import { promotionDetailOptions } from "../../hooks/promotion-requests";
import type {
  TransferFilterOption,
  TransferScope,
} from "../../hooks/transfers-requests";
import type { usePromotionMutations } from "../../hooks/use-promotion-mutations";
import {
  formatPromotionDate,
  type PromotionRow,
  type PromotionTarget,
  promotionConfirmFormSchema,
  promotionDirectionLabel,
  promotionStatusLabel,
} from "../../promotion-state";
import "./PromotionDecisionDialog.css";

function Summary({ target }: { target: PromotionTarget }) {
  const row = target.row;
  return (
    <dl className="promotion-decision-summary">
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
        <dd>{formatPromotionDate(row.createdAt)}</dd>
      </div>
      <div>
        <dt>状态</dt>
        <dd>{promotionStatusLabel(row)}</dd>
      </div>
    </dl>
  );
}

function DetailDialog({
  target,
  onClose,
}: {
  target: PromotionTarget;
  onClose: () => void;
}) {
  const row = target.row as PromotionRow;
  return (
    <Modal isOpen onOpenChange={(open) => !open && onClose()}>
      <Modal.Backdrop>
        <Modal.Container>
          <Modal.Dialog className="promotion-detail-dialog">
            <Modal.Header>
              <Modal.Heading>升学转入详情 · {row.no}</Modal.Heading>
            </Modal.Header>
            <Modal.Body>
              <dl className="promotion-detail-grid">
                <div className="promotion-detail-item">
                  <dt>学生</dt>
                  <dd>{row.studentName}</dd>
                </div>
                <div className="promotion-detail-item">
                  <dt>证件号</dt>
                  <dd>{row.maskedIdNo}</dd>
                </div>
                <div className="promotion-detail-item">
                  <dt>方向</dt>
                  <dd>{promotionDirectionLabel(row.direction)}</dd>
                </div>
                <div className="promotion-detail-item">
                  <dt>状态</dt>
                  <dd>{promotionStatusLabel(row)}</dd>
                </div>
                <div className="promotion-detail-item">
                  <dt>原学校</dt>
                  <dd>{row.fromSchoolName}</dd>
                </div>
                <div className="promotion-detail-item">
                  <dt>转入学校</dt>
                  <dd>{row.toSchoolName}</dd>
                </div>
                <div className="promotion-detail-item">
                  <dt>发起时间</dt>
                  <dd>{formatPromotionDate(row.createdAt)}</dd>
                </div>
                <div className="promotion-detail-item">
                  <dt>处理时间</dt>
                  <dd>
                    {row.decidedAt ? formatPromotionDate(row.decidedAt) : "—"}
                  </dd>
                </div>
                <div className="promotion-detail-item promotion-detail-full">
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

export function PromotionDecisionDialog({
  scope,
  scopeKey,
  target,
  classOptions,
  mutations,
  onClose,
}: {
  scope: TransferScope;
  scopeKey: string;
  target: PromotionTarget;
  classOptions: TransferFilterOption[];
  mutations: ReturnType<typeof usePromotionMutations>;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const row = target.row;
  const common = {
    isOpen: true,
    scopeKey,
    dialogClassName: "promotion-decision-dialog",
    onOpenChange: (open: boolean) => {
      if (!open) onClose();
    },
  };
  const reloadLatest = () =>
    client.fetchQuery(promotionDetailOptions(scope, row.id));

  if (target.mode === "view")
    return <DetailDialog target={target} onClose={onClose} />;

  if (target.mode === "confirm") {
    return (
      <FormDialog
        {...common}
        title={`确认接收 ${row.studentName}？`}
        description="选择本校班级并填写学号后，学生将在本校建档并开始在读。"
        beforeForm={<Summary target={target} />}
        schema={promotionConfirmFormSchema(row.version)}
        fields={[
          {
            name: "classId",
            label: "目标班级",
            type: "select" as const,
            options: classOptions.map((item) => ({
              value: item.id,
              label: item.label,
            })),
            placeholder: "请选择班级",
          },
          {
            name: "studentNo",
            label: "学号",
            placeholder: "请输入在本校的学号",
            validationMessage: "请填写学号",
          },
          {
            name: "comment",
            label: "接收说明",
            type: "textarea" as const,
            placeholder: "可选，例如：已分到一年级(1)班",
            validationMessage: "说明最多 500 字",
          },
        ]}
        initialValues={{ classId: "", studentNo: "", comment: "" }}
        version={row.version}
        submitLabel="确认接收"
        rule="确认后学生索引迁到本校在读，原学校毕业生档案保留只读。"
        onSubmit={async (values, context) => {
          await mutations.confirm(
            row.id,
            { version: row.version, ...values },
            context,
          );
        }}
        onReload={async () => {
          const next = await reloadLatest();
          return {
            values: { classId: "", studentNo: "", comment: "" },
            version: next.version,
          };
        }}
      />
    );
  }

  if (target.mode === "reject") {
    return (
      <FormDialog
        {...common}
        title={`拒绝接收 ${row.studentName}？`}
        description="填写原因后本条转入结束，原学校会看到原因，学生仍为已毕业状态。"
        beforeForm={<Summary target={target} />}
        schema={promotionTransferRejectSchema}
        fields={[
          {
            name: "comment",
            label: "拒绝原因",
            type: "textarea" as const,
            required: true,
            placeholder: "例如：班级已满，请联系确认",
            validationMessage: "请填写拒绝原因，最多 500 字",
          },
        ]}
        initialValues={{ comment: "" }}
        version={row.version}
        submitLabel="拒绝接收"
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
      title={`撤回 ${row.studentName} 的升学转入？`}
      description="对方学校尚未确认时可以撤回；撤回后本条转入结束，需要时重新走升级送对口。"
      beforeForm={<Summary target={target} />}
      schema={promotionTransferCancelSchema}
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
