import { Button } from "@heroui/react";
import {
  deleteStudentSchema,
  type Student,
  type StudentCheckResult,
} from "@smart-sport/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { FormDialog } from "../../../../../shared/components/form-dialog/FormDialog";
import {
  checkStudentId,
  type StudentFilterOption,
  type StudentScope,
  studentOptions,
} from "../../hooks/student-requests";
import type { useStudentMutations } from "../../hooks/use-student-mutations";
import {
  formatBirthdayDate,
  type StudentTarget,
  studentCreateFormSchema,
  studentGenderOptions,
  studentStatusOptions,
  studentUpdateFormSchema,
} from "../../student-state";
import "./StudentForm.css";

function checkSummary(result: StudentCheckResult) {
  if (result.status === "new")
    return "查重通过：全平台无在读记录，可直接建档。";
  if (result.status === "graduated_elsewhere")
    return `查重通过：该学生曾毕业于${result.schoolName ?? "其他学校"}，建档后将自动关联历史索引。`;
  if (result.status === "studying_here")
    return "该证件号在本校已在读，不能重复建档。";
  return `该学生当前在${result.schoolName ?? "其他学校"}在读，请通过转学流程办理。`;
}

export function StudentForm({
  scope,
  scopeKey,
  target,
  classOptions,
  documentTypes,
  mutations,
  onClose,
}: {
  scope: StudentScope;
  scopeKey: string;
  target: StudentTarget;
  classOptions: readonly StudentFilterOption[];
  documentTypes: readonly { value: string; label: string }[];
  mutations: ReturnType<typeof useStudentMutations>;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const [loaded, setLoaded] = useState<Student | undefined>(
    target.mode === "create" ? undefined : target.row,
  );
  const [checkResult, setCheckResult] = useState<StudentCheckResult | null>(
    null,
  );
  const [checkError, setCheckError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const common = {
    isOpen: true,
    scopeKey,
    dialogClassName: "student-form",
    columns: 2 as const,
    onOpenChange: (open: boolean) => {
      if (!open) onClose();
    },
  };

  const docTypeChoices =
    documentTypes.length > 0
      ? documentTypes
      : [{ value: "resident_id", label: "居民身份证" }];
  const classChoices = classOptions.map((item) => ({
    value: item.id,
    label: item.label,
  }));

  if (target.mode === "create") {
    const createFields = [
      {
        name: "studentNo",
        label: "学号",
        required: true,
        placeholder: "请输入校内唯一学号",
        validationMessage: "请填写学号，最多 64 字",
      },
      {
        name: "name",
        label: "姓名",
        required: true,
        placeholder: "请输入学生姓名",
        validationMessage: "请填写学生姓名，最多 64 字",
      },
      {
        name: "gender",
        label: "性别",
        type: "select" as const,
        required: true,
        options: studentGenderOptions,
      },
      {
        name: "birthday",
        label: "出生日期",
        type: "date" as const,
        required: true,
        validationMessage: "请选择出生日期",
      },
      {
        name: "classId",
        label: "行政班",
        type: "select" as const,
        required: true,
        options: classChoices,
        validationMessage: "请选择行政班",
      },
      {
        name: "idType",
        label: "证件类型",
        type: "select" as const,
        required: true,
        options: docTypeChoices,
      },
      {
        name: "idNo",
        label: "证件号",
        required: true,
        fullWidth: true,
        placeholder: "请输入证件号，建议先点击下方查重",
        validationMessage: "请填写证件号",
      },
    ];
    return (
      <FormDialog
        {...common}
        title="新增学生"
        schema={studentCreateFormSchema()}
        fields={createFields}
        initialValues={{
          studentNo: "",
          name: "",
          gender: 1,
          birthday: "",
          classId: classChoices[0]?.value ?? "",
          idType: docTypeChoices[0]?.value ?? "resident_id",
          idNo: "",
        }}
        submitLabel="保存"
        onSubmit={async (values, context) => {
          await mutations.create(values, context);
        }}
      >
        {(state) => {
          const idType = String(state.values.idType ?? "").trim();
          const idNo = String(state.values.idNo ?? "").trim();
          const runCheck = async () => {
            if (!idType || !idNo) {
              setCheckError("请先填写证件类型和证件号再查重。");
              setCheckResult(null);
              return;
            }
            setChecking(true);
            setCheckError(null);
            try {
              const result = await checkStudentId(scope, { idType, idNo });
              setCheckResult(result);
            } catch (err) {
              setCheckResult(null);
              setCheckError(
                err instanceof Error ? err.message : "证件号查重失败",
              );
            } finally {
              setChecking(false);
            }
          };
          return (
            <div className="student-check-bar">
              {checkError ? (
                <p className="student-check-error" role="alert">
                  {checkError}
                </p>
              ) : checkResult ? (
                <p
                  className={
                    checkResult.status === "studying_here" ||
                    checkResult.status === "studying_elsewhere"
                      ? "student-check-error"
                      : "student-check-message"
                  }
                  role="status"
                >
                  {checkSummary(checkResult)}
                </p>
              ) : (
                <p className="student-check-message">
                  建档前可先查重，确认该学生是否已在其他学校在读。
                </p>
              )}
              <Button
                size="sm"
                variant="secondary"
                isPending={checking}
                isDisabled={state.disabled || !idNo}
                onPress={() => void runCheck()}
              >
                证件查重
              </Button>
            </div>
          );
        }}
      </FormDialog>
    );
  }

  const row = loaded ?? target.row;
  const reloadLatest = async () => {
    const next = await client.fetchQuery(studentOptions(scope, row.id));
    setLoaded(next);
    return next;
  };

  if (target.mode === "delete") {
    return (
      <FormDialog
        {...common}
        columns={1}
        title={`删除学生 · ${row.name}`}
        description="请确认要删除的学生档案"
        schema={deleteStudentSchema}
        fields={[]}
        initialValues={{}}
        version={row.version}
        disabled={!row.allowedActions.includes("delete")}
        submitLabel="确认删除"
        rule="删除为软删除，将同步移除该学生在本校的当前学籍、教学班关联及在读索引。"
        onSubmit={async (values, context) => {
          await mutations.remove(row.id, values, context);
        }}
        onReload={async () => {
          const next = await reloadLatest();
          return { values: {}, version: next.version };
        }}
      />
    );
  }

  const editClassChoices = classChoices.some(
    (item) => item.value === row.classId,
  )
    ? classChoices
    : [{ value: row.classId, label: row.className }, ...classChoices];

  const updateFields = [
    {
      name: "studentNo",
      label: "学号",
      required: true,
      validationMessage: "请填写学号，最多 64 字",
    },
    {
      name: "name",
      label: "姓名",
      required: true,
      validationMessage: "请填写学生姓名，最多 64 字",
    },
    {
      name: "gender",
      label: "性别",
      type: "select" as const,
      required: true,
      options: studentGenderOptions,
    },
    {
      name: "birthday",
      label: "出生日期",
      type: "date" as const,
      required: true,
      validationMessage: "请选择出生日期",
    },
    {
      name: "classId",
      label: "行政班",
      type: "select" as const,
      required: true,
      options: editClassChoices,
    },
    {
      name: "status",
      label: "学籍状态",
      type: "select" as const,
      required: true,
      options: studentStatusOptions,
    },
    {
      name: "idType",
      label: "证件类型",
      type: "select" as const,
      options: docTypeChoices,
    },
    {
      name: "idNo",
      label: "新证件号（留空则不修改）",
      placeholder: `当前：${row.maskedIdNo}`,
    },
  ];

  return (
    <FormDialog
      {...common}
      title={`编辑学生 · ${row.name}`}
      schema={studentUpdateFormSchema()}
      fields={updateFields}
      initialValues={{
        studentNo: row.studentNo,
        name: row.name,
        gender: row.gender,
        birthday: formatBirthdayDate(row.birthday),
        classId: row.classId,
        status: row.status,
        idType: row.idType,
        idNo: "",
      }}
      version={row.version}
      disabled={!row.allowedActions.includes("update")}
      submitLabel="保存"
      onSubmit={async (values, context) => {
        await mutations.update(row.id, values, context);
      }}
      onReload={async () => {
        const next = await reloadLatest();
        return {
          values: {
            studentNo: next.studentNo,
            name: next.name,
            gender: next.gender,
            birthday: formatBirthdayDate(next.birthday),
            classId: next.classId,
            status: next.status,
            idType: next.idType,
            idNo: "",
          },
          version: next.version,
        };
      }}
    />
  );
}
