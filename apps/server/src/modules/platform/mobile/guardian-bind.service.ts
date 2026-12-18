import { createHash, randomInt } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import type { BindChildRequest, GuardianChild } from "@smart-sport/contracts";
import { and, eq, isNull } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { v7 } from "uuid";
import { ApiException } from "../../../api-response.js";
import { DRIZZLE } from "../../../database/registry.js";
import { auditWriter } from "../../../infra/audit/audit-writer.js";
import { TenantService } from "../../../infra/tenant/index.js";
import {
  identities,
  identityRoles,
  organizations,
  roles,
} from "../../../schema/public.js";
import { studentIndex } from "../../../schema/student-index.js";
import { BindCodesRepository } from "./bind-codes.repository.js";
import { GuardianBindFailureStore } from "./guardian-bind-failure.store.js";
import { GuardianLinksRepository } from "./guardian-links.repository.js";
import { MobileLoginRepository } from "./mobile-login.repository.js";
import { SchoolSearchRepository } from "./school-search.repository.js";

const CODE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_GUARDIANS = 4;

function hashCode(code: string) {
  return createHash("sha256").update(code).digest("hex");
}

type Metadata = { traceId: string; ip: string; userAgent: string };

/**
 * 家长绑定服务（T-206）。
 *
 * 绑定码由学生本人签发/刷新（6 位数字、7 天、刷新旧码作废），明文只返回一次。
 * 绑定校验：学校可用 → 映射定位学生索引 → 学校库现查姓名精确一致 →
 * 绑定码哈希一致且未过期；任一失败统一 10010 并按学校+学号计数，5 次锁定 30 分钟。
 * 通过后同事务建监护关系、确保该校 parent 身份存在、写审计。
 * 关系挂学生索引，转学后自动跟随，parent 身份按孩子当前学校计算（列表现算）。
 */
@Injectable()
export class GuardianBindService {
  constructor(
    @Inject(BindCodesRepository) private readonly codes: BindCodesRepository,
    @Inject(GuardianLinksRepository)
    private readonly links: GuardianLinksRepository,
    @Inject(MobileLoginRepository)
    private readonly logins: MobileLoginRepository,
    @Inject(SchoolSearchRepository)
    private readonly schools: SchoolSearchRepository,
    @Inject(GuardianBindFailureStore)
    private readonly failures: GuardianBindFailureStore,
    @Inject(TenantService) private readonly tenants: TenantService,
    @Inject(DRIZZLE) private readonly db: NodePgDatabase,
  ) {}

  /**
   * 学生查看绑定码：明文只存哈希不可恢复，故查看与刷新统一为签发新码（旧码作废）。
   * 前端进入绑定码页即调用本接口，离开后码仍在 7 天内有效，不靠明文缓存冒充同一码。
   */
  async viewBindCode(studentUserId: string) {
    const mapping = await this.logins.findByUser(studentUserId);
    if (!mapping) throw new ApiException(10010);
    return this.issueCode(studentUserId, mapping.studentIndexId);
  }

  /** 学生刷新绑定码：旧码立即作废，签发新 6 位码，7 天有效。 */
  async refreshBindCode(studentUserId: string) {
    const mapping = await this.logins.findByUser(studentUserId);
    if (!mapping) throw new ApiException(10010);
    return this.issueCode(studentUserId, mapping.studentIndexId);
  }

  private async issueCode(studentUserId: string, studentIndexId: string) {
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    const expiresAt = new Date(Date.now() + CODE_TTL_MS);
    await this.codes.transaction(async (tx) => {
      await this.codes.replaceActive(
        tx,
        studentIndexId,
        hashCode(code),
        expiresAt,
        studentUserId,
      );
    });
    return { code, expiresAt: expiresAt.toISOString() };
  }

  /** 家长绑定孩子：校验全部通过后同事务建关系并确保 parent 身份。 */
  async bindChild(
    parentUserId: string,
    input: BindChildRequest,
    metadata: Metadata,
  ): Promise<GuardianChild> {
    const schoolId = input.schoolId.toLowerCase();
    const studentNo = input.studentNo.trim();
    if (await this.failures.isLocked(schoolId, studentNo))
      throw new ApiException(10013);
    const serving = await this.schools.findServingSchool(schoolId);
    const mapping = serving
      ? await this.logins.findBySchoolAndNo(schoolId, studentNo)
      : null;
    if (!mapping) {
      await this.failures.recordFailure(schoolId, studentNo);
      throw new ApiException(10010);
    }
    const studentIndexId = mapping.studentIndexId;
    const school = await this.tenants.forSchool(schoolId).catch(() => null);
    if (!school) {
      await this.failures.recordFailure(schoolId, studentNo);
      throw new ApiException(10010);
    }
    const [student] = await school.db
      .select({
        id: school.t.students.id,
        name: school.t.students.name,
        studentNo: school.t.students.studentNo,
        deletedAt: school.t.students.deletedAt,
      })
      .from(school.t.students)
      .where(
        and(
          eq(school.t.students.studentIndexId, studentIndexId),
          eq(school.t.students.studentNo, studentNo),
        ),
      )
      .limit(1);
    if (
      !student ||
      student.deletedAt ||
      student.name !== input.studentName.trim()
    ) {
      await this.failures.recordFailure(schoolId, studentNo);
      throw new ApiException(10010);
    }
    const now = new Date();
    const bound = await this.codes.transaction(async (tx) => {
      // 先锁学生索引行再计数：不同家长并发绑定同一孩子时串行化，上限 4 位不被突破。
      await this.links.lockStudentIndex(tx, studentIndexId);
      const codeRow = await this.codes.lockActive(tx, studentIndexId);
      if (
        !codeRow ||
        codeRow.codeHash !== hashCode(input.code) ||
        codeRow.expiresAt <= now
      ) {
        return null;
      }
      const existing = await this.links.lockRelation(
        tx,
        parentUserId,
        studentIndexId,
      );
      if (existing && !existing.revokedAt) return { duplicate: true as const };
      const activeCount = await this.links.countActiveInTransaction(
        tx,
        studentIndexId,
      );
      if (activeCount >= MAX_GUARDIANS) return { full: true as const };
      let link:
        | Awaited<ReturnType<GuardianLinksRepository["insertLink"]>>
        | null
        | undefined;
      if (existing) {
        link = await this.links.reviveLink(
          tx,
          existing.id,
          existing.version,
          input.relation,
          parentUserId,
        );
        if (!link) return { duplicate: true as const };
      } else {
        link = await this.links.insertLink(tx, {
          userId: parentUserId,
          studentIndexId,
          relation: input.relation,
          actorId: parentUserId,
        });
      }
      // 确保该校 parent 身份存在（已有只追加孩子，不重复建）。
      const [ownIdentity] = await tx
        .select({ id: identities.id })
        .from(identities)
        .where(
          and(
            eq(identities.userId, parentUserId),
            eq(identities.orgId, schoolId),
            eq(identities.type, "parent"),
            isNull(identities.deletedAt),
          ),
        )
        .limit(1)
        .for("update");
      if (!ownIdentity) {
        const parentIdentityId = v7();
        await tx.insert(identities).values({
          id: parentIdentityId,
          userId: parentUserId,
          orgId: schoolId,
          type: "parent",
          createdBy: parentUserId,
          updatedBy: parentUserId,
        });
        const [preset] = await tx
          .select({ id: roles.id })
          .from(roles)
          .where(
            and(
              eq(roles.code, "parent"),
              eq(roles.kind, "preset"),
              isNull(roles.deletedAt),
            ),
          )
          .limit(1);
        if (preset)
          await tx
            .insert(identityRoles)
            .values({ identityId: parentIdentityId, roleId: preset.id })
            .onConflictDoNothing();
      }
      await auditWriter.write(tx, {
        userId: parentUserId,
        orgId: schoolId,
        schoolId,
        action: "guardian.bind",
        targetType: "student_index",
        targetId: studentIndexId,
        changes: { relation: input.relation },
        ...metadata,
        createdAt: now,
      });
      return { link };
    });
    if (!bound) {
      await this.failures.recordFailure(schoolId, studentNo);
      throw new ApiException(10010);
    }
    if ("duplicate" in bound) throw new ApiException(10012);
    if ("full" in bound) throw new ApiException(10011);
    const link = bound.link;
    if (!link) {
      await this.failures.recordFailure(schoolId, studentNo);
      throw new ApiException(10010);
    }
    await this.failures.clear(schoolId, studentNo);
    const [org] = await this.db
      .select({ name: organizations.name })
      .from(organizations)
      .where(eq(organizations.id, schoolId))
      .limit(1);
    return {
      studentIndexId,
      studentId: student.id,
      schoolId,
      schoolName: org?.name ?? "",
      studentNo,
      studentName: student.name,
      relation: input.relation,
      status: "studying",
      boundAt: link.verifiedAt.toISOString(),
    };
  }

  /** 解绑孩子：只撤销关系写审计；parent 身份保留（孩子列表按有效关系计算，解绑后自然不显示）。 */
  async unbindChild(
    parentUserId: string,
    studentIndexId: string,
    metadata: Metadata,
  ) {
    const target = studentIndexId.toLowerCase();
    await this.links.transaction(async (tx) => {
      const relation = await this.links.lockRelation(tx, parentUserId, target);
      if (!relation || relation.revokedAt) throw new ApiException(90004);
      const revoked = await this.links.revokeLink(
        tx,
        relation.id,
        relation.version,
        parentUserId,
      );
      if (!revoked) throw new ApiException(90002);
      const [index] = await tx
        .select({ schoolId: studentIndex.schoolId })
        .from(studentIndex)
        .where(eq(studentIndex.id, target));
      await auditWriter.write(tx, {
        userId: parentUserId,
        orgId: index?.schoolId ?? null,
        schoolId: index?.schoolId ?? null,
        action: "guardian.unbind",
        targetType: "student_index",
        targetId: target,
        changes: { relation: relation.relation },
        ...metadata,
        createdAt: new Date(),
      });
    });
  }

  /** 我的孩子：按有效监护关系现算，学校与学生名实时读取，毕业保留只读。 */
  async listChildren(parentUserId: string): Promise<GuardianChild[]> {
    const links = await this.links.listActiveForUser(parentUserId);
    const items: GuardianChild[] = [];
    for (const link of links) {
      const [index] = await this.db
        .select()
        .from(studentIndex)
        .where(eq(studentIndex.id, link.studentIndexId))
        .limit(1);
      if (!index) continue;
      const school = await this.tenants
        .forSchool(index.schoolId)
        .catch(() => null);
      const [org] = await this.db
        .select({ name: organizations.name })
        .from(organizations)
        .where(eq(organizations.id, index.schoolId))
        .limit(1);
      let studentName = "";
      let studentNo = "";
      let status: GuardianChild["status"] =
        index.status === "studying" ? "studying" : index.status;
      if (school) {
        const [student] = await school.db
          .select({
            name: school.t.students.name,
            studentNo: school.t.students.studentNo,
            status: school.t.students.status,
            deletedAt: school.t.students.deletedAt,
          })
          .from(school.t.students)
          .where(eq(school.t.students.id, index.studentId))
          .limit(1);
        if (student && !student.deletedAt) {
          studentName = student.name;
          studentNo = student.studentNo;
          status =
            student.status === "studying"
              ? "studying"
              : student.status === "graduated"
                ? "graduated"
                : "transferred_out";
        }
      }
      items.push({
        studentIndexId: link.studentIndexId,
        studentId: index.studentId,
        schoolId: index.schoolId,
        schoolName: org?.name ?? "",
        studentNo,
        studentName,
        relation: link.relation,
        status,
        boundAt: link.verifiedAt.toISOString(),
      });
    }
    return items;
  }
}
