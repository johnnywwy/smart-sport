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
  ropeOverviewSchema,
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
        const ownerIds = [
          ...new Set(
            result.items
              .map((r) => r.ownerStudentId)
              .filter((x): x is string => Boolean(x)),
          ),
        ];
        const ownerNames = await this.repository.studentNamesByIds(
          school,
          ownerIds,
        );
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
                (row.ownership === "school_pool" ||
                  isOwnPersonal ||
                  !["student", "parent"].includes(actor.identityType))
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
                ownerStudentName: row.ownerStudentId
                  ? (ownerNames.get(row.ownerStudentId) ?? null)
                  : null,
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

  async overview(schoolId: string, actor: IdentityContext) {
    const perm = actor.permissions.has("rope:device:view")
      ? "rope:device:view"
      : actor.permissions.has("rope:session:view")
        ? "rope:session:view"
        : "rope:competition:view";
    const scope = await this.scopes.resolveRope(
      actor.identityId,
      perm,
      schoolId,
      actor.client,
    );
    const school = await this.tenants.forSchool(scope.schoolId);
    const raw = await this.repository.overview(school);
    const boxMap = new Map(raw.boxes.map((b) => [b.id, b.name]));
    const classNameOf = (c: (typeof raw.classes)[number]) =>
      c.name?.trim() || `${c.entryYear}级(${c.classNo})班`;
    const classMap = new Map(raw.classes.map((c) => [c.id, classNameOf(c)]));
    const studentMap = new Map(raw.students.map((s) => [s.id, s]));

    let idle = 0;
    let inUse = 0;
    let lowBattery = 0;
    let maintenance = 0;
    let personal = 0;
    const alertDevices: {
      id: string;
      deviceSn: string;
      boxName: string | null;
      slotNo: number | null;
      status: "idle" | "in_use" | "low_battery" | "offline" | "maintenance";
      battery: number | null;
    }[] = [];

    for (const d of raw.devices) {
      if (d.ownership === "personal") personal++;
      if (d.status === "idle") idle++;
      else if (d.status === "in_use") inUse++;
      else if (d.status === "low_battery") lowBattery++;
      else if (d.status === "maintenance") maintenance++;
      if (
        d.status === "low_battery" ||
        d.status === "maintenance" ||
        d.status === "offline" ||
        (d.battery !== null && d.battery <= 20)
      ) {
        alertDevices.push({
          id: d.id,
          deviceSn: d.deviceSn,
          boxName: d.boxId ? (boxMap.get(d.boxId) ?? null) : null,
          slotNo: d.slotNo ?? null,
          status: d.status,
          battery: d.battery ?? null,
        });
      }
    }

    const allowedClassIds = this.wholeSelection(scope)
      ? null
      : new Set(scope.selection.classIds ?? []);
    const scopedRecords = allowedClassIds
      ? raw.records.filter((r) => {
          const stu = studentMap.get(r.studentId);
          return Boolean(stu?.classId && allowedClassIds.has(stu.classId));
        })
      : raw.records;

    const totalRecords = scopedRecords.length;
    const totalJumps = scopedRecords.reduce((acc, r) => acc + r.jumps, 0);
    const passedRecords = scopedRecords.filter((r) => r.jumps >= 120).length;
    const avgJumps = totalRecords ? Math.round(totalJumps / totalRecords) : 0;
    const passRate = totalRecords
      ? Math.round((passedRecords / totalRecords) * 100)
      : 0;

    // 按班级汇总
    const byClass = new Map<
      string,
      {
        sum: number;
        count: number;
        max: number;
        pass: number;
        students: Set<string>;
      }
    >();
    // 按学生取个人最佳
    const byStudent = new Map<string, { bestJumps: number; rpmPeak: number }>();

    for (const r of scopedRecords) {
      const stu = studentMap.get(r.studentId);
      const prevStu = byStudent.get(r.studentId);
      if (!prevStu || r.jumps > prevStu.bestJumps) {
        byStudent.set(r.studentId, {
          bestJumps: r.jumps,
          rpmPeak: r.rpmPeak ?? r.jumps,
        });
      }
      if (!stu?.classId) continue;
      const stat = byClass.get(stu.classId) ?? {
        sum: 0,
        count: 0,
        max: 0,
        pass: 0,
        students: new Set<string>(),
      };
      stat.sum += r.jumps;
      stat.count++;
      if (r.jumps > stat.max) stat.max = r.jumps;
      if (r.jumps >= 120) stat.pass++;
      stat.students.add(r.studentId);
      byClass.set(stu.classId, stat);
    }

    const classRankings = [...byClass.entries()]
      .map(([classId, stat]) => ({
        classId,
        className: classMap.get(classId) ?? "未知班级",
        participantCount: stat.students.size,
        avgJumps: Math.round(stat.sum / stat.count),
        maxJumps: stat.max,
        passRate: Math.round((stat.pass / stat.count) * 100),
      }))
      .sort((a, b) => b.avgJumps - a.avgJumps)
      .slice(0, 10);

    const studentLeaderboard = [...byStudent.entries()]
      .map(([studentId, stat]) => {
        const stu = studentMap.get(studentId);
        return {
          studentId,
          studentName: stu?.name ?? "学生",
          className: stu?.classId ? (classMap.get(stu.classId) ?? "—") : "—",
          bestJumps: stat.bestJumps,
          rpmPeak: stat.rpmPeak,
        };
      })
      .sort((a, b) => b.bestJumps - a.bestJumps)
      .slice(0, 10);

    return ropeOverviewSchema.parse({
      devices: {
        total: raw.devices.length,
        idle,
        inUse,
        lowBattery,
        maintenance,
        personal,
      },
      sessions: {
        total: raw.sessions.length,
        finished: raw.sessions.filter(
          (s) => s.status === "finished" || s.status === "locked",
        ).length,
        running: raw.sessions.filter((s) => s.status === "running").length,
        totalRecords,
        avgJumps,
        passRate,
      },
      classRankings,
      studentLeaderboard,
      alertDevices: alertDevices.slice(0, 10),
    });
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
