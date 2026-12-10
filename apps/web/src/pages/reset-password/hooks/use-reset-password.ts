import type { ResetPasswordRequest } from "@smart-sport/contracts";
import {} from "@smart-sport/contracts";
import { useNavigate } from "react-router";
import {
  resetAccountPassword,
  sendResetPasswordCode,
} from "../../../shared/hooks/auth-actions";
import { useApiEvents } from "../../../shared/stores/api-events";
import { useAuthForm } from "../../login/hooks/use-auth-form";

export function useResetPassword() {
  const navigate = useNavigate();
  const feedback = useAuthForm();
  const sendCode = async (email: string) => {
    feedback.reset();
    try {
      await sendResetPasswordCode(email);
      useApiEvents
        .getState()
        .notifySuccess("验证码已发送至您的邮箱，5 分钟内有效", "验证码已发送");
    } catch (error) {
      feedback.fail(error);
    }
  };
  const submit = async (input: ResetPasswordRequest) => {
    feedback.reset();
    try {
      await resetAccountPassword(input);
      useApiEvents
        .getState()
        .notifySuccess("密码已重置，请使用新密码登录", "重置成功");
      navigate("/login", { replace: true });
    } catch (error) {
      feedback.fail(error);
    }
  };
  return { ...feedback, sendCode, submit };
}
