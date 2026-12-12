import type { RopeBox } from "@smart-sport/contracts";
import { FormDialog } from "../../../../../shared/components/form-dialog/FormDialog";
import type { useRopeMutations } from "../../hooks/use-rope-mutations";
import {
  type RopeDeviceTarget,
  ropeBoxCreateSchema,
  ropeBoxUpdateSchema,
} from "../../rope-state";
import "./RopeBoxForm.css";

export function RopeBoxForm({
  scopeKey,
  target,
  row,
  onClose,
  mutations,
  onReload,
}: {
  scopeKey: string;
  target: Extract<RopeDeviceTarget, { mode: "create-box" | "update-box" }>;
  row?: RopeBox | undefined;
  onClose: () => void;
  mutations: ReturnType<typeof useRopeMutations>;
  onReload: () => Promise<RopeBox>;
}) {
  const common = {
    isOpen: true,
    scopeKey,
    dialogClassName: "rope-box-form",
    onOpenChange: (open: boolean) => {
      if (!open) onClose();
    },
  };
  if (target.mode === "create-box") {
    return (
      <FormDialog
        {...common}
        title="登记充电箱"
        schema={ropeBoxCreateSchema()}
        fields={[
          {
            name: "boxCode",
            label: "箱编号",
            required: true,
            placeholder: "如 BOX-01",
            validationMessage: "请填写箱编号",
          },
          {
            name: "name",
            label: "名称",
            required: true,
            placeholder: "如 一楼体育室充电箱",
            validationMessage: "请填写充电箱名称",
          },
          {
            name: "location",
            label: "存放地点（可选）",
            placeholder: "如 一楼体育室",
          },
          {
            name: "capacity",
            label: "容量（槽数）",
            type: "number" as const,
            validationMessage: "容量应为非负整数",
          },
        ]}
        initialValues={{ boxCode: "", name: "", location: "", capacity: 0 }}
        submitLabel="登记"
        rule="箱编号全校唯一；登记后把跳绳放入对应槽位即可回箱自动解绑。"
        onSubmit={async (values, context) => {
          await mutations.createBox(values, context);
        }}
      />
    );
  }
  if (!row) return null;
  return (
    <FormDialog
      {...common}
      title={`编辑充电箱 · ${row.name}`}
      schema={ropeBoxUpdateSchema()}
      version={row.version}
      fields={[
        {
          name: "name",
          label: "名称",
          required: true,
          validationMessage: "请填写充电箱名称",
        },
        { name: "location", label: "存放地点（可选）" },
        {
          name: "capacity",
          label: "容量（槽数）",
          type: "number" as const,
          required: true,
          validationMessage: "容量应为非负整数",
        },
      ]}
      initialValues={{
        name: row.name,
        location: row.location ?? "",
        capacity: row.capacity,
      }}
      submitLabel="保存"
      onSubmit={async (values, context) => {
        await mutations.updateBox(row.id, values, context);
      }}
      onReload={async () => {
        const next = await onReload();
        return {
          values: {
            name: next.name,
            location: next.location ?? "",
            capacity: next.capacity,
          },
          version: next.version,
        };
      }}
    />
  );
}
