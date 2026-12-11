import { Inject, Injectable } from "@nestjs/common";
import type { OnboardingListQuery } from "@smart-sport/contracts";
import { and, asc, count, desc, eq, isNull, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { DRIZZLE } from "../../../database/registry.js";
import { Repository } from "../../../database/repository.js";
import { auditWriter } from "../../../infra/audit/audit-writer.js";
import {
  type auditLogs,
  identities,
  onboardingDrafts,
  organizations,
  regions,
  schoolProfiles,
  schoolTenants,
  tasks,
  users,
} from "../../../schema/public.js";
export type OnboardingTransaction = Parameters<
  Parameters<NodePgDatabase["transaction"]>[0]
>[0];
export type OnboardingRow = typeof onboardingDrafts.$inferSelect;
export type OnboardingOwner = { identityId: string; orgId: string };
@Injectable()
export class OnboardingRepository extends Repository<typeof onboardingDrafts> {
  constructor(@Inject(DRIZZLE) protected readonly db: NodePgDatabase) {
    super(db, onboardingDrafts);
  }
  transaction<T>(run: (tx: OnboardingTransaction) => Promise<T>) {
    return this.db.transaction(run);
  }
  lockPolicy(tx: OnboardingTransaction) {
    return tx.execute(
      sql`SELECT version FROM public.identity_context_revision WHERE singleton=true FOR UPDATE`,
    );
  }
  private filter(owner: OnboardingOwner) {
    return and(
      eq(onboardingDrafts.orgId, owner.orgId),
      eq(onboardingDrafts.createdBy, owner.identityId),
      isNull(onboardingDrafts.deletedAt),
    );
  }
  async list(
    tx: OnboardingTransaction,
    owner: OnboardingOwner,
    input: OnboardingListQuery,
  ) {
    const filter = and(
      this.filter(owner),
      input.status ? eq(onboardingDrafts.status, input.status) : undefined,
    );
    const items = await tx
      .select()
      .from(onboardingDrafts)
      .where(filter)
      .orderBy(desc(onboardingDrafts.updatedAt), desc(onboardingDrafts.id))
      .limit(input.pageSize)
      .offset((input.page - 1) * input.pageSize);
    const [total] = await tx
      .select({ count: count() })
      .from(onboardingDrafts)
      .where(filter);
    return { items, total: total?.count ?? 0 };
  }
  async find(
    tx: OnboardingTransaction,
    owner: OnboardingOwner,
    id: string,
    lock = false,
  ) {
    const query = tx
      .select()
      .from(onboardingDrafts)
      .where(and(this.filter(owner), eq(onboardingDrafts.id, id)));
    return (await (lock ? query.for("update") : query))[0];
  }
  async create(
    tx: OnboardingTransaction,
    input: typeof onboardingDrafts.$inferInsert,
  ) {
    return (await tx.insert(onboardingDrafts).values(input).returning())[0];
  }
  async save(
    tx: OnboardingTransaction,
    row: OnboardingRow,
    changes: Partial<
      Pick<
        OnboardingRow,
        | "school"
        | "profile"
        | "service"
        | "step"
        | "status"
        | "schoolId"
        | "taskId"
        | "provisionEventId"
        | "administratorIdentityId"
        | "reviewError"
      >
    >,
    actorId: string,
  ) {
    return new Repository(tx, onboardingDrafts).updateWithVersion(
      {
        id: row.id,
        version: row.version,
        actorId,
        scope: and(
          eq(onboardingDrafts.orgId, row.orgId),
          eq(onboardingDrafts.createdBy, actorId),
        ) as NonNullable<ReturnType<typeof and>>,
      },
      changes,
    );
  }

  /** 订阅审核过渡按草稿 id + version 更新，不受发起人归属限制（审核人可能不同）。 */
  async saveForReview(
    tx: OnboardingTransaction,
    row: OnboardingRow,
    changes: Partial<
      Pick<
        OnboardingRow,
        "step" | "status" | "taskId" | "provisionEventId" | "reviewError"
      >
    >,
    actorId: string,
  ) {
    return new Repository(tx, onboardingDrafts).updateWithVersion(
      {
        id: row.id,
        version: row.version,
        actorId,
        scope: eq(onboardingDrafts.id, row.id),
      },
      changes,
    );
  }

  async task(tx: OnboardingTransaction, id: string | null) {
    if (!id) return undefined;
    return (
      await tx
        .select({ progress: tasks.progress, status: tasks.status })
        .from(tasks)
        .where(and(eq(tasks.id, id), isNull(tasks.deletedAt)))
    )[0];
  }
  async activeSchool(tx: OnboardingTransaction, id: string) {
    return (
      await tx
        .select({ id: organizations.id })
        .from(organizations)
        .where(
          and(
            eq(organizations.id, id),
            eq(organizations.type, "school"),
            eq(organizations.status, 1),
            isNull(organizations.deletedAt),
          ),
        )
    )[0];
  }
  async activeTenant(tx: OnboardingTransaction, schoolId: string) {
    return (
      await tx
        .select({ schoolId: schoolTenants.schoolId })
        .from(schoolTenants)
        .where(
          and(
            eq(schoolTenants.schoolId, schoolId),
            eq(schoolTenants.status, "active"),
            isNull(schoolTenants.deletedAt),
          ),
        )
    )[0];
  }
  async region(tx: OnboardingTransaction, code: string) {
    return (
      await tx
        .select({ code: regions.code })
        .from(regions)
        .where(and(eq(regions.code, code), eq(regions.status, 1)))
    )[0];
  }
  async duplicateCode(
    tx: OnboardingTransaction,
    code: string,
    excludeSchoolId?: string | null,
  ) {
    return (
      await tx
        .select({ id: schoolProfiles.schoolId })
        .from(schoolProfiles)
        .where(
          and(
            eq(schoolProfiles.schoolCode, code),
            isNull(schoolProfiles.deletedAt),
            excludeSchoolId
              ? sql`${schoolProfiles.schoolId} <> ${excludeSchoolId}::uuid`
              : undefined,
          ),
        )
    )[0];
  }
  /** 订阅审核过渡按显式关联定位草稿，不按学校反查，避免误触发其他草稿。 */
  async findByIdForReview(tx: OnboardingTransaction, id: string, lock = false) {
    const query = tx
      .select()
      .from(onboardingDrafts)
      .where(eq(onboardingDrafts.id, id));
    return (await (lock ? query.for("update") : query))[0];
  }
  salesOptions(tx: OnboardingTransaction, orgId: string) {
    return tx
      .select({ id: identities.id, name: users.realName })
      .from(identities)
      .innerJoin(users, eq(users.id, identities.userId))
      .where(
        and(
          eq(identities.orgId, orgId),
          eq(identities.type, "company"),
          eq(identities.status, 1),
          isNull(identities.deletedAt),
          eq(users.status, 1),
          isNull(users.deletedAt),
        ),
      )
      .orderBy(asc(users.realName), asc(identities.id));
  }
  async sales(tx: OnboardingTransaction, id: string, orgId: string) {
    return (
      await tx
        .select({ id: identities.id })
        .from(identities)
        .innerJoin(organizations, eq(organizations.id, identities.orgId))
        .innerJoin(users, eq(users.id, identities.userId))
        .where(
          and(
            eq(identities.id, id),
            eq(identities.orgId, orgId),
            eq(identities.type, "company"),
            eq(identities.status, 1),
            isNull(identities.deletedAt),
            eq(organizations.type, "company"),
            eq(organizations.status, 1),
            isNull(organizations.deletedAt),
            eq(users.status, 1),
            isNull(users.deletedAt),
          ),
        )
    )[0];
  }
  /** 完成开通需要通知负责销售；按身份定位其可登录账号，停用则不通知。 */
  async identityUserId(tx: OnboardingTransaction, identityId: string) {
    return (
      await tx
        .select({ id: users.id })
        .from(identities)
        .innerJoin(users, eq(users.id, identities.userId))
        .where(
          and(
            eq(identities.id, identityId),
            eq(identities.status, 1),
            isNull(identities.deletedAt),
            eq(users.status, 1),
            isNull(users.deletedAt),
          ),
        )
    )[0];
  }
  audit(tx: OnboardingTransaction, input: typeof auditLogs.$inferInsert) {
    return auditWriter.write(tx, input);
  }
}
