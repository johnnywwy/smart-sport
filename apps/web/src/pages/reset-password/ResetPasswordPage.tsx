import { AuthLayout } from "../login/components/auth-layout/AuthLayout";
import { ResetPasswordForm } from "./components/reset-password-form/ResetPasswordForm";
import { useResetPassword } from "./hooks/use-reset-password";

export function ResetPasswordPage() {
  const state = useResetPassword();
  return (
    <AuthLayout
      title="找回密码"
      description="通过账号绑定邮箱接收验证码后重置密码"
    >
      <ResetPasswordForm state={state} />
    </AuthLayout>
  );
}
