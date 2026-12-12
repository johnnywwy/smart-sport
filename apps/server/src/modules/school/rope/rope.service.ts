import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  type RopeBoxListQuery,
  type RopeDeviceListQuery,
  ropeBoxListSchema,
  ropeBoxSchema,
  ropeDeviceListSchema,
  ropeDeviceSchema,
} from "@smart-sport/contracts";
import { ApiException } from "../../../api-response.js";
import { TenantService } from "../../../infra/tenant/index.js";
import {
  type IdentityContext,
  IdentityContextService,
} from "../../platform/identity-context/index.js";
import { ParamsService } from "../../platform/params/index.js";
import { SchoolDataScopeService } from "../data-scope/index.js";
import { RopeRepository } from "./rope.repository.js";

@Injectable()
export class RopeService {
  constructor(
    @Inject(RopeRepository) private readonly repository: RopeRepository,
    @Inject(TenantService) private readonly tenants: TenantService,
    @Inject(SchoolDataScopeService)
    private readonly scopes: SchoolDataScopeService,
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService,
    @Inject(ParamsService) private readonly params: ParamsService,
  ) {}

  private async studentRows(actor: IdentityContext, schoolId: string) {
    if (!["student", "parent"].includes(actor.identityType)) return undefined;
    const school = await this.tenants.forSchool(schoolId.toLowerCase());
    return this.repository.studentRowsForUser(school, actor.userId);
  }

  private wholeSelection(scope: {
    selection: { grades?: unknown; classIds?: unknown; collegeIds?: unknown };
  }) {
    return (
      scope.selection.grades === undefined &&
      scope.selection.classIds === undefined &&
      scope.selection.collegeIds === undefined
    );
  }

  async boxList(
    schoolId: string,
    query: RopeBoxListQuery,
    actor: IdentityContext,
    id?: string,
  ) {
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
        const scope = await this.scopes.resolveRope(
          actor.identityId,
          "rope:device:view",
          schoolId,
          actor.client,
        );
        const school = await this.tenants.forSchool(scope.schoolId);
        const result = await this.repository.boxList(
          school,
          query,
          id?.toLowerCase(),
        );
        let canUpdate = false;
        try {
          const s = await this.scopes.resolveRope(
            actor.identityId,
            "rope:device:update",
            schoolId,
            actor.client,
          );
          canUpdate =
            this.wholeSelection(s) || s.selection.schoolId === scope.schoolId;
          // 教师只有 view+bind 时 update 解析会 11101，canUpdate 保持 false
        } catch (e) {
          if (
            !(e instanceof ApiException) ||
            ![11101, 90004, 13001, 13002, 13003].includes(e.code)
          )
            throw e;
        }
        if (await this.contexts.isCurrent(revision))
          return ropeBoxListSchema.parse({
            total: result.total,
            page: query.page,
            pageSize: query.pageSize,
            items: result.items.map((row) => ({
              id: row.id,
              boxCode: row.boxCode,
              name: row.name,
              location: row.location ?? null,
              capacity: row.capacity,
              version: row.version,
              deletedAt: row.deletedAt?.toISOString() ?? null,
              allowedActions: canUpdate ? ["update"] : [],
            })),
          });
      } catch (e) {
        if (await this.contexts.isCurrent(revision)) throw e;
      }
    }
    throw new ServiceUnavailableException("跳绳访问权限正在变更，请重试");
  }

  async boxRead(schoolId: string, id: string, actor: IdentityContext) {
    const list = await this.boxList(
      schoolId,
      { page: 1, pageSize: 1 },
      actor,
      id,
    );
    const row = list.items[0];
    if (!row) throw new ApiException(90004);
    return ropeBoxSchema.parse(row);
  }

  async deviceList(
    schoolId: string,
    query: RopeDeviceListQuery,
    actor: IdentityContext,
    id?: string,
  ) {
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
        const scope = await this.scopes.resolveRope(
          actor.identityId,
          "rope:device:view",
          schoolId,
          actor.client,
        );
        const school = await this.tenants.forSchool(scope.schoolId);
        const studentRowIds = await this.studentRows(actor, scope.schoolId);
        const deletedAfter = query.deleted
          ? new Date(
              Date.now() -
                (await this.params.get("recycle.retention_days")) * 86400000,
            )
          : undefined;
        const result = await this.repository.deviceList(
          school,
          scope,
          {
            identityType: actor.identityType,
            userId: actor.userId,
            studentRowIds: studentRowIds as string[] | undefined,
          },
          query,
          id?.toLowerCase(),
          deletedAfter,
        );
        // 行动作：不能用 view 推断。update/delete/bind/dock 分别解析；教师 custom view+bind 时只有 bind/dock 可能命中可见公共绳。
        const caps: Record<string, boolean> = {};
        for (const action of ["update", "delete", "bind"] as const) {
          try {
            await this.scopes.resolveRope(
              actor.identityId,
              `rope:device:${action}`,
              schoolId,
              actor.client,
            );
            caps[action] = true;
          } catch (e) {
            if (
              !(e instanceof ApiException) ||
              ![11101, 90004, 13001, 13002, 13003].includes(e.code)
            )
              throw e;
            caps[action] = false;
          }
        }
        if (await this.contexts.isCurrent(revision))
          return ropeDeviceListSchema.parse({
            total: result.total,
            page: query.page,
            pageSize: query.pageSize,
            items: result.items.map((row) => {
              const actions: string[] = [];
              const isOwnPersonal =
                row.ownership === "personal" &&
                studentRowIds?.includes(row.ownerStudentId ?? "");
              const canManageLedger =
                (caps.update || caps.delete) && row.ownership === "school_pool"
                  ? true
                  : caps.update || caps.delete;
              // 台账增删改只给有对应动作且（全校或学校管理员范围）的行；bind 给公共池与本人个人绳；dock 给公共池与本人个人绳
              if (caps.update && canManageLedger && !isOwnPersonal)
                actions.push("update");
              if (caps.delete && canManageLedger && !isOwnPersonal)
                actions.push("delete");
              if (
                caps.bind &&
                (row.ownership === "school_pool" || isOwnPersonal)
              ) {
                actions.push("bind");
                if (row.ownership === "personal") actions.push("unbind");
                // dock 回箱对在用/已领公共绳开放（有 bind 即可上报回箱）
                if (row.status === "in_use" || row.dockStatus === "undocked")
                  actions.push("dock");
              }
              return {
                id: row.id,
                deviceSn: row.deviceSn,
                qrToken: row.qrToken,
                rfidUid: row.rfidUid ?? null,
                deviceKind: row.deviceKind,
                ownership: row.ownership,
                boxId: row.boxId ?? null,
                slotNo: row.slotNo ?? null,
                ownerStudentId: row.ownerStudentId ?? null,
                dockStatus: row.dockStatus,
                status: row.status,
                battery: row.battery ?? null,
                lastSeenAt: row.lastSeenAt?.toISOString() ?? null,
                version: row.version,
                deletedAt: row.deletedAt?.toISOString() ?? null,
                allowedActions: actions,
              };
            }),
          });
      } catch (e) {
        if (await this.contexts.isCurrent(revision)) throw e;
      }
    }
    throw new ServiceUnavailableException("跳绳访问权限正在变更，请重试");
  }

  async deviceRead(schoolId: string, id: string, actor: IdentityContext) {
    const list = await this.deviceList(
      schoolId,
      { page: 1, pageSize: 1 },
      actor,
      id,
    );
    const row = list.items[0];
    if (!row) throw new ApiException(90004);
    return ropeDeviceSchema.parse(row);
  }
}
