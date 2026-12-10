import { Inject, Injectable, type OnModuleInit } from "@nestjs/common";
import { shanghaiDate } from "@smart-sport/domain";
import { ApiException } from "../../../api-response.js";
import { NumbersService } from "../../foundation/numbers/index.js";
import { TodosService } from "../../foundation/todos/index.js";
import { AgentGrantsRepository } from "../agent-grants/index.js";
import {
  AgentGrantExpiryRepository,
  type ExpiringGrantRow,
} from "./agent-grant-expiry.repository.js";

export type AgentGrantExpiryResult = {
  /** 本轮新建续期待办的授权数。 */
  renewed: number;
  /** 本轮新登记到期审计的授权数。 */
  expiredAudited: number;
  /** 单条失败计数（不中断整轮扫描）。 */
  failed: number;
};

const RENEW_PERMISSION = "school:agent-grant:update";
const RENEW_WINDOW_DAYS = 7;

/**
 * 代理商授权到期处理（T-052）：每日扫描未撤销授权 —
 * 7 天内到期者为学校建一条续期待办（待办中心处理即把到期日延至
 * 原到期日一年后或当前学年结束日的较早者），已到期者登记一次性审计；
 * 守卫对过期授权本就 404，本服务只补提醒与留痕，不改守卫口径。
 * 单条失败只计数，不中断整轮；重复跑由待办唯一索引与审计去重键兜底。
 */
@Injectable()
export class AgentGrantExpiryService implements OnModuleInit {
  constructor(
    @Inject(AgentGrantExpiryRepository)
    private readonly repository: AgentGrantExpiryRepository,
    @Inject(AgentGrantsRepository)
    private readonly grants: AgentGrantsRepository,
    @Inject(TodosService) private readonly todos: TodosService,
    @Inject(NumbersService) private readonly numbers: NumbersService,
  ) {}

  /**
   * 续期待办处理钩子：在待办事务内完成延期与审计，拒绝时不动授权。
   * 与订阅审核钩子同一模式，服务装配时注册一次。
   */
  onModuleInit() {
    this.todos.registerHandler(
      "agent_grant_renewal",
      async (tx, todo, decision, actor) => {
        // worker 场景下 TodosService 的钩子只在 HTTP 应用注册；
        // 本钩子由 createAgentGrantExpiryService 装配时手动 registerHandler。
        if (!actor.permissions.has(RENEW_PERMISSION))
          throw new ApiException(11101);
        const grant = await this.grants.byIdInTx(
          tx as Parameters<typeof this.grants.byIdInTx>[0],
          todo.refId,
        );
        if (!grant || grant.schoolId !== actor.orgId)
          throw new ApiException(90004);
        if (decision.status !== "approved") return;
        const yearEnd = await this.grants.currentYearEndInTx(
          tx as Parameters<typeof this.grants.currentYearEndInTx>[0],
        );
        if (!yearEnd)
          throw new ApiException(90001, {
            fields: { validTo: ["请先设置当前学年"] },
          });
        const extended = new Date(grant.validTo);
        extended.setFullYear(extended.getFullYear() + 1);
        const nextValidTo =
          extended.getTime() > yearEnd.getTime() ? yearEnd : extended;
        if (nextValidTo.getTime() <= grant.validTo.getTime())
          throw new ApiException(90001, {
            fields: { validTo: ["已是当前学年范围内最晚到期日，无需续期"] },
          });
        const row = await this.grants.extendValidTo(
          tx as Parameters<typeof this.grants.extendValidTo>[0],
          {
            id: grant.id,
            schoolId: grant.schoolId,
            version: grant.version,
            validTo: nextValidTo,
            actorId: actor.identityId,
          },
        );
        if (!row) throw new ApiException(90002);
        await this.repository.audit(tx, {
          userId: actor.userId,
          identityId: actor.identityId,
          orgId: actor.orgId,
          schoolId: grant.schoolId,
          action: "school.agent_grant.renew",
          targetType: "agent_school_grant",
          targetId: row.id,
          changes: {
            validTo: [grant.validTo.toISOString(), row.validTo.toISOString()],
          },
          createdAt: new Date(),
        });
      },
    );
  }

  async reconcile(): Promise<AgentGrantExpiryResult> {
    let renewed = 0;
    let expiredAudited = 0;
    let failed = 0;
    for (const grant of await this.repository.expiringWithin(
      RENEW_WINDOW_DAYS,
    )) {
      try {
        if (await this.ensureRenewalTodo(grant)) renewed += 1;
      } catch {
        failed += 1;
      }
    }
    for (const grant of await this.repository.expiredUnrevoked()) {
      try {
        if (await this.ensureExpiryAudit(grant)) expiredAudited += 1;
      } catch {
        failed += 1;
      }
    }
    return { renewed, expiredAudited, failed };
  }

  private async ensureRenewalTodo(grant: ExpiringGrantRow) {
    return this.repository.transaction(async (tx) => {
      if (await this.repository.hasPendingRenewal(tx, grant.id)) return false;
      const created = await this.repository.createTodo(tx, {
        no: await this.numbers.next("todo", tx),
        type: "agent_grant_renewal",
        title: `代理商授权即将到期：${grant.agentName}`,
        assigneeOrgId: grant.schoolId,
        requiredPermission: RENEW_PERMISSION,
        refType: "agent_school_grant",
        refId: grant.id,
        payload: {
          schoolId: grant.schoolId,
          schoolName: grant.schoolName,
          agentId: grant.agentId,
          agentName: grant.agentName,
          validTo: grant.validTo.toISOString(),
          daysLeft: this.daysLeft(grant.validTo),
        },
        createdBy: null,
        updatedBy: null,
      });
      if (!created) return false;
      await this.repository.audit(tx, {
        identityId: null,
        schoolId: grant.schoolId,
        action: "agentGrant.renewal_todo_created",
        targetType: "agent_school_grant",
        targetId: grant.id,
        changes: {
          agentId: grant.agentId,
          agentName: grant.agentName,
          validTo: grant.validTo.toISOString(),
          daysLeft: this.daysLeft(grant.validTo),
          todoId: created.id,
        },
        createdAt: new Date(),
      });
      return true;
    });
  }

  private async ensureExpiryAudit(grant: ExpiringGrantRow) {
    return this.repository.transaction(async (tx) => {
      if (await this.repository.hasExpiryAudit(tx, grant.id, grant.validTo))
        return false;
      await this.repository.audit(tx, {
        identityId: null,
        schoolId: grant.schoolId,
        action: "agentGrant.expired",
        targetType: "agent_school_grant",
        targetId: grant.id,
        changes: {
          agentId: grant.agentId,
          agentName: grant.agentName,
          validTo: grant.validTo.toISOString(),
        },
        createdAt: new Date(),
      });
      return true;
    });
  }

  private daysLeft(validTo: Date) {
    const today = shanghaiDate(new Date());
    return Math.round(
      (Date.parse(`${shanghaiDate(validTo)}T00:00:00Z`) -
        Date.parse(`${today}T00:00:00Z`)) /
        86400000,
    );
  }
}
