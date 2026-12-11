import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  type ClassCalendarQuery,
  type StudentListQuery,
  studentCapabilitiesSchema,
  studentListSchema,
  studentSchema,
  studentSensitiveSchema,
} from "@smart-sport/contracts";
import { ApiException } from "../../../api-response.js";
import { MemberCredentials } from "../../../infra/crypto/member-credentials.js";
import { TenantService } from "../../../infra/tenant/index.js";
import {
  type IdentityContext,
  IdentityContextService,
} from "../../platform/identity-context/index.js";
import { ParamsService } from "../../platform/params/index.js";
import { SchoolDataScopeService } from "../data-scope/index.js";
import { StudentsRepository } from "./students.repository.js";

type Metadata = { traceId: string; ip: string; userAgent: string };
const deniedCapabilityCodes = [11101, 90004, 13001, 13002, 13003];

@Injectable()
export class StudentsService {
  constructor(
    @Inject(StudentsRepository) private readonly repository: StudentsRepository,
    @Inject(TenantService) private readonly tenants: TenantService,
    @Inject(SchoolDataScopeService)
    private readonly scopes: SchoolDataScopeService,
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService,
    @Inject(MemberCredentials) private readonly credentials: MemberCredentials,
    @Inject(ParamsService) private readonly params: ParamsService,
  ) {}

  capabilities(
    schoolId: string,
    query: ClassCalendarQuery,
    actor: IdentityContext,
  ) {
    return this.withScope(
      schoolId,
      query,
      actor,
      "school:student:view",
      async (school) => {
        let canCreate = false;
        let canImport = false;
        if (this.repository.isLocal(school)) {
          try {
            await this.scopes.resolve(
              actor.identityId,
              "school:student:create",
              schoolId,
              query,
            );
            canCreate = true;
          } catch (error) {
            if (
              !(error instanceof ApiException) ||
              !deniedCapabilityCodes.includes(error.code)
            )
              throw error;
          }
          try {
            await this.scopes.resolve(
              actor.identityId,
              "school:student:import",
              schoolId,
              query,
            );
            canImport = true;
          } catch (error) {
            if (
              !(error instanceof ApiException) ||
              !deniedCapabilityCodes.includes(error.code)
            )
              throw error;
          }
        }
        let canViewSensitive = false;
        try {
          await this.scopes.resolve(
            actor.identityId,
            "school:student:sensitive",
            schoolId,
            query,
          );
          canViewSensitive = true;
        } catch (error) {
          if (
            !(error instanceof ApiException) ||
            !deniedCapabilityCodes.includes(error.code)
          )
            throw error;
        }
        let canResetPassword = false;
        if (this.repository.isLocal(school)) {
          try {
            await this.scopes.resolve(
              actor.identityId,
              "school:student:reset-password",
              schoolId,
              query,
            );
            canResetPassword = true;
          } catch (error) {
            if (
              !(error instanceof ApiException) ||
              !deniedCapabilityCodes.includes(error.code)
            )
              throw error;
          }
        }
        const documentTypes = await this.repository.listDocumentTypes();
        return studentCapabilitiesSchema.parse({
          canCreate,
          canImport,
          canViewSensitive,
          canResetPassword,
          documentTypes,
        });
      },
    );
  }

  list(
    schoolId: string,
    query: StudentListQuery,
    actor: IdentityContext,
    id?: string,
  ) {
    return this.withScope(
      schoolId,
      query,
      actor,
      "school:student:view",
      async (school, scope) => {
        const deletedAfter = query.deleted
          ? new Date(
              Date.now() -
                (await this.params.get("recycle.retention_days")) * 86400000,
            )
          : undefined;
        const result = await this.repository.list(
          school,
          scope,
          query,
          id?.toLowerCase(),
          deletedAfter,
        );
        const ids = result.items.map((item) => item.id);
        const actions = new Map<string, Set<string>>();
        if (ids.length && this.repository.isLocal(school)) {
          const actionNames: readonly ("update" | "delete")[] = query.deleted
            ? ["delete"]
            : ["update", "delete"];
          for (const action of actionNames) {
            try {
              const actionScope = await this.scopes.resolve(
                actor.identityId,
                `school:student:${action}`,
                schoolId,
                query,
              );
              actions.set(
                action,
                await this.repository.allowedIds(
                  school,
                  actionScope,
                  ids,
                  deletedAfter,
                ),
              );
            } catch (error) {
              if (
                !(error instanceof ApiException) ||
                !deniedCapabilityCodes.includes(error.code)
              )
                throw error;
            }
          }
        }
        return studentListSchema.parse({
          ...result,
          page: query.page,
          pageSize: query.pageSize,
          items: result.items.map(({ idCardEnc, birthday, ...row }) => ({
            ...row,
            birthday: birthday.toISOString(),
            maskedIdNo: this.credentials.maskedIdCard(idCardEnc),
            allowedActions: (query.deleted
              ? actions.get("delete")?.has(row.id)
                ? ["restore"]
                : []
              : ["update", "delete"].filter((action) =>
                  actions.get(action)?.has(row.id),
                )) as ("update" | "delete" | "restore")[],
          })),
        });
      },
    );
  }

  /**
   * 供导出框架按当前筛选条件抓取全部可见学生：分页只作为取数手段，
   * 每页仍在同一数据范围内读取；只有显式申请且调用方已核验敏感权限时才解密证件号。
   */
  exportRows(
    schoolId: string,
    query: StudentListQuery,
    actor: IdentityContext,
    includeSensitive: boolean,
  ) {
    return this.withScope(
      schoolId,
      query,
      actor,
      "school:student:view",
      async (school, scope) => {
        const rows: {
          studentNo: string;
          name: string;
          gender: 1 | 2;
          birthday: Date;
          idType: string;
          idNo: string | null;
          className: string;
          teachingClasses: string[];
          status: string;
        }[] = [];
        for (let page = 1; ; page += 1) {
          const result = await this.repository.list(school, scope, {
            ...query,
            page,
            pageSize: 100,
          });
          for (const row of result.items)
            rows.push({
              studentNo: row.studentNo,
              name: row.name,
              gender: row.gender,
              birthday: row.birthday,
              idType: row.idType,
              idNo: includeSensitive
                ? this.credentials.decryptIdCard(row.idCardEnc)
                : this.credentials.maskedIdCard(row.idCardEnc),
              className: row.className,
              teachingClasses: row.teachingClasses,
              status: row.status,
            });
          if (result.items.length === 0 || rows.length >= result.total) break;
        }
        return rows;
      },
    );
  }

  async read(
    schoolId: string,
    id: string,
    query: ClassCalendarQuery,
    actor: IdentityContext,
  ) {
    const result = await this.list(
      schoolId,
      { ...query, page: 1, pageSize: 1 },
      actor,
      id,
    );
    const row = result.items[0];
    if (!row) throw new ApiException(90004);
    return studentSchema.parse(row);
  }

  async readSensitive(
    schoolId: string,
    id: string,
    query: ClassCalendarQuery,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    const found = await this.withScope(
      schoolId,
      query,
      actor,
      "school:student:sensitive",
      async (school, scope) => {
        const row = await this.repository.findScoped(
          school,
          scope,
          id.toLowerCase(),
        );
        if (!row) throw new ApiException(90004);
        return {
          schoolId: scope.schoolId,
          id: row.id,
          idType: row.idType,
          idNo: this.credentials.decryptIdCard(row.idCardEnc),
        };
      },
    );
    await this.repository.transaction(async (tx) => {
      await this.repository.audit(tx, {
        orgId: found.schoolId,
        schoolId: found.schoolId,
        userId: actor.userId,
        identityId: actor.identityId,
        action: "student.sensitive.view",
        targetType: "student",
        targetId: found.id,
        changes: { field: "idNo", idType: found.idType },
        ...metadata,
        createdAt: new Date(),
      });
    });
    return studentSensitiveSchema.parse({
      id: found.id,
      idType: found.idType,
      idNo: found.idNo,
    });
  }

  private async withScope<T>(
    schoolId: string,
    query: ClassCalendarQuery,
    actor: IdentityContext,
    permission: "school:student:view" | "school:student:sensitive",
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
          permission,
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
    throw new ServiceUnavailableException("学生访问权限正在变更，请重试");
  }
}
