import type { RolloverRetention } from "@smart-sport/contracts";
import { FormDialog } from "../../../../../shared/components/form-dialog/FormDialog";
import type { RolloverStudentOption } from "../../hooks/rollover-requests";
import {
  rolloverRetainedFormSchema,
  rolloverRetentionOptions,
} from "../../rollover-state";
import "./RolloverRetainedDialog.css";

export function RolloverRetainedDialog({
  isOpen,
  students,
  loading,
  excluded,
  onOpenChange,
  onSubmit,
}: {
  isOpen: boolean;
  students: readonly RolloverStudentOption[];
  loading: boolean;
  excluded: readonly string[];
  onOpenChange: (open: boolean) => void;
  onSubmit: (input: RolloverRetention) => void;
}) {
  const options = students
    .filter((student) => !excluded.includes(student.id))
    .map((student) => ({
      value: student.id,
      label: `${student.label} · ${student.className}`,
    }));
  return (
    <FormDialog<RolloverRetention>
      isOpen={isOpen}
      dialogClassName="rollover-retained-dialog"
      title="添加不跟着升级的学生"
      description="留级会在原年级重读，休学不生成新学年学籍。带 * 的是必填项"
      scopeKey="rollover-retained"
      schema={rolloverRetainedFormSchema}
      fields={[
        {
          name: "studentId",
          label: "学生",
          type: "select" as const,
          required: true,
          options,
          validationMessage: "请选择要留级或休学的学生",
        },
        {
          name: "reason",
          label: "处理方式",
          type: "select" as const,
          required: true,
          options: [...rolloverRetentionOptions],
        },
      ]}
      initialValues={{ reason: "repeat" }}
      submitLabel="添加"
      onOpenChange={onOpenChange}
      onSubmit={async (values) => {
        onSubmit(values);
        onOpenChange(false);
      }}
    >
      {loading ? (
        <p className="rollover-retained-loading" role="status">
          正在加载在校学生…
        </p>
      ) : options.length === 0 ? (
        <p className="rollover-retained-loading" role="status">
          没有可添加的在校学生（可能需要在顶栏选择当前学年学期）。
        </p>
      ) : null}
    </FormDialog>
  );
}
