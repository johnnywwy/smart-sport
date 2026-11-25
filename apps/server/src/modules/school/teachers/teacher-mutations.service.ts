import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  type CreateTeacher,
  teacherMutationResultSchema,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { ApiException } from "../../../api-response.js";
import { MemberCredentials } from "../../../infra/crypto/member-credentials.js";
import { TenantService } from "../../../infra/tenant/index.js";
import {
  type IdentityContext,
  IdentityContextService,
} from "../../platform/identity-context/index.js";
import {
  MemberAccountService,
  MemberPolicy,
  MembersRepository,
} from "../../platform/members/index.js";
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
  ) {}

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
}
