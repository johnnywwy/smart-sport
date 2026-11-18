import assert from "node:assert/strict";
import test from "node:test";
import {
  onboardingExamples,
  onboardingProfileSchema,
  onboardingSchoolSchema,
  onboardingServiceSchema,
  onboardingStepSchema,
  submitOnboardingSchema,
} from "../dist/index.js";

test("学校开通每步复用共享校验，拒绝错误学制和额外系统字段", () => {
  assert.deepEqual(
    onboardingSchoolSchema.parse(onboardingExamples.school),
    onboardingExamples.school,
  );
  assert.deepEqual(
    onboardingProfileSchema.parse(onboardingExamples.profile),
    onboardingExamples.profile,
  );
  assert.deepEqual(
    onboardingServiceSchema.parse(onboardingExamples.service),
    onboardingExamples.service,
  );
  for (const data of [
    { ...onboardingExamples.profile, stageYears: { 1: 4 } },
    { ...onboardingExamples.profile, stages: [1, 1] },
  ])
    assert.equal(onboardingProfileSchema.safeParse(data).success, false);
  assert.equal(
    onboardingSchoolSchema.safeParse({
      ...onboardingExamples.school,
      schoolId: "x",
    }).success,
    false,
  );
  assert.equal(
    onboardingStepSchema.safeParse({ step: 1, data: onboardingExamples.school })
      .success,
    false,
  );
  assert.equal(
    submitOnboardingSchema.safeParse({ version: -1 }).success,
    false,
  );
});
test("服务申请不接受重复应用或倒置日期，也不能伪造免费服务期", () => {
  for (const data of [
    { ...onboardingExamples.service, apps: ["school", "school"] },
    { ...onboardingExamples.service, serviceEnd: "2099-01-01" },
    {
      mode: "contract",
      apps: ["school", "org"],
      salesIdentityId: null,
      contractNo: "测试合同",
      serviceStart: "2026-11-20",
      serviceEnd: "2026-11-19",
    },
  ])
    assert.equal(onboardingServiceSchema.safeParse(data).success, false);
});
