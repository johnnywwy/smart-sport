import type { ChangePasswordRequest } from "@smart-sport/contracts";
import { useState } from "react";
import { changeAccountPassword } from "../../../../shared/hooks/auth-actions";
import { useApiEvents } from "../../../../shared/stores/api-events";

function fieldsOf(error: unknown): Record<string, string[]> {
  if (!(error instanceof Error) || !("fields" in error)) return {};
  const fields = (error as Error & { fields?: Record<string, string[]> })
    .fields;
  return fields ?? {};
}

/** 个人中心内修改密码：成功后刷新令牌并提示，停留在当前页，不跳转选择组织。 */
export function useProfileChangePassword() {
  const [message, setMessage] = useState("");
  const [fields, setFields] = useState<Record<string, string[]>>({});
  const submit = async (input: ChangePasswordRequest) => {
    setMessage("");
    setFields({});
    try {
      await changeAccountPassword(input);
      useApiEvents
        .getState()
        .notifySuccess("新密码已生效，其他设备会话已下线", "密码修改成功");
    } catch (error) {
      if (error instanceof Error && error.name === "SessionChangedError")
        return;
      setMessage("");
      setFields(fieldsOf(error));
    }
  };
  return { message, fields, submit };
}
