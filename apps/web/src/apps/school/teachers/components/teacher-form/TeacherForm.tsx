import { FormDialog } from "../../../../../shared/components/form-dialog/FormDialog";
import type { useTeacherMutations } from "../../hooks/use-teacher-mutations";
import {
  type TeacherCreateMode,
  teacherCreateSchema,
  teacherCreateValues,
} from "../../teacher-state";
import "./TeacherForm.css";
export function TeacherForm({
  mode,
  scopeKey,
  onClose,
  mutations,
}: {
  mode: TeacherCreateMode;
  scopeKey: string;
  onClose: () => void;
  mutations: ReturnType<typeof useTeacherMutations>;
}) {
  const existing = mode === "existing";
  const fields = existing
    ? [
        {
          name: "account",
          label: "已有账号",
          placeholder: "用户名、手机号或邮箱",
        },
        { name: "name", label: "教师姓名", placeholder: "请输入教师姓名" },
        {
          name: "gender",
          label: "性别",
          type: "select" as const,
          options: [
            { value: 1, label: "男" },
            { value: 2, label: "女" },
          ],
        },
        {
          name: "phone",
          label: "手机号",
          type: "tel" as const,
          required: false,
        },
        { name: "title", label: "职务", required: false },
        {
          name: "confirmed",
          label: "我确认将该账号追加为本校教师",
          type: "checkbox" as const,
        },
      ]
    : [
        { name: "username", label: "用户名", placeholder: "请输入登录用户名" },
        { name: "name", label: "教师姓名", placeholder: "请输入教师姓名" },
        {
          name: "gender",
          label: "性别",
          type: "select" as const,
          options: [
            { value: 1, label: "男" },
            { value: 2, label: "女" },
          ],
        },
        {
          name: "phone",
          label: "手机号",
          type: "tel" as const,
          required: false,
        },
        {
          name: "email",
          label: "邮箱",
          type: "email" as const,
          required: false,
        },
        { name: "title", label: "职务", required: false },
      ];
  return (
    <FormDialog
      isOpen
      title={existing ? "追加已有账号为教师" : "新建教师"}
      scopeKey={scopeKey}
      schema={teacherCreateSchema(mode)}
      fields={fields}
      initialValues={teacherCreateValues(mode)}
      submitLabel="保存"
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      onSubmit={mutations.create}
      rule={
        existing
          ? "不会修改该账号原有密码；确认后只新增本校教师身份。"
          : "新账号初始密码只在成功后展示一次，首次登录必须修改密码。"
      }
    />
  );
}
