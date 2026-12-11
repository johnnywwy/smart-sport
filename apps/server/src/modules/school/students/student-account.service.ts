import { randomBytes } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import {
  type ClassCalendarQuery,
  type GenerateStudentAccountsRequest,
  generateStudentAccountsResultSchema,
  type ResetStudentPasswordRequest,
  resetStudentPasswordResultSchema,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { ApiException } from "../../../api-response.js";
import { MemberCredentials } from "../../../infra/crypto/member-credentials.js";
import { PasswordHasher } from "../../../infra/crypto/password-hasher.js";
import { TenantService } from "../../../infra/tenant/index.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { syncStudentLoginInTransaction } from "../../platform/mobile/index.js";
import { SchoolDataScopeService } from "../data-scope/index.js";
import { StudentsRepository } from "./students.repository.js";

type Metadata = { traceId: string; ip: string; userAgent: string };

/**
 * 学生登录账号批量生成与单人重置（T-207）。
 *
 * 权限：批量生成与重置共用 school:student:reset-password，范围按所选学年
 * 学期解析，能生成/重置的人只能命中自己可见的学生；无功能权限 403，
 * 越界或跨校 404，不借用 view/create 的范围。
 * 批量生成只处理范围内在读且尚无账号的学生：系统用户名 stu_ 前缀
 * （不拿学号当用户名），写 users、student 身份、登录映射并回填索引，
 * 初始密码非生产 123456、生产随机且强制首次改密；明文逐人返回供发放，
 * 不进审计与日志。单人重置校验学生行乐观锁版本后换密并递增
 * tokenVersion，旧会话立即失效。
 * 独立数据源沿用两阶段缺口：本地事务拒绝跨源直写（13004），与学生写入一致。
 */
@Injectable()
export class StudentAccountService {
  constructor(
    @Inject(StudentsRepository) private readonly repository: StudentsRepository,
    @Inject(TenantService) private readonly tenants: TenantService,
    @Inject(SchoolDataScopeService)
    private readonly scopes: SchoolDataScopeService,
    @Inject(MemberCredentials) private readonly credentials: MemberCredentials,
    @Inject(PasswordHasher) private readonly hasher: PasswordHasher,
  ) {}

  private usernameFor(): string {
    return `stu_${randomBytes(9).toString("hex")}`;
  }

  async generateAccounts(
    schoolId: string,
    calendar: ClassCalendarQuery,
    input: GenerateStudentAccountsRequest,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    return this.repository.transaction(async (tx) => {
      await this.repository.lock(tx, schoolId);
      const scope = await this.scopes.resolve(
        actor.identityId,
        "school:student:reset-password",
        schoolId,
        calendar,
      );
      const school = await this.tenants.forSchoolTransaction(
        tx,
        scope.schoolId,
      );
      if (!this.repository.isLocal(school)) throw new ApiException(13004);
      const classId = input.classId?.toLowerCase();
      const candidates = await this.repository.listAccountCandidates(
        school,
        scope,
        classId,
      );
      const pending = candidates.filter((c) => !c.accountUserId);
      const generated: {
        studentId: string;
        studentNo: string;
        name: string;
        username: string;
        initialPassword: string;
      }[] = [];
      for (const candidate of pending) {
        const indexRow = await this.repository.lockIndexById(
          tx,
          candidate.studentIndexId,
        );
        if (!indexRow || indexRow.userId) continue;
        let created: Awaited<
          ReturnType<StudentsRepository["insertStudentAccount"]>
        >;
        let username = this.usernameFor();
        let initialPassword = this.credentials.initialPassword();
        for (let attempt = 0; attempt < 3; attempt++) {
          initialPassword = this.credentials.initialPassword();
          if (initialPassword !== username) break;
        }
        const passwordHash = await this.hasher.hash(initialPassword);
        const userId = v7();
        created = await this.repository.insertStudentAccount(tx, {
          id: userId,
          username,
          realName: candidate.name,
          passwordHash,
          mustChangePassword: true,
          createdBy: actor.userId,
          updatedBy: actor.userId,
        });
        if (!created) {
          // 用户名极低概率冲突：换名重试一次仍失败则整批失败回滚。
          username = this.usernameFor();
          created = await this.repository.insertStudentAccount(tx, {
            id: userId,
            username,
            realName: candidate.name,
            passwordHash,
            mustChangePassword: true,
            createdBy: actor.userId,
            updatedBy: actor.userId,
          });
          if (!created) throw new ApiException(90500);
        }
        const studentIdentityId = v7();
        await this.repository.insertStudentIdentity(tx, {
          id: studentIdentityId,
          userId,
          orgId: scope.schoolId,
          type: "student",
          createdBy: actor.userId,
          updatedBy: actor.userId,
        });
        const studentRoleId = await this.repository.findPresetRoleId(
          tx,
          "student",
        );
        if (studentRoleId)
          await this.repository.assignPresetRole(
            tx as never,
            studentIdentityId,
            studentRoleId,
          );
        await this.repository.backfillIndexUser(
          tx,
          candidate.studentIndexId,
          userId,
          actor.userId,
        );
        await syncStudentLoginInTransaction(tx as never, {
          studentIndexId: candidate.studentIndexId,
          schoolId: scope.schoolId,
          studentNo: candidate.studentNo,
          userId,
          actorId: actor.userId,
        });
        generated.push({
          studentId: candidate.id,
          studentNo: candidate.studentNo,
          name: candidate.name,
          username,
          initialPassword,
        });
      }
      if (generated.length) {
        await this.repository.audit(tx, {
          orgId: scope.schoolId,
          schoolId: scope.schoolId,
          userId: actor.userId,
          identityId: actor.identityId,
          action: "student.account.generate",
          targetType: "school",
          targetId: scope.schoolId,
          changes: { count: generated.length },
          ...metadata,
          createdAt: new Date(),
        });
      }
      return generateStudentAccountsResultSchema.parse({
        generated,
        pendingCount: Math.max(0, pending.length - generated.length),
      });
    });
  }

  async resetPassword(
    schoolId: string,
    id: string,
    calendar: ClassCalendarQuery,
    input: ResetStudentPasswordRequest,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    const targetId = id.toLowerCase();
    return this.repository.transaction(async (tx) => {
      await this.repository.lock(tx, schoolId);
      const scope = await this.scopes.resolve(
        actor.identityId,
        "school:student:reset-password",
        schoolId,
        calendar,
      );
      const school = await this.tenants.forSchoolTransaction(
        tx,
        scope.schoolId,
      );
      if (!this.repository.isLocal(school)) throw new ApiException(13004);
      const student = await this.repository.lockTarget(
        tx,
        school,
        scope,
        targetId,
      );
      if (!student) throw new ApiException(90004);
      if (student.version !== input.version) throw new ApiException(90002);
      const indexRow = await this.repository.lockIndexById(
        tx,
        student.studentIndexId,
      );
      if (!indexRow?.userId) throw new ApiException(90004);
      const account = await this.repository.findAccount(tx, indexRow.userId);
      if (!account) throw new ApiException(90004);
      const initialPassword = this.credentials.initialPassword();
      const passwordHash = await this.hasher.hash(initialPassword);
      const updated = await this.repository.resetAccountPassword(
        tx,
        indexRow.userId,
        passwordHash,
        actor.userId,
      );
      if (!updated) throw new ApiException(90004);
      await this.repository.audit(tx, {
        orgId: scope.schoolId,
        schoolId: scope.schoolId,
        userId: actor.userId,
        identityId: actor.identityId,
        action: "student.password.reset",
        targetType: "student",
        targetId: student.id,
        changes: { studentNo: student.studentNo },
        ...metadata,
        createdAt: new Date(),
      });
      return resetStudentPasswordResultSchema.parse({
        studentId: student.id,
        username: account.username,
        initialPassword,
      });
    });
  }
}
