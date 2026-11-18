import { onboardingDraftSchema } from "@smart-sport/contracts";
import type { OnboardingRow } from "./onboarding.repository.js";
export function onboardingResponse(row: OnboardingRow, writable: boolean) {
  return onboardingDraftSchema.parse({
    id: row.id,
    version: row.version,
    status: row.status,
    step: row.step,
    school: row.school,
    profile: row.profile,
    service: row.service,
    schoolId: row.schoolId,
    taskId: row.taskId,
    administratorIdentityId: row.administratorIdentityId,
    progress: 0,
    error: null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    allowedActions: writable && row.status === "draft" ? ["update"] : [],
  });
}
