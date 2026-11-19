import { Button } from "@heroui/react";
import type { OnboardingDraft } from "@smart-sport/contracts";
import "./OnboardingImport.css";
export function OnboardingImport({
  draft,
  onBack,
}: {
  draft: OnboardingDraft;
  onBack: () => void;
}) {
  return (
    <section className="onboarding-import">
      <div className="onboarding-import-success">
        <h2>
          {draft.status === "completed"
            ? "学校开通已完成"
            : "学校库与管理员已设置"}
        </h2>
        <p>{draft.school?.name}</p>
      </div>
      <div className="onboarding-import-rows">
        <p>
          <span>学校独立数据空间</span>
          <strong>已建立</strong>
        </p>
        <p>
          <span>学校管理员身份</span>
          <strong>已设置</strong>
        </p>
        <p>
          <span>班级、学生与教师导入</span>
          <span>尚未开放</span>
        </p>
      </div>
      <p className="onboarding-import-note">
        可选导入步骤尚未接入，本向导暂不标记全部完成。请保存本次管理员创建结果；后续也可由学校自行导入数据。
      </p>
      <Button variant="secondary" onPress={onBack}>
        返回开通记录
      </Button>
    </section>
  );
}
