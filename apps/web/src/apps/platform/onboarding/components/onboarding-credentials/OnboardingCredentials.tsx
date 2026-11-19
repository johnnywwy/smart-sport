import { Button, Modal } from "@heroui/react";
import type { onboardingAdministratorResultSchema } from "@smart-sport/contracts";
import "./OnboardingCredentials.css";
export function OnboardingCredentials({
  result,
  onClose,
}: {
  result: ReturnType<typeof onboardingAdministratorResultSchema.parse>;
  onClose: () => void;
}) {
  return (
    <Modal
      isOpen
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Modal.Backdrop>
        <Modal.Container>
          <Modal.Dialog className="onboarding-credentials">
            <Modal.Header>
              <Modal.Heading>
                {result.accountCreated
                  ? "学校管理员已创建"
                  : "学校管理员身份已追加"}
              </Modal.Heading>
            </Modal.Header>
            <Modal.Body>
              <p>{result.draft.school?.name}</p>
              <p>登录账号：{result.username}</p>
              {result.initialPassword ? (
                <>
                  <div className="onboarding-credentials-password">
                    <span>初始密码</span>
                    <strong>{result.initialPassword}</strong>
                  </div>
                  <p>
                    请妥善交给学校管理员。关闭后不再展示，首次登录必须改密。
                  </p>
                </>
              ) : (
                <p>使用该账号原来的密码登录，其他组织的身份和资料保持不变。</p>
              )}
            </Modal.Body>
            <Modal.Footer>
              <Button onPress={onClose}>我已记录</Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}
