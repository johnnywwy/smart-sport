import type { Teacher, UpdateTeacher } from "@smart-sport/contracts";
import { FormDialog } from "../../../../../shared/components/form-dialog/FormDialog";
import type { useTeacherMutations } from "../../hooks/use-teacher-mutations";
import { teacherUpdateSchema, teacherUpdateValues } from "../../teacher-state";
import "./TeacherEditDialog.css";

export function TeacherEditDialog({
  teacher,
  scopeKey,
  mutations,
  onClose,
}: {
  teacher: Teacher;
  scopeKey: string;
  mutations: ReturnType<typeof useTeacherMutations>;
  onClose: () => void;
}) {
  return (
    <FormDialog<UpdateTeacher>
      isOpen
      title="编辑教师"
      dialogClassName="teacher-edit-dialog"
      description={
        teacher.phone
          ? `当前手机号：${teacher.phone}（留空则保持不变）`
          : "带 * 的是必填项"
      }
      scopeKey={`${scopeKey}:${teacher.id}:${teacher.version}`}
      schema={teacherUpdateSchema(teacher.version)}
      initialValues={teacherUpdateValues(teacher)}
      fields={[
        { name: "name", label: "教师姓名", placeholder: "请输入教师姓名" },
        {
          name: "gender",
          label: "性别",
          type: "select",
          options: [
            { value: 1, label: "男" },
            { value: 2, label: "女" },
          ],
        },
        {
          name: "phone",
          label: "新手机号",
          type: "tel",
          required: false,
          placeholder: "留空保持原手机号",
        },
        {
          name: "clearPhone",
          label: "清空已绑定手机号",
          type: "checkbox",
          required: false,
        },
        { name: "title", label: "职务", required: false },
      ]}
      submitLabel="保存"
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      onSubmit={async (values, context) => {
        await mutations.update(teacher.id, values, context);
        onClose();
      }}
      rule="修改后将同步更新教师档案；版本号冲突时请关闭并重新打开。"
    />
  );
}
