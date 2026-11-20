import { Button, Input, Label, TextField } from "@heroui/react";
import type { ClassGradeOption, CreateClass } from "@smart-sport/contracts";
import { FormDialog } from "../../../../../shared/components/form-dialog/FormDialog";
import type { FormSubmissionContext } from "../../../../../shared/components/schema-form/types";
import { classCreateSchema } from "../../class-state";
import "./CreateClassForm.css";
export function CreateClassForm({
  scopeKey,
  grades,
  disabled,
  onClose,
  onSubmit,
  notice,
}: {
  scopeKey: string;
  grades: readonly ClassGradeOption[];
  disabled: boolean;
  notice?: { message: string; retry: () => void };
  onClose: () => void;
  onSubmit: (
    values: CreateClass,
    context: FormSubmissionContext,
  ) => Promise<void>;
}) {
  const initialValues = { grade: "", classNo: 1, name: "", kind: "行政班" };
  return (
    <FormDialog
      isOpen
      title="新增班级"
      scopeKey={scopeKey}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      dialogClassName="create-class-form"
      schema={classCreateSchema(grades)}
      disabled={disabled}
      initialValues={initialValues}
      beforeFields={
        notice && (
          <div className="create-class-notice" role="alert">
            {notice.message}
            <Button size="sm" variant="secondary" onPress={notice.retry}>
              重新校验
            </Button>
          </div>
        )
      }
      fields={[
        { name: "kind", label: "班级类型", readOnly: true, required: false },
        {
          name: "grade",
          label: "年级",
          type: "select",
          options: grades
            .filter((g) => g.stage !== 4)
            .map((g) => ({ value: g.code, label: g.name })),
          validationMessage: "请选择可新增的年级",
        },
        {
          name: "classNo",
          label: "班号",
          type: "number",
          description: "同一学段、入学年份内的班号不能重复。",
          validationMessage: "请填写有效的正整数班号",
        },
        {
          name: "name",
          label: "班级名称",
          required: false,
          placeholder: "留空自动显示，如一年级(1)班",
          description: "自定义名称会替代默认完整班名，最多 100 字。",
          validationMessage: "班级名称最多 100 字",
        },
      ]}
      submitLabel="保存"
      onSubmit={onSubmit}
      rule="班主任和体育教师可以之后在教师管理中安排，当前尚未开放调整。"
    >
      {({ values }) => (
        <TextField
          className="create-class-entry-year"
          value={String(
            grades.find((g) => g.code === values.grade)?.entryYear ?? "",
          )}
          isReadOnly
        >
          <Label>入学年份</Label>
          <Input placeholder="选择年级后自动计算" />
        </TextField>
      )}
    </FormDialog>
  );
}
