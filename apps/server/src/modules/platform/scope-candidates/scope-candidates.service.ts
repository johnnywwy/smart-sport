import { Inject, Injectable } from "@nestjs/common";
import {
  type ExtraScope,
  type ScopeOption,
  type ScopeOptionsQuery,
  type ScopeType,
  schoolStageConfigurationSchema,
} from "@smart-sport/contracts";
import { calculateGrade, type SchoolStage } from "@smart-sport/domain";
import { ApiException } from "../../../api-response.js";
import { TenantService } from "../../../infra/tenant/index.js";
import {
  type CandidateDatabase,
  ScopeOptionsRepository,
} from "./scope-options.repository.js";

const types = (type: string): ScopeType[] =>
  type === "company" || type === "bureau"
    ? ["school", "region"]
    : type === "agent"
      ? ["school"]
      : [];
@Injectable()
export class ScopeCandidatesService {
  constructor(
    @Inject(ScopeOptionsRepository)
    private readonly repository: ScopeOptionsRepository,
    @Inject(TenantService) private readonly tenants: TenantService,
  ) {}
  /** 所有编辑入口共用边界与上级区划校验；权限及目标可管理性由业务服务验证。 */
  async query(db: CandidateDatabase, orgId: string, query: ScopeOptionsQuery) {
    const { org, boundary } = await this.boundary(db, orgId);
    if (org.type === "school") return this.schoolQuery(db, orgId, query);
    if (!types(org.type).includes(query.type)) throw new ApiException(12004);
    if (query.parent) {
      const parent = await this.repository.region(db, query.parent);
      if (
        !parent ||
        (boundary &&
          parent.path !== boundary &&
          !parent.path.startsWith(`${boundary}.`))
      )
        throw new ApiException(90004);
    }
    const input = {
      boundary,
      agentId: org.type === "agent" ? orgId : undefined,
      keyword: query.keyword,
      page: query.page,
      pageSize: query.pageSize,
      parent: query.parent,
      root: !query.parent && !query.keyword,
    };
    const result =
      query.type === "school"
        ? await this.repository.schoolOptions(db, input)
        : await this.repository.regionOptions(db, input);
    return {
      items: result.items.map((row) => ({
        type: query.type,
        value: row.value,
        name: row.name,
        parentValue: row.parentValue,
        available: true,
      })),
      total: result.total,
      page: query.page,
      pageSize: query.pageSize,
      allowedTypes: types(org.type),
    };
  }
  /** 失效选择保留标识且隐藏名称；写入验证时使用共享锁并拒绝失效辖区。 */
  async describe(
    db: CandidateDatabase,
    orgId: string,
    values: ExtraScope[],
    lock = false,
  ) {
    const unavailable = (): ScopeOption[] =>
      values.map((s) => ({
        ...s,
        name: "已失效的负责范围",
        available: false,
        parentValue: null,
      }));
    let config: Awaited<ReturnType<ScopeCandidatesService["boundary"]>>;
    try {
      config = await this.boundary(db, orgId, lock);
    } catch (error) {
      if (lock || !(error instanceof ApiException) || error.code !== 90004)
        throw error;
      return { scopes: unavailable(), allowedTypes: [] as ScopeType[] };
    }
    if (config.org.type === "school") {
      const school = await this.schoolConfiguration(db, orgId, lock);
      const colleges =
        school.allowedTypes.includes("college") &&
        values.some((s) => s.type === "college")
          ? await this.repository.collegeOptions(
              await this.tenants.forSchool(orgId),
              {
                ids: values
                  .filter((s) => s.type === "college")
                  .map((s) => s.value),
              },
            )
          : { items: [] };
      const available = new Map<string, ScopeOption>(
        school.grades.map((s) => [`grade:${s.value}`, s]),
      );
      for (const row of colleges.items)
        available.set(`college:${row.value}`, {
          ...row,
          type: "college",
          available: true,
        });
      return {
        scopes: unavailable().map(
          (s) => available.get(`${s.type}:${s.value}`) ?? s,
        ),
        allowedTypes: school.allowedTypes,
      };
    }
    const allowedTypes = types(config.org.type);
    if (!allowedTypes.length) return { scopes: unavailable(), allowedTypes };
    const school = await this.repository.schoolOptions(
      db,
      {
        boundary: config.boundary,
        agentId: config.org.type === "agent" ? orgId : undefined,
        ids: values.filter((s) => s.type === "school").map((s) => s.value),
      },
      lock,
    );
    const region = await this.repository.regionOptions(
      db,
      {
        boundary: config.boundary,
        ids: values.filter((s) => s.type === "region").map((s) => s.value),
      },
      lock,
    );
    const available = new Map<string, ScopeOption>();
    for (const [type, rows] of [
      ["school", school.items],
      ["region", region.items],
    ] as const)
      for (const row of rows)
        available.set(`${type}:${row.value}`, {
          type,
          value: row.value,
          name: row.name,
          parentValue: row.parentValue,
          available: true,
        });
    return {
      scopes: unavailable().map(
        (s) => available.get(`${s.type}:${s.value}`) ?? s,
      ),
      allowedTypes,
    };
  }
  private async schoolConfiguration(
    db: CandidateDatabase,
    orgId: string,
    lock = false,
  ) {
    const profile = schoolStageConfigurationSchema.safeParse(
      await this.repository.profile(db, orgId, lock),
    );
    const grades: ScopeOption[] = [];
    if (!profile.success) return { grades, allowedTypes: [] as ScopeType[] };
    for (const stage of profile.data.stages) {
      const years =
        profile.data.stageYears[
          String(stage) as keyof typeof profile.data.stageYears
        ];
      if (!years) continue;
      for (let ordinal = 1; ordinal <= years; ordinal++) {
        const grade = calculateGrade({
          stage: stage as SchoolStage,
          years,
          enrollmentYear: 2000,
          academicStartYear: 2000 + ordinal - 1,
        });
        if (grade.status === "enrolled")
          grades.push({
            type: "grade",
            value: String(grade.code),
            name: grade.name,
            available: true,
            parentValue: null,
          });
      }
    }
    return {
      grades,
      allowedTypes: [
        "grade",
        ...(profile.data.stages.includes(4) ? ["college" as const] : []),
      ] as ScopeType[],
    };
  }
  private async schoolQuery(
    db: CandidateDatabase,
    orgId: string,
    query: ScopeOptionsQuery,
  ) {
    const config = await this.schoolConfiguration(db, orgId);
    if (!config.allowedTypes.includes(query.type))
      throw new ApiException(12004);
    const matches = config.grades.filter(
      (s) => !query.keyword || s.name.includes(query.keyword),
    );
    const result =
      query.type === "college"
        ? await this.repository.collegeOptions(
            await this.tenants.forSchool(orgId),
            query,
          )
        : {
            items: matches.slice(
              (query.page - 1) * query.pageSize,
              query.page * query.pageSize,
            ),
            total: matches.length,
          };
    return {
      ...result,
      items: result.items.map((s) => ({
        ...s,
        type: query.type,
        available: true,
      })),
      page: query.page,
      pageSize: query.pageSize,
      allowedTypes: config.allowedTypes,
    };
  }
  private async boundary(db: CandidateDatabase, orgId: string, lock = false) {
    const org = await this.repository.organization(db, orgId, lock);
    if (!org) throw new ApiException(90004);
    const region =
      org.type === "bureau" && org.regionCode
        ? await this.repository.region(db, org.regionCode, lock)
        : undefined;
    if (org.type === "bureau" && !region) throw new ApiException(90004);
    return { org, boundary: region?.path };
  }
}
