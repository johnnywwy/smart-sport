import { Inject, Injectable } from "@nestjs/common";
import {
  type SchoolAccessor,
  type SchoolAccessorList,
  type SchoolAccessorsQuery,
  type SchoolAccessRecordList,
  type SchoolAccessRecordsQuery,
  schoolAccessorListSchema,
  schoolAccessRecordListSchema,
} from "@smart-sport/contracts";
import { ApiException } from "../../../api-response.js";
import {
  type IdentityContext,
  IdentityContextService,
} from "../../platform/identity-context/index.js";
import { ScopeService } from "../../platform/scope/index.js";
import { AccessorsRepository } from "./accessors.repository.js";

const actionNames: Record<string, string> = {
  view: "查看",
  create: "新增",
  update: "修改",
  delete: "删除",
  import: "导入",
  export: "导出",
  approve: "审核",
  sensitive: "查看敏感信息",
  "reset-password": "重置密码",
  submit: "提交打卡",
  publish: "发布成绩",
};

/** 权限码转展示名；未知动作原样回退为功能名，避免把技术码直接丢给页面猜测。 */
function capabilityLabel(permission: string) {
  const [, feature, action] = permission.split(":");
  return `${feature ?? ""} · ${actionNames[action ?? ""] ?? action ?? ""}`;
}

/**
 * 谁能访问本校数据（T-196）。
 * 公司员工按「学校档案查看」权限的真实数据范围逐人命中本校，
 * 与学校守卫同口径；代理商员工按本校有效授权取权限上限。
 * 两路都只回人员与能做的事，不回范围明细与技术标识之外的信息。
 */
@Injectable()
export class AccessorsService {
  constructor(
    @Inject(AccessorsRepository)
    private readonly repository: AccessorsRepository,
    @Inject(ScopeService) private readonly scopes: ScopeService,
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService,
  ) {}

  private async requireSchool(schoolId: string) {
    if (!(await this.repository.schoolExists(schoolId)))
      throw new ApiException(90004);
  }

  private async canViewSchool(identityId: string, schoolId: string) {
    try {
      const { context } = await this.contexts.loadSnapshot(identityId);
      if (!context.permissions.has("school:profile:view")) return null;
      await this.scopes.requireSchool(
        identityId,
        "school:profile:view",
        schoolId,
      );
      return context;
    } catch {
      return null;
    }
  }

  async list(
    _actor: IdentityContext,
    schoolId: string,
    query: SchoolAccessorsQuery,
  ): Promise<SchoolAccessorList> {
    await this.requireSchool(schoolId);
    const [companyCandidates, agentRows] = await Promise.all([
      this.repository.companyCandidates(),
      this.repository.agentAccessors(schoolId),
    ]);
    const people: SchoolAccessor[] = [];
    for (const candidate of companyCandidates) {
      const context = await this.canViewSchool(candidate.identityId, schoolId);
      if (!context) continue;
      people.push({
        identityId: candidate.identityId,
        name: candidate.name,
        kind: "company",
        organizationName: candidate.organizationName,
        departmentName: candidate.departmentName,
        capabilities: [...context.permissions.keys()]
          .filter((code) => code.startsWith("school:"))
          .map(capabilityLabel)
          .sort(),
      });
    }
    for (const row of agentRows) {
      const identityId = row.identityId.toLowerCase();
      people.push({
        identityId,
        name: row.name,
        kind: "agent",
        organizationName: row.organizationName,
        departmentName: row.departmentName,
        capabilities: [...row.permissions].map(capabilityLabel).sort(),
      });
    }
    people.sort(
      (a, b) =>
        a.kind.localeCompare(b.kind) ||
        a.name.localeCompare(b.name, "zh-CN") ||
        a.identityId.localeCompare(b.identityId),
    );
    const start = (query.page - 1) * query.pageSize;
    return schoolAccessorListSchema.parse({
      items: people.slice(start, start + query.pageSize),
      total: people.length,
      page: query.page,
      pageSize: query.pageSize,
    });
  }

  async records(
    _actor: IdentityContext,
    schoolId: string,
    query: SchoolAccessRecordsQuery,
  ): Promise<SchoolAccessRecordList> {
    await this.requireSchool(schoolId);
    const { items, total } = await this.repository.accessRecords(
      schoolId,
      query,
    );
    const sensitive = await this.repository.sensitiveIds(
      items.map((item) => item.log.id.toLowerCase()),
    );
    return schoolAccessRecordListSchema.parse({
      items: items.map((item) => ({
        id: item.log.id.toLowerCase(),
        operatorName: item.operatorName,
        identityType:
          item.identityType === "company" ||
          item.identityType === "bureau" ||
          item.identityType === "agent"
            ? item.identityType
            : null,
        organizationName: item.organizationName,
        action: item.log.action,
        sensitiveViewed: sensitive.has(item.log.id.toLowerCase()),
        createdAt: item.log.createdAt.toISOString(),
      })),
      total,
      page: query.page,
      pageSize: query.pageSize,
    });
  }
}
