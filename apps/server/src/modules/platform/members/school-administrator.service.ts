import { randomBytes } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import type { OnboardingAdministrator } from "@smart-sport/contracts";
import { v7 } from "uuid";
import { ApiException } from "../../../api-response.js";
import { MemberCredentials } from "../../../infra/crypto/member-credentials.js";
import type { IdentityContext } from "../identity-context/index.js";
import { AdministratorService } from "../roles/index.js";
import { MemberAccountService } from "./member-account.service.js";
import { MemberPolicy } from "./member-policy.service.js";
import {
  MembersRepository,
  type MemberTransaction,
} from "./members.repository.js";

@Injectable()
export class SchoolAdministratorService {
  constructor(
    @Inject(MembersRepository) private readonly repository: MembersRepository,
    @Inject(MemberAccountService)
    private readonly accounts: MemberAccountService,
    @Inject(MemberCredentials) private readonly credentials: MemberCredentials,
    @Inject(MemberPolicy) private readonly policy: MemberPolicy,
    @Inject(AdministratorService)
    private readonly administrators: AdministratorService,
  ) {}
  /** 向导事务先持成员锁再持权限修订屏障，与成员及模板维护保持同一锁顺序。 */
  lock(tx: MemberTransaction) {
    return this.repository.lock(tx);
  }

  /** 仅供已校验本人开通记录的向导使用；角色固定且仍受操作人权限上限约束。 */
  async initialize(
    tx: MemberTransaction,
    schoolId: string,
    input: OnboardingAdministrator["data"],
    actor: IdentityContext,
    traceId: string,
  ) {
    const managed = await this.administrators.beforeMemberChange(tx, [
      schoolId,
    ]);
    const school = await this.repository.organization(tx, schoolId, true);
    if (school?.type !== "school" || school.status !== 1)
      throw new ApiException(90004);
    if (managed.length)
      throw new ApiException(90001, {
        fields: { _request: ["学校已有管理员，请在成员管理中维护"] },
      });
    const role = (
      await this.repository.organizationRoles(tx, schoolId, ["school"])
    ).find(
      (r) =>
        r.kind === "preset" && r.orgId === null && r.code === "school-admin",
    );
    if (!role || !(await this.policy.administratorRoles(tx, [role.id])))
      throw new ApiException(90001, {
        fields: { _request: ["学校管理员模板不可用，请先检查角色模板"] },
      });
    await this.policy.assignedRoles(tx, actor, schoolId, "school", [role.id]);
    const account = await this.resolve(tx, input, actor.identityId);
    if (account.user.status !== 1) throw new ApiException(90004);
    const identity = await this.repository.insertIdentity(tx, {
      id: v7(),
      userId: account.user.id,
      orgId: schoolId,
      type: "school",
      createdBy: actor.identityId,
      updatedBy: actor.identityId,
    });
    if (!identity) throw new ApiException(12009);
    await this.repository.replaceRoles(tx, identity.id, [role.id]);
    await this.repository.audit(tx, {
      userId: actor.userId,
      identityId: actor.identityId,
      orgId: schoolId,
      targetType: "identity",
      targetId: identity.id,
      action: "member.create",
      traceId,
      changes: {
        accountCreated: account.accountCreated,
        userId: account.user.id,
        roleIds: [role.id],
        source: "onboarding",
      },
      createdAt: new Date(),
    });
    return {
      identityId: identity.id,
      username: account.user.username,
      accountCreated: account.accountCreated,
      initialPassword: account.initialPassword,
    };
  }
  private async resolve(
    tx: MemberTransaction,
    input: OnboardingAdministrator["data"],
    actorId: string,
  ) {
    const matches = new Map<string, string>();
    for (const value of [input.account, input.email]) {
      if (!value) continue;
      for (const user of await this.repository.accountMatches(
        tx,
        value,
        this.credentials.phoneHash(value),
      ))
        matches.set(user.id, value);
    }
    // 不把命中不同账号的用户名与邮箱合并，也不更新已有账号共享资料。
    if (matches.size > 1) throw new ApiException(12008);
    const existing = matches.values().next().value;
    return this.accounts.resolve(
      tx,
      existing
        ? { mode: "existing", account: existing }
        : {
            mode: "new",
            // 手机号不作为明文用户名落库；仍可通过手机号登录。
            username: /^1[3-9]\d{9}$/.test(input.account)
              ? `school-admin-${randomBytes(6).toString("hex")}`
              : input.account,
            realName: input.realName,
            ...(/^1[3-9]\d{9}$/.test(input.account)
              ? { phone: input.account }
              : {}),
            ...(input.email ? { email: input.email } : {}),
          },
      actorId,
    );
  }
}
