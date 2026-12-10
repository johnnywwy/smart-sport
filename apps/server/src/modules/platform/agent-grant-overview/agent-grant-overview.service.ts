import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  type AgentGrantOverview,
  type AgentGrantOverviewOptions,
  type AgentGrantOverviewQuery,
  type AgentGrantStatus,
  agentGrantOverviewListSchema,
  agentGrantOverviewOptionsSchema,
  agentGrantOverviewSchema,
  type ExportRequest,
  type ExportResult,
  exportResultSchema,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { ApiException } from "../../../api-response.js";
import { ExportsRepository } from "../../foundation/exports/exports.repository.js";
import { OutboxService } from "../../foundation/outbox/index.js";
import { TasksService } from "../../foundation/tasks/index.js";
import {
  type IdentityContext,
  IdentityContextService,
} from "../identity-context/index.js";
import { ScopeService } from "../scope/index.js";
import { AgentGrantOverviewRepository } from "./agent-grant-overview.repository.js";

const VIEW = "platform:grant:view" as const;

/**
 * 平台代理商授权总览：公司身份按 platform:grant:view 的真实范围只读查看各校授权。
 * 增改收回仍由学校侧接口负责；导出动作单独判断，未接入导出任务前不渲染入口。
 */
@Injectable()
export class AgentGrantOverviewService {
  constructor(
    @Inject(AgentGrantOverviewRepository)
    private readonly repository: AgentGrantOverviewRepository,
    @Inject(ScopeService) private readonly scopes: ScopeService,
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService,
    @Inject(TasksService) private readonly tasks: TasksService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
    @Inject(ExportsRepository) private readonly exports: ExportsRepository,
  ) {}

  list(actor: IdentityContext, query: AgentGrantOverviewQuery) {
    return this.stable(actor, async (fresh) => {
      this.platform(fresh);
      const scope = await this.scopes.resolve(fresh.identityId, VIEW);
      const { items, total } = await this.repository.list(scope, query);
      const now = new Date();
      return agentGrantOverviewListSchema.parse({
        items: items.map((item) =>
          toOverview(item.grant, item.schoolName, item.agentName, now),
        ),
        total,
        page: query.page,
        pageSize: query.pageSize,
      });
    });
  }

  /**
   * 平台导出只登记任务与导出请求；取数与生成由 worker 按同一查询条件完成。
   * 必须同时具备 view 与 export：只有 export 没有 view 时没有可见范围，
   * 只有 view 没有 export 时由 options 的 canExport=false 在前端隐藏入口，
   * 服务端仍逐项拒绝，不能从查看范围推断导出动作。
   */
  async createExport(
    actor: IdentityContext,
    input: Extract<ExportRequest, { feature: "agent-grant-overview" }>,
  ): Promise<ExportResult> {
    this.platform(actor);
    if (!actor.permissions.has("platform:grant:export"))
      throw new ApiException(11101);
    return this.exports.transaction(async (tx) => {
      const task = await this.tasks.create(
        actor,
        { type: "export", schoolId: null },
        tx,
      );
      const request = await this.exports.createRequest(tx, {
        id: v7(),
        taskId: task.id,
        identityId: actor.identityId,
        orgId: actor.orgId,
        schoolId: null,
        feature: "agent-grant-overview",
        includeSensitive: false,
        payload: input as unknown as Record<string, unknown>,
        status: "queued",
        rowCount: 0,
        createdBy: actor.identityId,
        updatedBy: actor.identityId,
      });
      await this.outbox.append(
        tx,
        {
          topic: "export.create.requested",
          schoolId: null,
          payload: { recordId: request.id, version: request.version },
        },
        actor.identityId,
      );
      return exportResultSchema.parse({ task });
    });
  }

  /**
   * worker 取数入口：按导出请求时的身份重新加载快照并复核 view 范围，
   * 支持导出请求体中的 keyword、status、agentId、schoolId 筛选。
   * 不复用请求线程的内存范围，权限被收回后 worker 侧同样拒绝。
   */
  async exportRows(
    actor: IdentityContext,
    query: AgentGrantOverviewQuery,
  ): Promise<AgentGrantOverview[]> {
    return this.stable(actor, async (fresh) => {
      this.platform(fresh);
      const scope = await this.scopes.resolve(
        fresh.identityId,
        "platform:grant:view" as const,
      );
      const items = await this.repository.exportList(scope, query);
      const now = new Date();
      return items.map((item) =>
        toOverview(item.grant, item.schoolName, item.agentName, now),
      );
    });
  }

  options(actor: IdentityContext): AgentGrantOverviewOptions {
    this.platform(actor);
    return agentGrantOverviewOptionsSchema.parse({
      canExport: actor.permissions.has("platform:grant:export"),
    });
  }

  private platform(actor: IdentityContext) {
    if (actor.identityType !== "company" || !actor.permissions.has(VIEW))
      throw new ApiException(11101);
  }

  /** 范围计算期间身份快照变化时重算，最多三轮后明确失败，不返回旧范围数据。 */
  private async stable<T>(
    actor: IdentityContext,
    read: (fresh: IdentityContext) => Promise<T>,
  ) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const { context, revision } = await this.contexts.loadSnapshot(
        actor.identityId,
        actor.client,
      );
      try {
        const result = await read(context);
        if (await this.contexts.isCurrent(revision)) return result;
      } catch (error) {
        if (await this.contexts.isCurrent(revision)) throw error;
      }
    }
    throw new ServiceUnavailableException("数据范围正在变更，请重试");
  }
}

function statusOf(
  row: {
    revokedAt: Date | null;
    validFrom: Date;
    validTo: Date;
  },
  now: Date,
): AgentGrantStatus {
  if (row.revokedAt) return "revoked";
  if (
    row.validTo.getTime() <= now.getTime() ||
    row.validFrom.getTime() > now.getTime()
  )
    return "expired";
  return "active";
}

function toOverview(
  row: {
    id: string;
    schoolId: string;
    agentId: string;
    permissions: string[];
    validFrom: Date;
    validTo: Date;
    revokedAt: Date | null;
    revokeReason: string | null;
    version: number;
  },
  schoolName: string,
  agentName: string,
  now: Date,
): AgentGrantOverview {
  return agentGrantOverviewSchema.parse({
    id: row.id,
    schoolId: row.schoolId,
    schoolName,
    agentId: row.agentId,
    agentName,
    permissions: row.permissions,
    validFrom: row.validFrom.toISOString(),
    validTo: row.validTo.toISOString(),
    status: statusOf(row, now),
    revokeReason: row.revokeReason,
    version: row.version,
    // 总览只读：不从查看权限推断任何写动作。
    allowedActions: [],
  });
}
