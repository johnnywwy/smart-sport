import type {
  OnboardingDraft,
  OnboardingProfile,
  OnboardingSchool,
  OnboardingService,
} from "@smart-sport/contracts";
import {
  type AnyPgColumn,
  integer,
  jsonb,
  pgTable,
  text,
  uuid,
} from "drizzle-orm/pg-core";
import { commonColumns } from "../database/common-columns.js";
export function createOnboardingTable(refs: {
  organization: AnyPgColumn;
  identity: AnyPgColumn;
  task: AnyPgColumn;
}) {
  return pgTable("onboarding_drafts", {
    ...commonColumns(),
    provisionEventId: uuid("provision_event_id"),
    orgId: uuid("org_id")
      .notNull()
      .references(() => refs.organization),
    status: text("status")
      .$type<OnboardingDraft["status"]>()
      .notNull()
      .default("draft"),
    step: integer("step").notNull().default(1),
    school: jsonb("school").$type<OnboardingSchool>(),
    profile: jsonb("profile").$type<OnboardingProfile>(),
    service: jsonb("service").$type<OnboardingService>(),
    schoolId: uuid("school_id").references(() => refs.organization),
    taskId: uuid("task_id").references(() => refs.task),
    administratorIdentityId: uuid("administrator_identity_id").references(
      () => refs.identity,
    ),
    reviewError: text("review_error"),
  });
}
