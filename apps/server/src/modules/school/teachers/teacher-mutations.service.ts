import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  type ClassCalendarQuery,
  type CreateTeacher,
  type DeleteTeacher,
  type RestoreTeacher,
  teacherMutationResultSchema,
  type UpdateTeacher,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { ApiException } from "../../../api-response.js";
import { MemberCredentials } from "../../../infra/crypto/member-credentials.js";
import {
  type SchoolDatabase,
  TenantService,
} from "../../../infra/tenant/index.js";
import {
  type IdentityContext,
  IdentityContextService,
} from "../../platform/identity-context/index.js";
import {
  MemberAccountService,
  MemberPolicy,
  MembersRepository,
} from "../../platform/members/index.js";
import { ParamsService } from "../../platform/params/index.js";
import { SchoolDataScopeService } from "../data-scope/index.js";
import { TeachersRepository } from "./teachers.repository.js";

type Metadata = { traceId: string; ip: string; userAgent: string };

@Injectable()
export class TeacherMutationsService {
  constructor(
    @Inject(MembersRepository)
    private readonly members: MembersRepository,
    @Inject(MemberPolicy) private readonly policy: MemberPolicy,
    @Inject(MemberAccountService)
    private readonly accounts: MemberAccountService,
    @Inject(TenantService) private readonly tenants: TenantService,
    @Inject(TeachersRepository)
    private readonly teachers: TeachersRepository,
    @Inject(MemberCredentials)
    private readonly credentials: MemberCredentials,
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService,
    @Inject(SchoolDataScopeService)
    private readonly scopes: SchoolDataScopeService,
    @Inject(ParamsService) private readonly params: ParamsService,
  ) {}

  supports(school: SchoolDatabase) {
    return this.teachers.isLocal(school);
  }

  async authorize(
    action: "update" | "delete" | "restore",
    schoolId: string,
    id: string,
    calendar: ClassCalendarQuery,
    actor: IdentityContext,
  ) {
    const permissionAction = action === "restore" ? "delete" : action;
    const scope = await this.scopes.resolve(
      actor.identityId,
      `school:teacher:${permissionAction}`,
      schoolId,
      calendar,
    );
    const school = await this.tenants.forSchool(scope.schoolId);
    if (!this.supports(school)) throw new ApiException(13004);
    const deletedAfter =
      action === "restore" ? await this.deletedBoundary() : undefined;
    const target = await this.teachers.findScoped(
      school,
      scope,
      id.toLowerCase(),
      deletedAfter,
    );
    if (!target) throw new ApiException(90004);
  }

  /** 回收站保留期截止；恢复接口直调过期行按不存在处理。 */
  private async deletedBoundary() {
    return new Date(
      Date.now() - (await this.params.get("recycle.retention_days")) * 86400000,
    );
  }

  async create(
    schoolId: string,
    input: CreateTeacher,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    const result = await this.members.transaction(async (tx) => {
      actor = await this.policy.actor(tx, actor, "school:teacher:create");
      const { target } = await this.policy.organization(
        tx,
        actor,
        schoolId,
        true,
      );
      if (target.type !== "school") throw new ApiException(90004);
      const school = await this.tenants.forSchoolTransaction(tx, schoolId);
      const role = (
        await this.members.organizationRoles(tx, schoolId, ["teacher"])
      ).find((item) => item.kind === "preset" && item.code === "teacher-pe");
      if (!role)
        throw new ServiceUnavailableException("体育教师角色模板不可用");
      await this.policy.assignedRoles(tx, actor, schoolId, "teacher", [
        role.id,
      ]);
      const accountInput =
        input.account.mode === "new"
          ? input.account
          : { mode: "existing" as const, account: input.account.account };
      const account = await this.accounts.resolve(
        tx,
        accountInput,
        actor.identityId,
      );
      const existing = await this.members.identityByUser(
        tx,
        schoolId,
        account.user.id,
        "teacher",
      );
      if (existing) throw new ApiException(12009);
      const identity = await this.members.insertIdentity(tx, {
        id: v7(),
        userId: account.user.id,
        orgId: schoolId,
        type: "teacher",
        departmentId: null,
        title: input.title,
        createdBy: actor.identityId,
        updatedBy: actor.identityId,
      });
      if (!identity) throw new ApiException(12009);
      await this.members.replaceRoles(tx, identity.id, [role.id]);
      const phone =
        input.phone ??
        (input.account.mode === "new" ? input.account.phone : undefined);
      const profile = await this.teachers.insertProfile(school, {
        id: v7(),
        identityId: identity.id,
        userId: account.user.id,
        name: input.name,
        gender: input.gender,
        phoneEnc: phone ? this.credentials.encryptPhone(phone) : null,
        phoneHash: phone ? this.credentials.phoneHash(phone) : null,
        createdBy: actor.identityId,
        updatedBy: actor.identityId,
      });
      if (!profile) throw new ApiException(12009);
      await this.members.audit(tx, {
        userId: actor.userId,
        identityId: actor.identityId,
        orgId: schoolId,
        action: "member.create",
        targetType: "teacher",
        targetId: identity.id,
        changes: {
          accountCreated: account.accountCreated,
          userId: account.user.id,
          roleIds: [role.id],
          teacherProfileId: profile.id,
        },
        ...metadata,
        createdAt: new Date(),
      });
      return teacherMutationResultSchema.parse({
        teacherId: profile.id,
        memberId: identity.id,
        accountCreated: account.accountCreated,
        initialPassword: account.initialPassword,
      });
    });
    await this.contexts.invalidate();
    return result;
  }

  async update(
    schoolId: string,
    id: string,
    calendar: ClassCalendarQuery,
    input: UpdateTeacher,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    const result = await this.members.transaction(async (tx) => {
      actor = await this.policy.actor(tx, actor, "school:teacher:update");
      const { target } = await this.policy.organization(
        tx,
        actor,
        schoolId,
        true,
      );
      if (target.type !== "school") throw new ApiException(90004);
      const school = await this.tenants.forSchoolTransaction(tx, schoolId);
      const scope = await this.scopes.resolve(
        actor.identityId,
        "school:teacher:update",
        schoolId,
        calendar,
      );
      const profile = await this.teachers.lockTarget(
        tx,
        school,
        scope,
        id.toLowerCase(),
      );
      if (!profile) throw new ApiException(90004);
      if (profile.version !== input.version) throw new ApiException(90002);
      const member = await this.members.find(
        tx,
        schoolId,
        profile.identityId,
        true,
      );
      if (!member) throw new ApiException(90004);
      const phoneUpdate =
        input.phone === undefined
          ? {}
          : input.phone === null
            ? { phoneEnc: null, phoneHash: null }
            : {
                phoneEnc: this.credentials.encryptPhone(input.phone),
                phoneHash: this.credentials.phoneHash(input.phone),
              };
      const updated = await this.teachers.updateProfile(
        tx,
        school,
        profile.id,
        input.version,
        actor.identityId,
        {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.gender !== undefined ? { gender: input.gender } : {}),
          ...phoneUpdate,
        },
      );
      if (!updated) throw new ApiException(90002);
      if (input.title !== undefined && input.title !== member.identity.title) {
        const updatedIdentity = await this.members.update(
          tx,
          member.identity,
          member.identity.version,
          actor.identityId,
          { title: input.title },
        );
        if (!updatedIdentity) throw new ApiException(90002);
      }
      await this.members.audit(tx, {
        userId: actor.userId,
        identityId: actor.identityId,
        orgId: schoolId,
        action: "teacher.update",
        targetType: "teacher",
        targetId: profile.id,
        changes: {
          before: {
            name: profile.name,
            gender: profile.gender,
            hasPhone: profile.phoneEnc !== null,
            title: member.identity.title,
          },
          after: {
            name: updated.name,
            gender: updated.gender,
            hasPhone: updated.phoneEnc !== null,
            title:
              input.title !== undefined ? input.title : member.identity.title,
          },
        },
        ...metadata,
        createdAt: new Date(),
      });
      return teacherMutationResultSchema.parse({
        teacherId: profile.id,
        memberId: profile.identityId,
        accountCreated: false,
        initialPassword: null,
      });
    });
    await this.contexts.invalidate();
    return result;
  }

  async delete(
    schoolId: string,
    id: string,
    calendar: ClassCalendarQuery,
    input: DeleteTeacher,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    const result = await this.members.transaction(async (tx) => {
      actor = await this.policy.actor(tx, actor, "school:teacher:delete");
      const { target } = await this.policy.organization(
        tx,
        actor,
        schoolId,
        true,
      );
      if (target.type !== "school") throw new ApiException(90004);
      const school = await this.tenants.forSchoolTransaction(tx, schoolId);
      const scope = await this.scopes.resolve(
        actor.identityId,
        "school:teacher:delete",
        schoolId,
        calendar,
      );
      const profile = await this.teachers.lockTarget(
        tx,
        school,
        scope,
        id.toLowerCase(),
      );
      if (!profile) throw new ApiException(90004);
      if (profile.version !== input.version) throw new ApiException(90002);
      const member = await this.members.find(
        tx,
        schoolId,
        profile.identityId,
        true,
      );
      if (!member) throw new ApiException(90004);
      const deleted = await this.teachers.softDeleteProfile(
        tx,
        school,
        profile.id,
        input.version,
        actor.identityId,
      );
      if (!deleted) throw new ApiException(90002);
      await this.members.softDelete(
        tx,
        member.identity.id,
        schoolId,
        actor.identityId,
      );
      await this.members.revokeSessions(tx, member.identity.id);
      await this.members.audit(tx, {
        userId: actor.userId,
        identityId: actor.identityId,
        orgId: schoolId,
        action: "teacher.delete",
        targetType: "teacher",
        targetId: profile.id,
        changes: {
          name: profile.name,
          memberId: profile.identityId,
        },
        ...metadata,
        createdAt: new Date(),
      });
      return teacherMutationResultSchema.parse({
        teacherId: profile.id,
        memberId: profile.identityId,
        accountCreated: false,
        initialPassword: null,
      });
    });
    await this.contexts.invalidate();
    return result;
  }

  async restore(
    schoolId: string,
    id: string,
    calendar: ClassCalendarQuery,
    input: RestoreTeacher,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    const result = await this.members.transaction(async (tx) => {
      actor = await this.policy.actor(tx, actor, "school:teacher:delete");
      const { target } = await this.policy.organization(
        tx,
        actor,
        schoolId,
        true,
      );
      if (target.type !== "school") throw new ApiException(90004);
      const school = await this.tenants.forSchoolTransaction(tx, schoolId);
      const scope = await this.scopes.resolve(
        actor.identityId,
        "school:teacher:delete",
        schoolId,
        calendar,
      );
      const deletedAfter = await this.deletedBoundary();
      const profile = await this.teachers.lockTarget(
        tx,
        school,
        scope,
        id.toLowerCase(),
        deletedAfter,
      );
      if (!profile) throw new ApiException(90004);
      if (profile.version !== input.version) throw new ApiException(90002);
      const member = await this.members.find(
        tx,
        schoolId,
        profile.identityId,
        true,
        true,
      );
      if (!member) throw new ApiException(90004);
      const restored = await this.teachers.restoreProfile(
        tx,
        school,
        scope,
        profile.id,
        input.version,
        actor.identityId,
        deletedAfter,
      );
      if (!restored) throw new ApiException(90002);
      const identity = await this.members.restoreIdentity(
        tx,
        member.identity.id,
        schoolId,
        actor.identityId,
      );
      if (!identity) throw new ApiException(90002);
      await this.members.audit(tx, {
        userId: actor.userId,
        identityId: actor.identityId,
        orgId: schoolId,
        action: "teacher.restore",
        targetType: "teacher",
        targetId: profile.id,
        changes: {
          name: profile.name,
          memberId: profile.identityId,
        },
        ...metadata,
        createdAt: new Date(),
      });
      return teacherMutationResultSchema.parse({
        teacherId: profile.id,
        memberId: profile.identityId,
        accountCreated: false,
        initialPassword: null,
      });
    });
    await this.contexts.invalidate();
    return result;
  }
}
