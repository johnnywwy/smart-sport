import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  type AssignmentListQuery,
  assignmentListSchema,
  type ClassCalendarQuery,
  type TeacherListQuery,
  teacherListSchema,
} from "@smart-sport/contracts";
import { calculateGrade, type SchoolStage } from "@smart-sport/domain";
import { ApiException } from "../../../api-response.js";
import { MemberCredentials } from "../../../infra/crypto/member-credentials.js";
import { TenantService } from "../../../infra/tenant/index.js";
import {
  type IdentityContext,
  IdentityContextService,
} from "../../platform/identity-context/index.js";
import { ParamsService } from "../../platform/params/index.js";
import { SchoolDataScopeService } from "../data-scope/index.js";
import { TeacherMutationsService } from "./teacher-mutations.service.js";
import { TeachersRepository } from "./teachers.repository.js";

@Injectable()
export class TeachersService {
  constructor(
    @Inject(TeachersRepository) private readonly repository: TeachersRepository,
    @Inject(TeacherMutationsService)
    private readonly mutations: TeacherMutationsService,
    @Inject(TenantService) private readonly tenants: TenantService,
    @Inject(SchoolDataScopeService)
    private readonly scopes: SchoolDataScopeService,
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService,
    @Inject(MemberCredentials) private readonly credentials: MemberCredentials,
    @Inject(ParamsService) private readonly params: ParamsService,
  ) {}
  async read(
    schoolId: string,
    id: string,
    query: ClassCalendarQuery,
    actor: IdentityContext,
  ) {
    const result = await this.teachers(
      schoolId,
      { ...query, page: 1, pageSize: 1 },
      actor,
      id,
    );
    const row = result.items[0];
    if (!row) throw new ApiException(90004);
    return row;
  }
  /** 不额外绑定班级/档案查看权限；按实际动作范围计算 update/delete。 */
  teachers(
    schoolId: string,
    query: TeacherListQuery,
    actor: IdentityContext,
    id?: string,
  ) {
    return this.withScope(schoolId, query, actor, async (school, scope) => {
      const deletedAfter = query.deleted
        ? new Date(
            Date.now() -
              (await this.params.get("recycle.retention_days")) * 86400000,
          )
        : undefined;
      const result = await this.repository.teachers(
        school,
        scope,
        query,
        id?.toLowerCase(),
        deletedAfter,
      );
      const ids = result.items.map((row) => row.id);
      const actions = new Map<string, Set<string>>();
      if (ids.length && this.mutations.supports(school))
        for (const action of (query.deleted
          ? ["delete"]
          : ["update", "delete"]) as readonly ("update" | "delete")[]) {
          try {
            const actionScope = await this.scopes.resolve(
              actor.identityId,
              `school:teacher:${action}`,
              schoolId,
              query,
            );
            actions.set(
              action,
              await this.repository.allowedTeachers(
                school,
                actionScope,
                ids,
                deletedAfter,
              ),
            );
          } catch (error) {
            if (
              !(error instanceof ApiException) ||
              ![11101, 90004, 13001, 13002, 13003].includes(error.code)
            )
              throw error;
          }
        }
      return teacherListSchema.parse({
        ...result,
        page: query.page,
        pageSize: query.pageSize,
        items: result.items.map(({ phoneEnc, ...row }) => ({
          ...row,
          phone: this.credentials.maskedPhone(phoneEnc),
          allowedActions: (query.deleted
            ? actions.get("delete")?.has(row.id)
              ? ["restore"]
              : []
            : ["update", "delete"].filter((action) =>
                actions.get(action)?.has(row.id),
              )) as ("update" | "delete" | "restore")[],
        })),
      });
    });
  }

  /**
   * 供导出框架按当前筛选条件抓取全部可见教师；只有调用方已核验敏感权限且显式申请时
   * 才解密手机号，否则一律返回脱敏值。
   */
  exportRows(
    schoolId: string,
    query: TeacherListQuery,
    actor: IdentityContext,
    includeSensitive: boolean,
  ) {
    return this.withScope(schoolId, query, actor, async (school, scope) => {
      const rows: { name: string; gender: 1 | 2; phone: string | null }[] = [];
      for (let page = 1; ; page += 1) {
        const result = await this.repository.teachers(school, scope, {
          ...query,
          page,
          pageSize: 100,
        });
        for (const row of result.items)
          rows.push({
            name: row.name,
            gender: row.gender as 1 | 2,
            phone: includeSensitive
              ? this.credentials.decryptPhone(row.phoneEnc)
              : this.credentials.maskedPhone(row.phoneEnc),
          });
        if (result.items.length === 0 || rows.length >= result.total) break;
      }
      return rows;
    });
  }

  assignments(
    schoolId: string,
    query: AssignmentListQuery,
    actor: IdentityContext,
  ) {
    return this.withScope(schoolId, query, actor, async (school, scope) => {
      if (query.teacherId) {
        const teacher = await this.repository.teachers(
          school,
          scope,
          { ...query, page: 1, pageSize: 1 },
          query.teacherId.toLowerCase(),
        );
        if (!teacher.items.length) throw new ApiException(90004);
      }
      const result = await this.repository.assignments(school, scope, query);
      return assignmentListSchema.parse({
        ...result,
        page: query.page,
        pageSize: query.pageSize,
        items: result.items.map(
          ({ stage, entryYear, classNo, adminName, teachingName, ...row }) => {
            let className = teachingName;
            if (row.classKind === "admin") {
              const years = scope.stageYears[String(stage)];
              if (!stage || !entryYear || !classNo || !years)
                throw new ApiException(90004);
              className =
                adminName ||
                `${
                  calculateGrade({
                    stage: stage as SchoolStage,
                    years,
                    enrollmentYear: entryYear,
                    academicStartYear: scope.academicStartYear,
                  }).name
                }(${classNo})班`;
            }
            return { ...row, className, allowedActions: [] };
          },
        ),
      });
    });
  }
  private async withScope<T>(
    schoolId: string,
    query: ClassCalendarQuery,
    actor: IdentityContext,
    run: (
      school: Awaited<ReturnType<TenantService["forSchool"]>>,
      scope: Awaited<ReturnType<SchoolDataScopeService["resolve"]>>,
    ) => Promise<T>,
  ): Promise<T> {
    for (let attempt = 0; attempt < 3; attempt++) {
      const { context: fresh, revision } = await this.contexts.loadSnapshot(
        actor.identityId,
        actor.client,
      );
      if (
        fresh.userId !== actor.userId ||
        fresh.tokenVersion !== actor.tokenVersion
      )
        throw new ApiException(10005);
      try {
        const scope = await this.scopes.resolve(
          actor.identityId,
          "school:teacher:view",
          schoolId,
          query,
        );
        const school = await this.tenants.forSchool(scope.schoolId);
        const result = await run(school, scope);
        if (await this.contexts.isCurrent(revision)) return result;
      } catch (error) {
        if (await this.contexts.isCurrent(revision)) throw error;
      }
    }
    throw new ServiceUnavailableException("教师访问权限正在变更，请重试");
  }
}
