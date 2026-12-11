import { z } from "zod";
import {
  dateSchema,
  idSchema,
  paginatedSchema,
  paginationQuerySchema,
  timestampSchema,
  versionSchema,
} from "./common.js";
import { schoolStageConfigurationSchema } from "./school-profiles.js";

export const onboardingSchoolSchema = z.strictObject({
  name: z.string().trim().min(2).max(128),
  schoolCode: z.string().regex(/^\d{10}$/, "学校标识码必须为10位数字"),
  regionCode: z.string().regex(/^\d{6}$/),
});
export const onboardingProfileSchema = schoolStageConfigurationSchema.extend({
  nature: z.enum(["公办", "民办"]),
});
export const onboardingServiceSchema = z
  .discriminatedUnion("mode", [
    z.strictObject({
      mode: z.literal("trial"),
      apps: z
        .array(z.enum(["school", "org"]))
        .min(2)
        .max(2),
      salesIdentityId: idSchema.nullable(),
    }),
    z.strictObject({
      mode: z.literal("contract"),
      contractNo: z.string().trim().min(1).max(128),
      serviceStart: dateSchema,
      serviceEnd: dateSchema,
      apps: z
        .array(z.enum(["school", "org"]))
        .min(2)
        .max(2),
      salesIdentityId: idSchema.nullable(),
    }),
  ])
  .superRefine((value, ctx) => {
    if (new Set(value.apps).size !== value.apps.length)
      ctx.addIssue({
        code: "custom",
        path: ["apps"],
        message: "开通应用不能重复",
      });
    if (value.mode === "contract" && value.serviceEnd < value.serviceStart)
      ctx.addIssue({
        code: "custom",
        path: ["serviceEnd"],
        message: "结束日期不能早于开始日期",
      });
  });
export const onboardingStatusSchema = z.enum([
  "draft",
  "review",
  "queued",
  "provisioning",
  "provision_failed",
  "administrator",
  "import",
  "completed",
]);
export const onboardingParamsSchema = z.strictObject({ id: idSchema });
export const createOnboardingSchema = z.strictObject({});
export const onboardingStepSchema = z.discriminatedUnion("step", [
  z.strictObject({
    step: z.literal(1),
    version: versionSchema,
    data: onboardingSchoolSchema,
  }),
  z.strictObject({
    step: z.literal(2),
    version: versionSchema,
    data: onboardingProfileSchema,
  }),
  z.strictObject({
    step: z.literal(3),
    version: versionSchema,
    data: onboardingServiceSchema,
  }),
]);
export const submitOnboardingSchema = z.strictObject({
  version: versionSchema,
});
export const completeOnboardingSchema = z.strictObject({
  version: versionSchema,
});
export const onboardingListQuerySchema = paginationQuerySchema
  .extend({ status: onboardingStatusSchema.optional() })
  .strict();
export const onboardingDraftSchema = z.strictObject({
  id: idSchema,
  version: versionSchema,
  status: onboardingStatusSchema,
  step: z.int().min(1).max(6),
  school: onboardingSchoolSchema.nullable(),
  profile: onboardingProfileSchema.nullable(),
  service: onboardingServiceSchema.nullable(),
  schoolId: idSchema.nullable(),
  taskId: idSchema.nullable(),
  administratorIdentityId: idSchema.nullable(),
  progress: z.int().min(0).max(100),
  error: z
    .union([
      z.literal("学校库开通失败，可重试而不必重新填写资料"),
      z.string().trim().min(1).max(500),
    ])
    .nullable(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  allowedActions: z.array(z.enum(["update", "submit", "retry"])),
});
export const onboardingListSchema = paginatedSchema(onboardingDraftSchema);
export const onboardingExamples = {
  school: { name: "示例小学", schoolCode: "1234567890", regionCode: "110101" },
  profile: { stages: [1], stageYears: { "1": 6 }, nature: "公办" },
  service: { mode: "trial", apps: ["school", "org"], salesIdentityId: null },
} as const;
export type OnboardingSchool = z.infer<typeof onboardingSchoolSchema>;
export type OnboardingProfile = z.infer<typeof onboardingProfileSchema>;
export type OnboardingService = z.infer<typeof onboardingServiceSchema>;
export type OnboardingDraft = z.infer<typeof onboardingDraftSchema>;
export type OnboardingStep = z.infer<typeof onboardingStepSchema>;
export type CompleteOnboarding = z.infer<typeof completeOnboardingSchema>;
export type OnboardingListQuery = z.infer<typeof onboardingListQuerySchema>;
