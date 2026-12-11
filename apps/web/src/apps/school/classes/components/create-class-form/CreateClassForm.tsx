import { Button } from "@heroui/react";
import type {
  ClassGradeOption,
  ClassWorkspaceOptions,
  CreateClass,
} from "@smart-sport/contracts";
import { useState } from "react";
import { FormDialog } from "../../../../../shared/components/form-dialog/FormDialog";
import type { FormSubmissionContext } from "../../../../../shared/components/schema-form/types";
import { classCreateSchema } from "../../class-state";
import {
  ClassCreateContext,
  type ClassSelection,
} from "../class-create-context/ClassCreateContext";
import "./CreateClassForm.css";
export function CreateClassForm({
  scopeKey,
  grades,
  structure,
  disabled,
  onClose,
  onSubmit,
  notice,
}: {
  scopeKey: string;
  grades: readonly ClassGradeOption[];
  structure?: Pick<ClassWorkspaceOptions, "colleges" | "majors">;
  disabled: boolean;
  notice?: { message: string; retry: () => void };
  onClose: () => void;
  onSubmit: (
    values: CreateClass,
    context: FormSubmissionContext,
  ) => Promise<void>;
}) {
  const [selection, setSelection] = useState<ClassSelection>({
    grade: "",
    collegeId: "",
  });
  const university =
    grades.find((g) => g.code === selection.grade)?.stage === 4;
  const initialValues = {
    grade: "",
    classNo: 1,
    name: "",
    kind: "行政班",
    collegeId: "",
    majorId: "",
  };
  return (
    <FormDialog
      isOpen
      title="新增班级"
      scopeKey={scopeKey}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      dialogClassName="create-class-form"
      schema={classCreateSchema(grades, structure)}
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
          options: grades.map((g) => ({ value: g.code, label: g.name })),
          validationMessage: "请选择可新增的年级",
        },
        ...(university && structure
          ? [
              {
                name: "collegeId",
                label: "学院",
                type: "select" as const,
                options: structure.colleges
                  .filter((c) => c.gradeCodes.includes(Number(selection.grade)))
                  .map((c) => ({ value: c.id, label: c.name })),
                placeholder: "请选择学院",
                validationMessage: "请选择当前年级可新增的学院",
              },
              {
                name: "majorId",
                label: "专业",
                type: "select" as const,
                options: structure.majors
                  .filter((m) => m.collegeId === selection.collegeId)
                  .map((m) => ({ value: m.id, label: m.name })),
                placeholder: selection.collegeId
                  ? "请选择专业"
                  : "请先选择学院",
                validationMessage: "请选择所选学院下的专业",
              },
            ]
          : []),
        {
          name: "classNo",
          label: "班号",
          type: "number",
          description: university
            ? "同一专业、入学年份内的班号不能重复。"
            : "同一学段、入学年份内的班号不能重复。",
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
      {(state) => (
        <ClassCreateContext
          state={state}
          grades={grades}
          onSelection={setSelection}
        />
      )}
    </FormDialog>
  );
}
