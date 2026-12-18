import { Input } from "@heroui/react";
import type { RopeBox, RopeDevice } from "@smart-sport/contracts";
import { FormDialog } from "../../../../../shared/components/form-dialog/FormDialog";
import type { useRopeMutations } from "../../hooks/use-rope-mutations";
import {
  type RopeDeviceTarget,
  ropeDeviceCreateSchema,
  ropeDeviceDeleteSchema,
  ropeDeviceKindOptions,
  ropeDeviceStatusOptions,
  ropeDeviceUpdateSchema,
  ropeDockSchema,
  ropeDockStatusOptions,
  ropeOwnershipOptions,
  ropePersonalBindSchema,
  ropeUnbindSchema,
} from "../../rope-state";
import { RopeQrCode } from "../rope-qr-code/RopeQrCode";
import "./RopeDeviceForm.css";

export function RopeDeviceForm({
  scopeKey,
  target,
  row,
  boxes,
  studentOptions,
  studentKeyword,
  onStudentKeywordChange,
  onClose,
  mutations,
  onReload,
}: {
  scopeKey: string;
  target: Exclude<RopeDeviceTarget, { mode: "create-box" | "update-box" }>;
  row?: RopeDevice | undefined;
  boxes: readonly RopeBox[];
  studentOptions: readonly { id: string; label: string }[];
  studentKeyword?: string;
  onStudentKeywordChange?: (keyword: string) => void;
  onClose: () => void;
  mutations: ReturnType<typeof useRopeMutations>;
  onReload: () => Promise<RopeDevice>;
}) {
  const common = {
    isOpen: true,
    scopeKey,
    dialogClassName: "rope-device-form",
    onOpenChange: (open: boolean) => {
      if (!open) onClose();
    },
  };
  const boxOptions = boxes.map((b) => ({
    value: b.id,
    label: `${b.name}（${b.boxCode}）`,
  }));
  const studentSelectOptions = studentOptions.map((s) => ({
    value: s.id,
    label: s.label,
  }));

  if (target.mode === "create-device") {
    return (
      <FormDialog
        {...common}
        title="登记跳绳设备"
        schema={ropeDeviceCreateSchema()}
        fields={deviceFields(boxOptions, studentSelectOptions, true)}
        initialValues={{
          deviceSn: "",
          qrToken: "",
          rfidUid: null,
          deviceKind: "hardware",
          ownership: "school_pool",
          boxId: "",
          slotNo: null,
          ownerStudentId: "",
          battery: null,
          status: undefined,
          dockStatus: undefined,
        }}
        submitLabel="登记"
        rule="序列号、二维码、RFID 全校唯一；学生个人绳必须选负责人，公用绳不选负责人。"
        onSubmit={async (values, context) => {
          await mutations.createDevice(values, context);
        }}
      />
    );
  }
  if (!row) return null;

  if (target.mode === "qr-device") {
    return (
      <FormDialog
        {...common}
        title={`设备二维码 · ${row.deviceSn}`}
        schema={ropeDeviceDeleteSchema()}
        fields={[]}
        beforeForm={
          <RopeQrCode
            payload={row.qrToken}
            label={`设备 ${row.deviceSn} 的二维码`}
          />
        }
        initialValues={{}}
        submitLabel="关闭"
        onSubmit={async () => onClose()}
      />
    );
  }

  if (target.mode === "delete-device") {
    return (
      <FormDialog
        {...common}
        title={`删除跳绳 · ${row.deviceSn}`}
        description="请确认要删除的跳绳设备"
        schema={ropeDeviceDeleteSchema()}
        version={row.version}
        fields={[]}
        initialValues={{}}
        submitLabel="确认删除"
        rule="有活跃租约时不能删除；软删后同序列号可重新登记。"
        onSubmit={async (values, context) => {
          await mutations.removeDevice(row.id, values, context);
        }}
        onReload={async () => {
          const next = await onReload();
          return { values: {}, version: next.version };
        }}
      />
    );
  }

  if (target.mode === "bind-device") {
    return (
      <FormDialog
        {...common}
        title={`个人绑定 · ${row.deviceSn}`}
        beforeForm={
          onStudentKeywordChange ? (
            <Input
              aria-label="按姓名搜索学生"
              placeholder="输入学生姓名快速筛选全校学生"
              value={studentKeyword ?? ""}
              onChange={(e) => onStudentKeywordChange(e.target.value)}
            />
          ) : undefined
        }
        schema={ropePersonalBindSchema()}
        version={row.version}
        fields={[
          {
            name: "studentId",
            label: "绑定学生",
            type: "select" as const,
            required: true,
            options: studentSelectOptions,
            placeholder: "请选择本校在读学生",
            validationMessage: "请选择要绑定的学生",
          },
        ]}
        initialValues={{ studentId: row.ownerStudentId ?? "" }}
        submitLabel="绑定"
        rule="仅学生个人绳可绑定在读学生；有活跃租约时先解绑再操作。"
        onSubmit={async (values, context) => {
          await mutations.personalBind(row.id, values, context);
        }}
        onReload={async () => {
          const next = await onReload();
          return {
            values: { studentId: next.ownerStudentId ?? "" },
            version: next.version,
          };
        }}
      />
    );
  }

  if (target.mode === "unbind-device") {
    return (
      <FormDialog
        {...common}
        title={`解绑个人绳 · ${row.deviceSn}`}
        schema={ropeUnbindSchema()}
        version={row.version}
        fields={[]}
        initialValues={{}}
        submitLabel="确认解绑"
        rule="解绑后归属回公共池，有活跃租约时不能解绑。"
        onSubmit={async (values, context) => {
          await mutations.unbind(row.id, values, context);
        }}
        onReload={async () => {
          const next = await onReload();
          return { values: {}, version: next.version };
        }}
      />
    );
  }

  if (target.mode === "dock-device") {
    return (
      <FormDialog
        {...common}
        title={`回箱解绑 · ${row.deviceSn}`}
        schema={ropeDockSchema()}
        version={row.version}
        fields={[]}
        initialValues={{ dockStatus: "docked" }}
        submitLabel="确认回箱"
        rule="回箱后服务端立即关闭该绳活跃租约（docked_in_box），学生可再领下一条公用绳。"
        onSubmit={async (values, context) => {
          await mutations.dock(row.id, values, context);
        }}
        onReload={async () => {
          const next = await onReload();
          return {
            values: { dockStatus: "docked" as const },
            version: next.version,
          };
        }}
      />
    );
  }

  return (
    <FormDialog
      {...common}
      title={`编辑跳绳 · ${row.deviceSn}`}
      schema={ropeDeviceUpdateSchema()}
      version={row.version}
      fields={deviceFields(boxOptions, studentSelectOptions, false)}
      initialValues={{
        deviceSn: row.deviceSn,
        qrToken: row.qrToken,
        rfidUid: row.rfidUid ?? null,
        deviceKind: row.deviceKind,
        ownership: row.ownership,
        boxId: row.boxId ?? null,
        slotNo: row.slotNo ?? null,
        ownerStudentId: row.ownerStudentId ?? null,
        battery: row.battery ?? null,
        status: row.status,
        dockStatus: row.dockStatus,
      }}
      submitLabel="保存"
      rule="进行中（in_use）不能改标识与归属；故障报修请改状态为故障报修。"
      onSubmit={async (values, context) => {
        await mutations.updateDevice(row.id, values, context);
      }}
      onReload={async () => {
        const next = await onReload();
        return {
          values: {
            deviceSn: next.deviceSn,
            qrToken: next.qrToken,
            rfidUid: next.rfidUid ?? null,
            deviceKind: next.deviceKind,
            ownership: next.ownership,
            boxId: next.boxId ?? null,
            slotNo: next.slotNo ?? null,
            ownerStudentId: next.ownerStudentId ?? null,
            battery: next.battery ?? null,
            status: next.status,
            dockStatus: next.dockStatus,
          },
          version: next.version,
        };
      }}
    />
  );
}

function deviceFields(
  boxOptions: readonly { value: string; label: string }[],
  studentOptions: readonly { value: string; label: string }[],
  creating: boolean,
) {
  const fields: import("../../../../../shared/components/schema-form/types").FormField[] =
    [
      {
        name: "deviceSn",
        label: "设备序列号",
        required: true,
        placeholder: "如 ROPE-001",
        validationMessage: "请填写设备序列号",
      },
      {
        name: "qrToken",
        label: "二维码内容",
        required: true,
        placeholder: "扫码识别内容",
        description: "领绳扫码时识别此内容，全校唯一。",
        validationMessage: "请填写二维码内容",
      },
      {
        name: "rfidUid",
        label: "RFID 编号（可选）",
        placeholder: "如 RFID-001",
      },
      {
        name: "deviceKind",
        label: "设备类型",
        type: "select" as const,
        required: true,
        options: [...ropeDeviceKindOptions],
        validationMessage: "请选择设备类型",
      },
      {
        name: "ownership",
        label: "归属",
        type: "select" as const,
        required: true,
        options: [...ropeOwnershipOptions],
        validationMessage: "请选择归属",
      },
      {
        name: "boxId",
        label: "所在充电箱",
        type: "select" as const,
        options: boxOptions,
        placeholder: "未入箱不用选",
      },
      {
        name: "slotNo",
        label: "槽位号",
        type: "number" as const,
        validationMessage: "槽位号应为正整数",
      },
      {
        name: "ownerStudentId",
        label: "负责学生（个人绳必填）",
        type: "select" as const,
        options: studentOptions,
        placeholder: "公用绳不选",
      },
      {
        name: "battery",
        label: "电量（可选）",
        type: "number" as const,
        validationMessage: "电量应为 0–100",
      },
    ];
  if (!creating) {
    fields.push(
      {
        name: "status",
        label: "设备状态",
        type: "select" as const,
        required: true,
        options: [...ropeDeviceStatusOptions],
        validationMessage: "请选择设备状态",
        description: "离线或故障报修的绳不可领用。",
      },
      {
        name: "dockStatus",
        label: "回箱状态",
        type: "select" as const,
        required: true,
        options: [...ropeDockStatusOptions],
        validationMessage: "请选择回箱状态",
      },
    );
  }
  return fields;
}
