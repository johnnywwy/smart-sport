import {
  onboardingDraftSchema,
  onboardingOptionsSchema,
} from "@smart-sport/contracts";
import { describe, expect, it } from "vitest";
import {
  administratorFormSchema,
  onboardingEditable,
  onboardingPermissions,
  onboardingQueryString,
  onboardingStatusNames,
  onboardingStepBody,
  onboardingSteps,
  profileFormSchema,
  schoolFormSchema,
  serviceFormSchema,
} from "./onboarding-state";

const base = onboardingDraftSchema.parse({
  id: "01940000-0000-7000-8000-000000000001",
  version: 0,
  status: "draft",
  step: 1,
  school: null,
  profile: null,
  service: null,
  schoolId: null,
  taskId: null,
  administratorIdentityId: null,
  progress: 0,
  error: null,
  createdAt: "2026-11-19T00:00:00Z",
  updatedAt: "2026-11-19T00:00:00Z",
  allowedActions: ["update", "submit"],
});
const options = onboardingOptionsSchema.parse({
  allowedActions: ["create", "update"],
  sales: [],
});

describe("学校开通前端契约适配", () => {
  it("共享表单校验复用学校、学制、服务与管理员契约", () => {
    expect(
      schoolFormSchema.safeParse({
        name: "测试小学",
        schoolCode: "1234567890",
        regionCode: "110101",
        version: 0,
      }).success,
    ).toBe(true);
    expect(
      profileFormSchema.safeParse({
        stages: [1],
        stageYears: { "1": 5 },
        nature: "公办",
        version: 0,
      }).success,
    ).toBe(true);
    expect(
      serviceFormSchema.safeParse({
        mode: "trial",
        salesIdentityId: "",
        version: 7,
      }).success,
    ).toBe(true);
    expect(
      serviceFormSchema.safeParse({
        mode: "trial",
        salesIdentityId: "",
        version: 7,
      }),
    ).toMatchObject({ success: true, data: { version: 7 } });
    expect(
      administratorFormSchema.safeParse({
        version: 0,
        realName: "管理员",
        account: "13800001234",
        email: "",
      }).success,
    ).toBe(true);
    expect(
      schoolFormSchema.safeParse({
        name: "x",
        schoolCode: "123",
        regionCode: "110101",
        version: 0,
      }).success,
    ).toBe(false);
    expect(
      profileFormSchema.safeParse({
        stages: [],
        stageYears: {},
        nature: "公办",
        version: 0,
      }).success,
    ).toBe(false);
    expect(
      serviceFormSchema.safeParse({
        mode: "trial",
        salesIdentityId: "x",
        version: 7,
      }).success,
    ).toBe(false);
    expect(
      serviceFormSchema.safeParse({ mode: "trial", salesIdentityId: "" }),
    ).toMatchObject({ success: false });
  });
  it("保持六步与服务端进度/权限同步，查询和草稿版本使用契约字段", () => {
    expect(onboardingSteps).toHaveLength(6);
    expect(onboardingStatusNames.provision_failed).toBe("开通失败");
    expect(onboardingStatusNames.review).toBe("等待审核");
    expect(
      onboardingEditable({ ...base, status: "review", step: 3 }, 3, options),
    ).toBe(false);
    expect(onboardingPermissions(options)).toEqual([
      "platform:onboarding:create",
      "platform:onboarding:update",
    ]);
    expect(onboardingEditable(base, 1, options)).toBe(true);
    expect(
      onboardingEditable({ ...base, allowedActions: ["submit"] }, 1, options),
    ).toBe(false);
    expect(
      onboardingEditable(
        {
          ...base,
          status: "administrator",
          step: 5,
          allowedActions: ["update"],
        },
        5,
        options,
      ),
    ).toBe(true);
    expect(
      onboardingEditable(
        {
          ...base,
          status: "import",
          step: 6,
          allowedActions: [],
        },
        6,
        options,
      ),
    ).toBe(true);
    expect(
      onboardingEditable(
        { ...base, status: "administrator", step: 6, allowedActions: [] },
        6,
        options,
      ),
    ).toBe(false);
    expect(
      onboardingEditable(
        { ...base, status: "import", step: 6, allowedActions: [] },
        6,
        { ...options, allowedActions: ["update"] },
      ),
    ).toBe(false);
    expect(
      onboardingQueryString({
        ...{
          page: 2,
          pageSize: 20,
          keyword: "",
          filters: { status: "draft" },
          deleted: false,
        },
      }),
    ).toBe("page=2&pageSize=20&status=draft");
    expect(
      onboardingStepBody(1, 4, {
        name: "测试",
        schoolCode: "1234567890",
        regionCode: "110101",
      }),
    ).toEqual({
      step: 1,
      version: 4,
      data: { name: "测试", schoolCode: "1234567890", regionCode: "110101" },
    });
  });
});
