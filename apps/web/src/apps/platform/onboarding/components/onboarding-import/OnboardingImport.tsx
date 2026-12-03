import { Button } from "@heroui/react";
import type { ImportFeature, OnboardingDraft } from "@smart-sport/contracts";
import { useState } from "react";
import { ImportWizard } from "../../../../../shared/components/import-wizard/ImportWizard";
import { useImportWizard } from "../../../../../shared/hooks/import/use-import-wizard";
import "./OnboardingImport.css";

type OnboardingImportFeature = Extract<
  ImportFeature,
  "class" | "student" | "teacher"
>;
const features: {
  key: OnboardingImportFeature;
  label: string;
  hint: string;
}[] = [
  { key: "class", label: "行政班", hint: "先导入班级，学生才能按班级建档。" },
  {
    key: "student",
    label: "学生",
    hint: "学生按班级显示名匹配，重复学号会跳过。",
  },
  {
    key: "teacher",
    label: "教师",
    hint: "教师按手机号建号，可批量设置任教班级。",
  },
];

/** 内嵌导入向导：只有拿到学校数据空间后才挂载，满足 Hook 调用规则。 */
function OnboardingImportHost({
  feature,
  schoolId,
  onExit,
  onChanged,
}: {
  feature: OnboardingImportFeature;
  schoolId: string;
  onExit: () => void;
  onChanged: () => void;
}) {
  const wizard = useImportWizard({
    feature,
    schoolId,
    onExit,
    onChanged,
  });
  return <ImportWizard {...wizard} />;
}

export function OnboardingImport({
  draft,
  disabled,
  busy,
  error,
  onBack,
  onComplete,
}: {
  draft: OnboardingDraft;
  disabled: boolean;
  busy: boolean;
  error: string;
  onBack: () => void;
  onComplete: () => void;
}) {
  const [feature, setFeature] = useState<OnboardingImportFeature>("class");
  const done = draft.status === "completed";
  return (
    <section className="onboarding-import">
      <div className="onboarding-import-success">
        <h2>{done ? "学校开通已完成" : "学校库与管理员已设置"}</h2>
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
          <span>{done ? "已结束向导" : "可选，可稍后由学校导入"}</span>
        </p>
      </div>
      {done ? (
        <>
          <p className="onboarding-import-note">
            本次开通已记录。学校管理员现在可以登录、选择该学校并进入基础信息模块。
          </p>
          <Button variant="secondary" onPress={onBack}>
            返回开通记录
          </Button>
        </>
      ) : !draft.schoolId ? (
        <>
          <p className="onboarding-import-note">
            学校库尚未建立完成，请先返回第④步重试开通。
          </p>
          <Button variant="secondary" onPress={onBack}>
            返回开通记录
          </Button>
        </>
      ) : (
        <>
          <div className="onboarding-import-tabs">
            {features.map((item) => (
              <Button
                key={item.key}
                variant={item.key === feature ? "primary" : "secondary"}
                onPress={() => setFeature(item.key)}
              >
                {item.label}
              </Button>
            ))}
          </div>
          <p className="onboarding-import-note">
            {features.find((item) => item.key === feature)?.hint}
          </p>
          <OnboardingImportHost
            key={`${draft.schoolId}:${feature}`}
            feature={feature}
            schoolId={draft.schoolId}
            onExit={onBack}
            onChanged={() => {}}
          />
          {error && (
            <p className="onboarding-import-error" role="alert">
              {error}
            </p>
          )}
          <footer className="onboarding-import-footer">
            <p className="onboarding-import-note">
              导入不是必填；也可以先结束向导，之后由学校在基础信息模块自行导入。
            </p>
            <div className="onboarding-import-actions">
              <Button variant="secondary" isDisabled={busy} onPress={onBack}>
                稍后由学校导入
              </Button>
              <Button
                isDisabled={disabled || busy}
                onPress={() => {
                  if (disabled || busy) return;
                  onComplete();
                }}
              >
                完成开通
              </Button>
            </div>
            {disabled && (
              <p className="onboarding-import-note">
                当前身份仅可查看，不能结束开通向导。
              </p>
            )}
          </footer>
        </>
      )}
    </section>
  );
}
