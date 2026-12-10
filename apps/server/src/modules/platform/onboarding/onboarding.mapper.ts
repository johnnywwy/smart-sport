import { onboardingDraftSchema, type TaskStatus } from "@smart-sport/contracts";
import type { OnboardingRow } from "./onboarding.repository.js";
export function onboardingResponse(
  row: OnboardingRow,
  permissions: ReadonlyMap<string, unknown>,
  task?: { progress: number; status: TaskStatus },
) {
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
    progress: task?.progress ?? 0,
    error:
      row.status === "provision_failed"
        ? "学校库开通失败，可重试而不必重新填写资料"
        : row.status === "draft"
          ? (row.reviewError ?? null)
          : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    allowedActions: [
      ...(permissions.has("platform:onboarding:update") &&
      row.status === "draft"
        ? ["update"]
        : []),
      ...(permissions.has("platform:onboarding:create") &&
      row.status === "draft" &&
      row.school &&
      row.profile &&
      row.service
        ? ["submit"]
        : []),
      ...(permissions.has("platform:onboarding:update") &&
      row.status === "provision_failed"
        ? ["retry"]
        : []),
    ],
  });
}
