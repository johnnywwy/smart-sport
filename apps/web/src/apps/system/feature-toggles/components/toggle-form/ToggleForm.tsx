import {
  type FeatureToggle,
  type FeatureToggleSet,
  featureToggleSetSchema,
} from "@smart-sport/contracts";
import { FormDialog } from "../../../../../shared/components/form-dialog/FormDialog";
import type { FormSubmissionContext } from "../../../../../shared/components/schema-form/types";
import "./ToggleForm.css";

export type ToggleFormTarget =
  | { kind: "create" }
  | { kind: "toggle"; row: FeatureToggle }
  | { kind: "delete"; row: FeatureToggle };

const scopeOptions = [
  { value: "global", label: "全局（全平台）" },
  { value: "school", label: "学校" },
  { value: "org", label: "组织" },
];

export function ToggleForm({
  identityId,
  target,
  onClose,
  onSet,
  onDelete,
}: {
  identityId: string;
  target: ToggleFormTarget;
  onClose: () => void;
  onSet: (
    input: FeatureToggleSet,
    context: FormSubmissionContext,
  ) => Promise<void>;
  onDelete: (
    id: string,
    version: number,
    context: FormSubmissionContext,
  ) => Promise<void>;
}) {
  if (target.kind === "delete") {
    return (
      <FormDialog
        title="删除开关 · 恢复默认开启"
        dialogClassName="feature-toggle-dialog"
        isOpen
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        scopeKey={`${identityId}:delete:${target.row.id}`}
        schema={featureToggleSetSchema}
        initialValues={{ version: target.row.version }}
        version={target.row.version}
        fields={[]}
        rule={`将删除 ${target.row.appCode}:${target.row.featureCode} 的${target.row.scope === "global" ? "全局" : "定向"}开关行，之后按上层作用域解析（无上层则默认开启）。开关管理本身不会受影响。`}
        submitLabel="确认删除"
        onSubmit={async (_values, context) => {
          await onDelete(target.row.id, target.row.version, context);
          onClose();
        }}
      />
    );
  }
  const editing = target.kind === "toggle" ? target.row : null;
  return (
    <FormDialog
      title={editing ? "切换功能开关" : "新增功能开关"}
      dialogClassName="feature-toggle-dialog"
      isOpen
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      scopeKey={`${identityId}:${editing?.id ?? "create"}`}
      schema={featureToggleSetSchema}
      initialValues={
        editing
          ? {
              scope: editing.scope,
              targetId: editing.targetId ?? undefined,
              appCode: editing.appCode,
              featureCode: editing.featureCode,
              enabled: !editing.enabled,
              version: editing.version,
            }
          : { scope: "global", enabled: false }
      }
      {...(editing ? { version: editing.version } : {})}
      columns={2}
      fields={[
        {
          name: "scope",
          label: "作用域",
          type: "select",
          options: scopeOptions,
          readOnly: !!editing,
          description: editing
            ? "编辑状态时作用域与功能不可改；如需调整请删除后重建。"
            : "全局影响全平台；学校/组织仅影响目标组织。",
        },
        {
          name: "targetId",
          label: "目标组织 ID",
          placeholder: "学校/组织作用域必填目标 UUID",
          description: "全局作用域留空。保存时会校验组织存在。",
          readOnly: !!editing,
        },
        {
          name: "appCode",
          label: "应用码",
          placeholder: "如 school",
          readOnly: !!editing,
        },
        {
          name: "featureCode",
          label: "功能码",
          placeholder: "如 student",
          readOnly: !!editing,
          description: "system:feature-toggle 本身不能关闭。",
        },
        {
          name: "enabled",
          label: "开关状态",
          type: "select",
          options: [
            { value: true, label: "开启" },
            { value: false, label: "关闭" },
          ],
        },
      ]}
      rule="关闭后该功能从导航隐藏，接口立即返回“该功能已关闭”（13007）；登录、健康检查与本页不受影响。最具体层级优先：组织行覆盖学校行与全局行。"
      submitLabel={editing ? "保存切换" : "保存开关"}
      onSubmit={async (values, context) => {
        await onSet(values, context);
        onClose();
      }}
    />
  );
}
