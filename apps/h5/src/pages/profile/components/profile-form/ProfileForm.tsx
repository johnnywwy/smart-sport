import { Button, Input, Label, Spinner } from "@heroui/react";
import { useState } from "react";
import { useChangeMobilePassword } from "../../../../shared/hooks/mobile/use-change-password";
import "./ProfileForm.css";

/**
 * 修改密码（T-212）：原密码、新密码、确认新密码三项齐全才可提交，
 * 规则与后台一致（spec 01），服务端统一校验长度与历史密码。
 */
export function ProfileForm({ onDone }: { onDone: () => void }) {
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const mutation = useChangeMobilePassword();

  const submit = async () => {
    setError("");
    if (newPassword !== confirmPassword) {
      setError("两次输入的新密码不一致，请重新输入。");
      return;
    }
    try {
      await mutation.mutateAsync({ oldPassword, newPassword });
      setOldPassword("");
      setNewPassword("");
      setConfirmPassword("");
      onDone();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "修改失败，请稍后再试。",
      );
    }
  };

  const canSubmit =
    oldPassword.length > 0 &&
    newPassword.length > 0 &&
    confirmPassword.length > 0 &&
    !mutation.isPending;

  return (
    <div className="profile-form">
      <div className="profile-form-field">
        <Label htmlFor="profile-old-password">原密码</Label>
        <Input
          id="profile-old-password"
          type="password"
          value={oldPassword}
          onChange={(e) => setOldPassword(e.target.value)}
          autoComplete="current-password"
          placeholder="请输入当前密码"
        />
      </div>
      <div className="profile-form-field">
        <Label htmlFor="profile-new-password">新密码</Label>
        <Input
          id="profile-new-password"
          type="password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          autoComplete="new-password"
          placeholder="请输入新密码"
        />
      </div>
      <div className="profile-form-field">
        <Label htmlFor="profile-confirm-password">确认新密码</Label>
        <Input
          id="profile-confirm-password"
          type="password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          autoComplete="new-password"
          placeholder="请再次输入新密码"
        />
      </div>
      {error ? (
        <p className="profile-form-error" role="alert">
          {error}
        </p>
      ) : null}
      <Button
        variant="primary"
        className="profile-form-submit"
        isDisabled={!canSubmit}
        onPress={() => void submit()}
      >
        {mutation.isPending ? <Spinner size="sm" /> : null}
        确认修改
      </Button>
    </div>
  );
}
