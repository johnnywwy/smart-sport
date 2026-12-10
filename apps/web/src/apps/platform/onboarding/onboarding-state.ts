import {
  type OnboardingDraft,
  type OnboardingOptions,
  type OnboardingStep,
  onboardingAdministratorSchema,
  onboardingProfileSchema,
  onboardingSchoolSchema,
  onboardingServiceSchema,
  type PermissionCode,
  versionSchema,
} from "@smart-sport/contracts";
import type { TableQuery } from "../../../shared/components/data-table/types";

export const onboardingSteps = [
  "学校信息",
  "学校档案",
  "服务与应用",
  "开通学校库",
  "学校管理员",
  "导入数据",
] as const;
export const onboardingStatusNames: Record<OnboardingDraft["status"], string> =
  {
    draft: "草稿",
    review: "等待审核",
    queued: "等待开通",
    provisioning: "开通中",
    provision_failed: "开通失败",
    administrator: "待设置管理员",
    import: "管理员已设置，待导入",
    completed: "已完成",
  };
export const initialOnboardingQuery: TableQuery = {
  page: 1,
  pageSize: 20,
  keyword: "",
  filters: {},
  deleted: false,
};
export function onboardingQueryString(query: TableQuery) {
  return new URLSearchParams({
    page: String(query.page),
    pageSize: String(query.pageSize),
    ...(query.filters.status ? { status: query.filters.status } : {}),
  }).toString();
}
export function onboardingPermissions(
  options?: OnboardingOptions,
): PermissionCode[] {
  return (options?.allowedActions ?? []).map(
    (action) => `platform:onboarding:${action}` as PermissionCode,
  );
}
export function onboardingEditable(
  row: OnboardingDraft,
  step: number,
  options: OnboardingOptions,
) {
  if (step <= 3)
    return row.status === "draft" && row.allowedActions.includes("update");
  if (step === 5)
    return (
      row.status === "administrator" &&
      options.allowedActions.includes("create")
    );
  // 第⑥步导入可选；只要建库与首管完成，具备 create 能力的本人即可结束向导。
  return (
    step === 6 &&
    row.status === "import" &&
    options.allowedActions.includes("create")
  );
}
export const schoolFormSchema = onboardingSchoolSchema.extend({
  version: versionSchema,
});
export const profileFormSchema = onboardingProfileSchema.extend({
  version: versionSchema,
});
/** 表单的空选项只在 UI 边界归一化，业务规则仍由共享契约检查。 */
export const serviceFormSchema = {
  safeParse(value: unknown) {
    const v = value as Record<string, unknown>;
    const version = versionSchema.safeParse(v.version);
    if (!version.success) return version;
    const result = onboardingServiceSchema.safeParse({
      mode: v.mode,
      apps: ["school", "org"],
      salesIdentityId: v.salesIdentityId || null,
      ...(v.mode === "contract"
        ? {
            contractNo: v.contractNo,
            serviceStart: v.serviceStart,
            serviceEnd: v.serviceEnd,
          }
        : {}),
    });
    if (!result.success) return result;
    return {
      success: true as const,
      data: { ...result.data, version: version.data },
    };
  },
};
export const administratorFormSchema = {
  safeParse(value: unknown) {
    const v = value as Record<string, unknown>;
    const parsed = onboardingAdministratorSchema.safeParse({
      version: v.version,
      data: {
        realName: v.realName,
        account: v.account,
        ...(typeof v.email === "string" && v.email.trim()
          ? { email: v.email.trim() }
          : {}),
      },
    });
    if (parsed.success) return parsed;
    return {
      success: false as const,
      error: {
        issues: parsed.error.issues.map((issue) => ({
          ...issue,
          path: issue.path[0] === "data" ? issue.path.slice(1) : issue.path,
        })),
      },
    };
  },
};
export function onboardingStepBody(
  step: 1 | 2 | 3,
  version: number,
  data: unknown,
): OnboardingStep {
  return { step, version, data } as OnboardingStep;
}
