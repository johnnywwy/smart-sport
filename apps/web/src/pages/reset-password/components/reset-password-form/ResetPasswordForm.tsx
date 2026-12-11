import { Button } from "@heroui/react";
import { resetPasswordRequestSchema } from "@smart-sport/contracts";
import { SchemaForm } from "../../../../shared/components/schema-form/SchemaForm";
import type { useResetPassword } from "../../hooks/use-reset-password";
import "./ResetPasswordForm.css";

export function ResetPasswordForm({
  state,
}: {
  state: ReturnType<typeof useResetPassword>;
}) {
  return (
    <div className="reset-password-form">
      <SchemaForm
        scopeKey="reset-password"
        appearance="auth"
        schema={resetPasswordRequestSchema}
        fields={[
          {
            name: "email",
            label: "邮箱",
            type: "email",
            autoComplete: "email",
            placeholder: "请输入账号绑定的邮箱",
            validationMessage: "请输入邮箱",
          },
          {
            name: "code",
            label: "验证码",
            placeholder: "请输入 6 位验证码",
            validationMessage: "请输入验证码",
          },
          {
            name: "newPassword",
            label: "新密码",
            type: "password",
            autoComplete: "new-password",
            placeholder: "请输入新密码",
            validationMessage: "请输入新密码",
          },
        ]}
        submitLabel="重置密码"
        onSubmit={state.submit}
        errors={state.fields}
      >
        {({ values, disabled }) => (
          <>
            <p className="reset-password-hint">
              验证码发送到账号绑定邮箱，5
              分钟内有效；重置成功后所有设备需重新登录。
            </p>
            <Button
              variant="secondary"
              size="sm"
              isDisabled={disabled || !String(values.email ?? "").trim()}
              onPress={() =>
                void state.sendCode(String(values.email ?? "").trim())
              }
            >
              发送验证码到当前邮箱
            </Button>
            <p
              role={state.message ? "alert" : "status"}
              className="auth-form-feedback"
              aria-live="polite"
            >
              {state.message}
            </p>
          </>
        )}
      </SchemaForm>
    </div>
  );
}
