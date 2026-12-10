import assert from "node:assert/strict";
import test from "node:test";
import {
  completeOnboardingSchema,
  onboardingDraftSchema,
  onboardingExamples,
  onboardingProfileSchema,
  onboardingSchoolSchema,
  onboardingServiceSchema,
  onboardingStatusSchema,
  onboardingStepSchema,
  submitOnboardingSchema,
} from "../dist/index.js";

test("提交与完成请求只接受版本号，拒绝额外字段", () => {
  assert.deepEqual(submitOnboardingSchema.parse({ version: 3 }), {
    version: 3,
  });
  assert.deepEqual(completeOnboardingSchema.parse({ version: 6 }), {
    version: 6,
  });
  assert.equal(
    completeOnboardingSchema.safeParse({ version: -1 }).success,
    false,
  );
  assert.equal(
    completeOnboardingSchema.safeParse({ version: 1, force: true }).success,
    false,
  );
});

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

test("学校开通事件只传学校及业务引用，不接受凭据或未指定学校的事件", async () => {
  const { outboxEventInputSchema } = await import("../dist/index.js");
  for (const topic of [
    "onboarding.provision.requested",
    "onboarding.completed",
  ]) {
    const event = {
      topic,
      schoolId: "01940000-0000-7000-8000-000000000001",
      payload: { recordId: "01940000-0000-7000-8000-000000000002", version: 1 },
    };
    assert.equal(outboxEventInputSchema.safeParse(event).success, true);
    assert.equal(
      outboxEventInputSchema.safeParse({ ...event, schoolId: null }).success,
      false,
    );
    assert.equal(
      outboxEventInputSchema.safeParse({
        ...event,
        payload: { ...event.payload, password: "must-not-be-accepted" },
      }).success,
      false,
    );
  }
});

test("合同等待审核状态与驳回原因可被草稿契约表达", () => {
  assert.equal(onboardingStatusSchema.parse("review"), "review");
  const draft = onboardingDraftSchema.parse({
    id: "01940000-0000-7000-8000-000000000001",
    version: 4,
    status: "draft",
    step: 3,
    school: onboardingExamples.school,
    profile: onboardingExamples.profile,
    service: {
      mode: "contract",
      contractNo: "测试合同",
      serviceStart: "2026-11-19",
      serviceEnd: "2027-11-18",
      apps: ["school", "org"],
      salesIdentityId: null,
    },
    schoolId: "01940000-0000-7000-8000-000000000002",
    taskId: null,
    administratorIdentityId: null,
    progress: 0,
    error: "合同编号需补正",
    createdAt: "2026-11-19T00:00:00Z",
    updatedAt: "2026-11-19T00:00:00Z",
    allowedActions: ["update", "submit"],
  });
  assert.equal(draft.error, "合同编号需补正");
  assert.equal(
    onboardingDraftSchema.safeParse({
      ...draft,
      error: "x".repeat(501),
    }).success,
    false,
  );
});
