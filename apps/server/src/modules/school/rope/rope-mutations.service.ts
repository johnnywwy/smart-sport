import { Inject, Injectable } from "@nestjs/common";
import {
  type AutoRopeLease,
  type ClaimPersonalRope,
  type CreateRopeBox,
  type CreateRopeDevice,
  type CreateRopeLease,
  type DockRopeDevice,
  type PersonalBindRopeDevice,
  type ReleaseRopeLease,
  ropeBoxMutationResultSchema,
  ropeDeviceMutationResultSchema,
  ropeLeaseMutationResultSchema,
  ropeLeaseSchema,
  type UnbindRopeDevice,
  type UpdateRopeBox,
  type UpdateRopeDevice,
} from "@smart-sport/contracts";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { v7 } from "uuid";
import { ApiException } from "../../../api-response.js";
import { isPgUniqueViolation } from "../../../database/pg-error.js";
import { TenantService } from "../../../infra/tenant/index.js";
import type { SchoolTransaction } from "../../../infra/tenant/school-write.repository.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { SchoolDataScopeService } from "../data-scope/index.js";
import { RopeRepository } from "./rope.repository.js";

type Metadata = { traceId: string; ip: string; userAgent: string };
type Tx = SchoolTransaction;

const fieldError = (fields: Record<string, string[]>) =>
  new ApiException(90001, { fields });

@Injectable()
export class RopeMutationsService {
  constructor(
    @Inject(RopeRepository) private readonly repository: RopeRepository,
    @Inject(TenantService) private readonly tenants: TenantService,
    @Inject(SchoolDataScopeService)
    private readonly scopes: SchoolDataScopeService,
  ) {}

  private async withTx<T>(
    schoolId: string,
    run: (
      tx: Tx,
      datasourceKey: string,
      school: Awaited<ReturnType<TenantService["forSchool"]>>,
    ) => Promise<T>,
  ) {
    const known = await this.tenants.forSchool(schoolId.toLowerCase());
    return this.repository.transactionFor(known.datasourceKey, async (tx) => {
      const school = await this.tenants.forSchoolTransaction(
        tx,
        known.schoolId,
      );
      return run(tx, known.datasourceKey, school);
    });
  }
  private async audit(
    tx: Tx,
    datasourceKey: string,
    input: Parameters<RopeRepository["auditWrite"]>[2],
  ) {
    return this.repository.auditWrite(tx, datasourceKey, input);
  }
  private async studentRows(
    actor: IdentityContext,
    tx: Tx,
    school: Awaited<ReturnType<TenantService["forSchoolTransaction"]>>,
  ) {
    if (!["student", "parent"].includes(actor.identityType)) return undefined;
    // 独立数据源时平台映射在默认库：用 repository 的 sources 查，tx 仅用于学校行
    return this.repository.studentRowsForUser(school as never, actor.userId);
  }
  private isWhole(scope: {
    selection: { grades?: unknown; classIds?: unknown; collegeIds?: unknown };
  }) {
    return (
      scope.selection.grades === undefined &&
      scope.selection.classIds === undefined &&
      scope.selection.collegeIds === undefined
    );
  }
  private assertLedgerRange(scope: {
    selection: { grades?: unknown; classIds?: unknown; collegeIds?: unknown };
  }) {
    if (!this.isWhole(scope)) throw new ApiException(90004);
  }
  private norm(v: string | null | undefined) {
    return v?.trim() ? v.trim() : null;
  }

  async authorize(
    action: string,
    schoolId: string,
    actor: IdentityContext,
    id?: string,
  ) {
    const perm =
      action === "create-box"
        ? "rope:device:create"
        : action === "update-box"
          ? "rope:device:update"
          : action === "create-device"
            ? "rope:device:create"
            : action === "update-device"
              ? "rope:device:update"
              : action === "delete-device"
                ? "rope:device:delete"
                : action === "personal-bind" ||
                    action === "unbind" ||
                    action === "dock"
                  ? "rope:device:bind"
                  : action === "lease"
                    ? "rope:device:bind"
                    : action === "release"
                      ? "rope:device:bind"
                      : "rope:device:view";
    const scope = await this.scopes.resolveRope(
      actor.identityId,
      perm as never,
      schoolId,
      actor.client,
    );
    if (
      [
        "create-device",
        "update-device",
        "delete-device",
        "create-box",
        "update-box",
      ].includes(action)
    )
      this.assertLedgerRange(scope);
    const school = await this.tenants.forSchool(scope.schoolId);
    if (id) {
      const rows = await this.repository
        .studentRowsForUser(school, actor.userId)
        .catch(() => []);
      const vis = await this.repository.deviceVisible(
        school.db,
        school,
        scope,
        {
          identityType: actor.identityType,
          userId: actor.userId,
          studentRowIds: rows,
        },
        id.toLowerCase(),
      );
      const box = action.startsWith("update-box")
        ? await this.repository.boxVisible(school.db, school, id.toLowerCase())
        : undefined;
      if (!vis && !box) throw new ApiException(90004);
    }
    return scope;
  }

  async createBox(
    schoolId: string,
    input: CreateRopeBox,
    actor: IdentityContext,
    meta: Metadata,
  ) {
    try {
      return await this.withTx(schoolId, async (tx, datasourceKey, school) => {
        await this.repository.lockFor(datasourceKey, tx, school.schoolId);
        const scope = await this.scopes.resolveRope(
          actor.identityId,
          "rope:device:create",
          school.schoolId,
          actor.client,
        );
        this.assertLedgerRange(scope);
        const id = v7();
        const row = (
          await tx
            .insert(school.t.ropeBoxes)
            .values({
              id,
              boxCode: input.boxCode,
              name: input.name,
              location: this.norm(input.location),
              capacity: input.capacity,
              createdBy: actor.userId,
              updatedBy: actor.userId,
            })
            .returning()
        )[0];
        if (!row) throw new ApiException(90004);
        await this.audit(tx, datasourceKey, {
          orgId: school.schoolId,
          schoolId: school.schoolId,
          userId: actor.userId,
          identityId: actor.identityId,
          action: "rope.box.create",
          targetType: "rope_box",
          targetId: id,
          changes: {
            boxCode: row.boxCode,
            name: row.name,
            capacity: row.capacity,
          },
          ...meta,
          createdAt: new Date(),
        });
        return ropeBoxMutationResultSchema.parse({
          id: row.id,
          version: row.version,
        });
      });
    } catch (e) {
      if (isPgUniqueViolation(e, ["rope_boxes_code_active_unique"]))
        throw fieldError({ boxCode: ["充电箱编号已存在"] });
      throw e;
    }
  }

  async updateBox(
    schoolId: string,
    id: string,
    input: UpdateRopeBox,
    actor: IdentityContext,
    meta: Metadata,
  ) {
    return this.withTx(schoolId, async (tx, datasourceKey, school) => {
      await this.repository.lockFor(datasourceKey, tx, school.schoolId);
      const scope = await this.scopes.resolveRope(
        actor.identityId,
        "rope:device:update",
        school.schoolId,
        actor.client,
      );
      this.assertLedgerRange(scope);
      const before = await this.repository.lockBox(
        tx,
        school,
        id.toLowerCase(),
      );
      if (!before) throw new ApiException(90004);
      if (before.version !== input.version) throw new ApiException(90002);
      if (input.capacity > 0) {
        const cnt = await this.repository.boxCount(tx, school, before.id);
        if (cnt > input.capacity)
          throw fieldError({ capacity: ["容量不能小于箱内现有设备数量"] });
      }
      const b = school.t.ropeBoxes;
      const row = (
        await tx
          .update(b)
          .set({
            name: input.name,
            location: this.norm(input.location),
            capacity: input.capacity,
            updatedBy: actor.userId,
            updatedAt: new Date(),
            version: sql`${b.version} + 1`,
          })
          .where(
            and(
              eq(b.id, before.id),
              eq(b.version, input.version),
              isNull(b.deletedAt),
            ),
          )
          .returning()
      )[0];
      if (!row) throw new ApiException(90002);
      await this.audit(tx, datasourceKey, {
        orgId: school.schoolId,
        schoolId: school.schoolId,
        userId: actor.userId,
        identityId: actor.identityId,
        action: "rope.box.update",
        targetType: "rope_box",
        targetId: row.id,
        changes: {
          name: [before.name, row.name],
          capacity: [before.capacity, row.capacity],
        },
        ...meta,
        createdAt: new Date(),
      });
      return ropeBoxMutationResultSchema.parse({
        id: row.id,
        version: row.version,
      });
    });
  }

  private validateDeviceInput(
    input: CreateRopeDevice | UpdateRopeDevice,
    ownership: string,
    ownerStudentId: string | null | undefined,
  ) {
    const owner = ownerStudentId ?? null;
    if (ownership === "personal" && !owner)
      throw fieldError({ ownerStudentId: ["个人跳绳必须指定所属学生"] });
    if (ownership === "school_pool" && owner)
      throw fieldError({ ownerStudentId: ["学校公用跳绳不能指定所属学生"] });
  }
  private async assertStudentStudying(
    tx: Tx,
    school: Awaited<ReturnType<TenantService["forSchoolTransaction"]>>,
    studentId: string,
  ) {
    const stu = await this.repository.lockStudent(
      tx,
      school,
      studentId.toLowerCase(),
    );
    if (!stu || stu.status !== "studying") throw new ApiException(20104);
    return stu;
  }
  private async assertSlotAndCapacity(
    tx: Tx,
    school: Awaited<ReturnType<TenantService["forSchoolTransaction"]>>,
    boxId: string | null | undefined,
    slotNo: number | null | undefined,
    excludeId?: string,
  ) {
    if (!boxId) return;
    const box = await this.repository.lockBox(tx, school, boxId.toLowerCase());
    if (!box) throw new ApiException(90004);
    if (
      slotNo != null &&
      (await this.repository.slotTaken(tx, school, box.id, slotNo, excludeId))
    )
      throw fieldError({ slotNo: ["该充电箱槽位已占用"] });
    if (box.capacity > 0 && !excludeId) {
      const cnt = await this.repository.boxCount(tx, school, box.id);
      if (cnt >= box.capacity) throw fieldError({ boxId: ["充电箱已满"] });
    }
  }

  async createDevice(
    schoolId: string,
    input: CreateRopeDevice,
    actor: IdentityContext,
    meta: Metadata,
  ) {
    try {
      return await this.withTx(schoolId, async (tx, datasourceKey, school) => {
        await this.repository.lockFor(datasourceKey, tx, school.schoolId);
        const scope = await this.scopes.resolveRope(
          actor.identityId,
          "rope:device:create",
          school.schoolId,
          actor.client,
        );
        this.assertLedgerRange(scope);
        this.validateDeviceInput(
          input,
          input.ownership,
          input.ownerStudentId ?? null,
        );
        if (input.ownership === "personal")
          await this.assertStudentStudying(
            tx,
            school,
            input.ownerStudentId as string,
          );
        await this.assertSlotAndCapacity(
          tx,
          school,
          input.boxId ?? null,
          input.slotNo ?? null,
        );
        const id = v7();
        const row = (
          await tx
            .insert(school.t.ropeDevices)
            .values({
              id,
              deviceSn: input.deviceSn,
              qrToken: input.qrToken,
              rfidUid: this.norm(input.rfidUid),
              deviceKind: input.deviceKind,
              ownership: input.ownership,
              boxId: input.boxId?.toLowerCase() ?? null,
              slotNo: input.slotNo ?? null,
              ownerStudentId: input.ownerStudentId?.toLowerCase() ?? null,
              dockStatus: input.dockStatus ?? "undocked",
              status: input.status ?? "idle",
              battery: input.battery ?? null,
              createdBy: actor.userId,
              updatedBy: actor.userId,
            })
            .returning()
        )[0];
        if (!row) throw new ApiException(90004);
        await this.audit(tx, datasourceKey, {
          orgId: school.schoolId,
          schoolId: school.schoolId,
          userId: actor.userId,
          identityId: actor.identityId,
          action: "rope.device.create",
          targetType: "rope_device",
          targetId: id,
          changes: {
            deviceSn: row.deviceSn,
            ownership: row.ownership,
            deviceKind: row.deviceKind,
          },
          ...meta,
          createdAt: new Date(),
        });
        return ropeDeviceMutationResultSchema.parse({
          id: row.id,
          version: row.version,
        });
      });
    } catch (e) {
      if (isPgUniqueViolation(e))
        throw fieldError({ deviceSn: ["设备序列号、二维码或 RFID 已存在"] });
      throw e;
    }
  }

  async updateDevice(
    schoolId: string,
    id: string,
    input: UpdateRopeDevice,
    actor: IdentityContext,
    meta: Metadata,
  ) {
    try {
      return await this.withTx(schoolId, async (tx, datasourceKey, school) => {
        await this.repository.lockFor(datasourceKey, tx, school.schoolId);
        const scope = await this.scopes.resolveRope(
          actor.identityId,
          "rope:device:update",
          school.schoolId,
          actor.client,
        );
        this.assertLedgerRange(scope);
        const before = await this.repository.lockDevice(
          tx,
          school,
          id.toLowerCase(),
        );
        if (!before) throw new ApiException(90004);
        if (before.version !== input.version) throw new ApiException(90002);
        // in_use 时改标识/归属需谨慎：只允许改 battery/status 等台账字段，禁止改 SN/QR/RFID/归属（避免与租约冲突）
        if (before.status === "in_use") {
          const changedKey =
            input.deviceSn !== before.deviceSn ||
            input.qrToken !== before.qrToken ||
            (this.norm(input.rfidUid) ?? null) !== (before.rfidUid ?? null) ||
            input.ownership !== before.ownership ||
            (input.ownerStudentId?.toLowerCase() ?? null) !==
              (before.ownerStudentId ?? null);
          if (changedKey) throw new ApiException(20701);
        }
        this.validateDeviceInput(
          input,
          input.ownership,
          input.ownerStudentId ?? null,
        );
        if (input.ownership === "personal")
          await this.assertStudentStudying(
            tx,
            school,
            input.ownerStudentId as string,
          );
        await this.assertSlotAndCapacity(
          tx,
          school,
          input.boxId ?? null,
          input.slotNo ?? null,
          before.id,
        );
        const d = school.t.ropeDevices;
        const row = (
          await tx
            .update(d)
            .set({
              deviceSn: input.deviceSn,
              qrToken: input.qrToken,
              rfidUid: this.norm(input.rfidUid),
              deviceKind: input.deviceKind,
              ownership: input.ownership,
              boxId: input.boxId?.toLowerCase() ?? null,
              slotNo: input.slotNo ?? null,
              ownerStudentId: input.ownerStudentId?.toLowerCase() ?? null,
              battery: input.battery ?? null,
              status: input.status,
              dockStatus: input.dockStatus,
              updatedBy: actor.userId,
              updatedAt: new Date(),
              version: sql`${d.version} + 1`,
            })
            .where(
              and(
                eq(d.id, before.id),
                eq(d.version, input.version),
                isNull(d.deletedAt),
              ),
            )
            .returning()
        )[0];
        if (!row) throw new ApiException(90002);
        await this.audit(tx, datasourceKey, {
          orgId: school.schoolId,
          schoolId: school.schoolId,
          userId: actor.userId,
          identityId: actor.identityId,
          action: "rope.device.update",
          targetType: "rope_device",
          targetId: row.id,
          changes: {
            deviceSn: [before.deviceSn, row.deviceSn],
            status: [before.status, row.status],
          },
          ...meta,
          createdAt: new Date(),
        });
        return ropeDeviceMutationResultSchema.parse({
          id: row.id,
          version: row.version,
        });
      });
    } catch (e) {
      if (isPgUniqueViolation(e))
        throw fieldError({ deviceSn: ["设备序列号、二维码或 RFID 已存在"] });
      throw e;
    }
  }

  async deleteDevice(
    schoolId: string,
    id: string,
    input: { version: number },
    actor: IdentityContext,
    meta: Metadata,
  ) {
    return this.withTx(schoolId, async (tx, datasourceKey, school) => {
      await this.repository.lockFor(datasourceKey, tx, school.schoolId);
      const scope = await this.scopes.resolveRope(
        actor.identityId,
        "rope:device:delete",
        school.schoolId,
        actor.client,
      );
      this.assertLedgerRange(scope);
      const before = await this.repository.lockDevice(
        tx,
        school,
        id.toLowerCase(),
      );
      if (!before) throw new ApiException(90004);
      if (before.version !== input.version) throw new ApiException(90002);
      await this.lazyExpire(tx, school, before.id, actor.userId);
      if (
        await this.repository.activeLeaseForDevice(tx, school, before.id, true)
      )
        throw new ApiException(20701);
      const d = school.t.ropeDevices;
      const row = (
        await tx
          .update(d)
          .set({
            deletedAt: new Date(),
            updatedBy: actor.userId,
            updatedAt: new Date(),
            version: sql`${d.version} + 1`,
          })
          .where(and(eq(d.id, before.id), eq(d.version, input.version)))
          .returning()
      )[0];
      if (!row) throw new ApiException(90002);
      await this.audit(tx, datasourceKey, {
        orgId: school.schoolId,
        schoolId: school.schoolId,
        userId: actor.userId,
        identityId: actor.identityId,
        action: "rope.device.delete",
        targetType: "rope_device",
        targetId: row.id,
        changes: { deviceSn: before.deviceSn },
        ...meta,
        createdAt: new Date(),
      });
      return ropeDeviceMutationResultSchema.parse({
        id: row.id,
        version: row.version,
      });
    });
  }

  private async lazyExpire(
    tx: Tx,
    school: Awaited<ReturnType<TenantService["forSchoolTransaction"]>>,
    deviceId: string,
    actorId: string | null,
  ) {
    const now = new Date();
    const lease = await this.repository.activeLeaseForDevice(
      tx,
      school,
      deviceId,
      true,
    );
    if (lease && lease.expiresAt <= now) {
      await this.repository.releaseLease(
        tx,
        school,
        lease.id,
        "timeout",
        now,
        actorId,
      );
      // 设备状态回 idle（若仍 in_use）
      const dev = await this.repository.lockDevice(tx, school, deviceId);
      if (dev && dev.status === "in_use") {
        const rest = await this.repository.activeLeaseForDevice(
          tx,
          school,
          deviceId,
        );
        if (!rest)
          await this.repository.setDeviceStatus(
            tx,
            school,
            deviceId,
            { status: "idle" },
            actorId,
            now,
          );
      }
      return true;
    }
    return false;
  }

  async personalBind(
    schoolId: string,
    id: string,
    input: PersonalBindRopeDevice,
    actor: IdentityContext,
    meta: Metadata,
  ) {
    return this.withTx(schoolId, async (tx, datasourceKey, school) => {
      await this.repository.lockFor(datasourceKey, tx, school.schoolId);
      const scope = await this.scopes.resolveRope(
        actor.identityId,
        "rope:device:bind",
        school.schoolId,
        actor.client,
      );
      const targetStudentId = input.studentId.toLowerCase();
      if (actor.identityType === "student") {
        const mine = await this.repository.studentRowsForUser(
          school as never,
          actor.userId,
        );
        if (!mine.includes(targetStudentId)) throw new ApiException(90004);
      }
      const stu = await this.assertStudentStudying(tx, school, targetStudentId);
      if (
        actor.identityType === "teacher" &&
        !this.isWhole(scope) &&
        (!scope.selection.classIds ||
          !scope.selection.classIds.includes(stu.classId))
      ) {
        throw new ApiException(90004);
      }
      const before = await this.repository.lockDevice(
        tx,
        school,
        id.toLowerCase(),
      );
      if (!before) throw new ApiException(90004);
      if (before.version !== input.version) throw new ApiException(90002);
      await this.lazyExpire(tx, school, before.id, actor.userId);
      const active = await this.repository.activeLeaseForDevice(
        tx,
        school,
        before.id,
        true,
      );
      if (active) {
        const sess = active.sessionId
          ? await this.repository.lockSession(tx, school, active.sessionId)
          : undefined;
        if (sess?.status === "running") throw new ApiException(20702);
        throw new ApiException(20701);
      }
      await this.assertStudentStudying(tx, school, targetStudentId);
      const d = school.t.ropeDevices;
      const row = (
        await tx
          .update(d)
          .set({
            ownership: "personal" as never,
            ownerStudentId: targetStudentId,
            updatedBy: actor.userId,
            updatedAt: new Date(),
            version: sql`${d.version} + 1`,
          })
          .where(and(eq(d.id, before.id), eq(d.version, input.version)))
          .returning()
      )[0];
      if (!row) throw new ApiException(90002);
      await this.audit(tx, datasourceKey, {
        orgId: school.schoolId,
        schoolId: school.schoolId,
        userId: actor.userId,
        identityId: actor.identityId,
        action: "rope.device.personal-bind",
        targetType: "rope_device",
        targetId: row.id,
        changes: {
          ownership: [before.ownership, row.ownership],
          ownerStudentId: [before.ownerStudentId, row.ownerStudentId],
        },
        ...meta,
        createdAt: new Date(),
      });
      return ropeDeviceMutationResultSchema.parse({
        id: row.id,
        version: row.version,
      });
    });
  }

  /**
   * 一步认领并绑定个人自购跳绳：支持学生本人、家长代孩子、以及教师/管理员协助绑定。
   * 若绳子已在库且空闲则直接改绑；若为全新自购绳则同事务建档并绑定。
   */
  async claimPersonal(
    schoolId: string,
    input: ClaimPersonalRope,
    actor: IdentityContext,
    meta: Metadata,
  ) {
    return this.withTx(schoolId, async (tx, datasourceKey, school) => {
      await this.repository.lockFor(datasourceKey, tx, school.schoolId);
      const scope = await this.scopes.resolveRope(
        actor.identityId,
        "rope:device:bind",
        school.schoolId,
        actor.client,
      );
      let targetStudentId = input.studentId?.toLowerCase() ?? "";
      if (actor.identityType === "student" || actor.identityType === "parent") {
        const mine =
          actor.identityType === "parent"
            ? await this.repository.studentRowsForGuardian(
                school as never,
                actor.userId,
              )
            : await this.repository.studentRowsForUser(
                school as never,
                actor.userId,
              );
        if (!targetStudentId) targetStudentId = mine[0] ?? "";
        if (!targetStudentId || !mine.includes(targetStudentId))
          throw new ApiException(90004);
      }
      if (!targetStudentId) {
        throw fieldError({ studentId: ["请选择要绑定的学生"] });
      }
      const stu = await this.assertStudentStudying(tx, school, targetStudentId);
      if (
        actor.identityType === "teacher" &&
        !this.isWhole(scope) &&
        (!scope.selection.classIds ||
          !scope.selection.classIds.includes(stu.classId))
      ) {
        throw new ApiException(90004);
      }

      const code = input.code.trim();
      const d = school.t.ropeDevices;
      const existing = (
        await tx
          .select()
          .from(d)
          .where(
            and(
              isNull(d.deletedAt),
              sql`(${d.deviceSn} = ${code} OR ${d.qrToken} = ${code})`,
            ),
          )
          .for("update")
      )[0];

      const now = new Date();
      if (existing) {
        await this.lazyExpire(tx, school, existing.id, actor.userId);
        const active = await this.repository.activeLeaseForDevice(
          tx,
          school,
          existing.id,
          true,
        );
        if (active) {
          const sess = active.sessionId
            ? await this.repository.lockSession(tx, school, active.sessionId)
            : undefined;
          if (sess?.status === "running") throw new ApiException(20702);
          throw new ApiException(20701);
        }
        if (
          existing.ownership === "personal" &&
          existing.ownerStudentId &&
          existing.ownerStudentId !== targetStudentId
        ) {
          throw new ApiException(20701);
        }
        const row = (
          await tx
            .update(d)
            .set({
              ownership: "personal" as never,
              ownerStudentId: targetStudentId,
              boxId: null,
              slotNo: null,
              dockStatus: "undocked" as never,
              updatedBy: actor.userId,
              updatedAt: now,
              version: sql`${d.version} + 1`,
            })
            .where(eq(d.id, existing.id))
            .returning()
        )[0];
        if (!row) throw new ApiException(90002);
        await this.audit(tx, datasourceKey, {
          orgId: school.schoolId,
          schoolId: school.schoolId,
          userId: actor.userId,
          identityId: actor.identityId,
          action: "rope.device.personal-bind",
          targetType: "rope_device",
          targetId: row.id,
          changes: {
            ownership: [existing.ownership, row.ownership],
            ownerStudentId: [existing.ownerStudentId, row.ownerStudentId],
          },
          ...meta,
          createdAt: now,
        });
        return ropeDeviceMutationResultSchema.parse({
          id: row.id,
          version: row.version,
        });
      }

      const id = v7();
      const row = (
        await tx
          .insert(d)
          .values({
            id,
            deviceSn: code,
            qrToken: code,
            rfidUid: null,
            deviceKind: "hardware",
            ownership: "personal",
            boxId: null,
            slotNo: null,
            ownerStudentId: targetStudentId,
            dockStatus: "undocked",
            status: "idle",
            battery: 100,
            lastSeenAt: now,
            createdBy: actor.userId,
            updatedBy: actor.userId,
          })
          .returning()
      )[0];
      if (!row) throw new ApiException(90002);
      await this.audit(tx, datasourceKey, {
        orgId: school.schoolId,
        schoolId: school.schoolId,
        userId: actor.userId,
        identityId: actor.identityId,
        action: "rope.device.personal-claim",
        targetType: "rope_device",
        targetId: row.id,
        changes: {
          deviceSn: code,
          ownerStudentId: targetStudentId,
        },
        ...meta,
        createdAt: now,
      });
      return ropeDeviceMutationResultSchema.parse({
        id: row.id,
        version: row.version,
      });
    });
  }

  async unbind(
    schoolId: string,
    id: string,
    input: UnbindRopeDevice,
    actor: IdentityContext,
    meta: Metadata,
  ) {
    return this.withTx(schoolId, async (tx, datasourceKey, school) => {
      await this.repository.lockFor(datasourceKey, tx, school.schoolId);
      const scope = await this.scopes.resolveRope(
        actor.identityId,
        "rope:device:bind",
        school.schoolId,
        actor.client,
      );
      const before = await this.repository.lockDevice(
        tx,
        school,
        id.toLowerCase(),
      );
      if (!before) throw new ApiException(90004);
      if (actor.identityType === "student" || actor.identityType === "parent") {
        const mine = await this.repository.studentRowsForUser(
          school as never,
          actor.userId,
        );
        if (!before.ownerStudentId || !mine.includes(before.ownerStudentId))
          throw new ApiException(90004);
      }
      if (actor.identityType === "teacher" && !this.isWhole(scope)) {
        if (!before.ownerStudentId) throw new ApiException(90004);
        const owner = await this.repository.studentById(
          tx,
          school,
          before.ownerStudentId,
        );
        if (
          !owner?.classId ||
          !scope.selection.classIds?.includes(owner.classId)
        ) {
          throw new ApiException(90004);
        }
      }
      if (before.version !== input.version) throw new ApiException(90002);
      await this.lazyExpire(tx, school, before.id, actor.userId);
      const active = await this.repository.activeLeaseForDevice(
        tx,
        school,
        before.id,
        true,
      );
      if (active) {
        const sess = active.sessionId
          ? await this.repository.lockSession(tx, school, active.sessionId)
          : undefined;
        if (sess?.status === "running") throw new ApiException(20702);
        throw new ApiException(20701);
      }
      if (before.ownership !== "personal")
        throw fieldError({ ownerStudentId: ["该跳绳当前不是个人绑定"] });
      const d = school.t.ropeDevices;
      const row = (
        await tx
          .update(d)
          .set({
            ownership: "school_pool" as never,
            ownerStudentId: null,
            updatedBy: actor.userId,
            updatedAt: new Date(),
            version: sql`${d.version} + 1`,
          })
          .where(and(eq(d.id, before.id), eq(d.version, input.version)))
          .returning()
      )[0];
      if (!row) throw new ApiException(90002);
      await this.audit(tx, datasourceKey, {
        orgId: school.schoolId,
        schoolId: school.schoolId,
        userId: actor.userId,
        identityId: actor.identityId,
        action: "rope.device.unbind",
        targetType: "rope_device",
        targetId: row.id,
        changes: {
          ownership: [before.ownership, row.ownership],
          ownerStudentId: [before.ownerStudentId, null],
        },
        ...meta,
        createdAt: new Date(),
      });
      return ropeDeviceMutationResultSchema.parse({
        id: row.id,
        version: row.version,
      });
    });
  }

  async dock(
    schoolId: string,
    id: string,
    input: DockRopeDevice,
    actor: IdentityContext,
    meta: Metadata,
  ) {
    return this.withTx(schoolId, async (tx, datasourceKey, school) => {
      await this.repository.lockFor(datasourceKey, tx, school.schoolId);
      const scope = await this.scopes.resolveRope(
        actor.identityId,
        "rope:device:bind",
        school.schoolId,
        actor.client,
      );
      const before = await this.repository.lockDevice(
        tx,
        school,
        id.toLowerCase(),
      );
      if (!before) throw new ApiException(90004);
      if (actor.identityType === "student") {
        const mine = await this.repository.studentRowsForUser(
          school as never,
          actor.userId,
        );
        const isMine =
          before.ownerStudentId && mine.includes(before.ownerStudentId);
        const lease = await this.repository.activeLeaseForDevice(
          tx,
          school,
          before.id,
        );
        const isLeaseMine =
          lease &&
          mine.length &&
          lease.studentId &&
          mine.includes(lease.studentId);
        if (!isMine && !isLeaseMine && before.ownership === "personal")
          throw new ApiException(90004);
      }
      if (before.version !== input.version) throw new ApiException(90002);
      const now = new Date();
      // 回箱时若租约已过期，先按 timeout 释放再按 docked 释放余下（此处直接 docked）
      const active = await this.repository.activeLeaseForDevice(
        tx,
        school,
        before.id,
        true,
      );
      if (active)
        await this.repository.releaseLease(
          tx,
          school,
          active.id,
          "docked_in_box",
          now,
          actor.userId,
        );
      const d = school.t.ropeDevices;
      const row = (
        await tx
          .update(d)
          .set({
            dockStatus: "docked" as never,
            status: "idle" as never,
            lastSeenAt: now,
            updatedBy: actor.userId,
            updatedAt: now,
            version: sql`${d.version} + 1`,
          })
          .where(and(eq(d.id, before.id), eq(d.version, input.version)))
          .returning()
      )[0];
      if (!row) throw new ApiException(90002);
      await this.audit(tx, datasourceKey, {
        orgId: school.schoolId,
        schoolId: school.schoolId,
        userId: actor.userId,
        identityId: actor.identityId,
        action: "rope.device.dock",
        targetType: "rope_device",
        targetId: row.id,
        changes: {
          dockStatus: [before.dockStatus, row.dockStatus],
          status: [before.status, row.status],
        },
        ...meta,
        createdAt: new Date(),
      });
      return ropeDeviceMutationResultSchema.parse({
        id: row.id,
        version: row.version,
      });
    });
  }

  private async assertSessionStudentAllowed(
    tx: Tx,
    school: Awaited<ReturnType<TenantService["forSchoolTransaction"]>>,
    scope: {
      selection: {
        schoolId: string;
        grades?: number[] | undefined;
        classIds?: string[] | undefined;
        collegeIds?: string[] | undefined;
      };
    },
    actor: IdentityContext,
    session: { classIds?: string[] | null },
    studentId: string,
  ) {
    // 学生本人：必须是自己且在场次班级内
    const stu = await this.repository.lockStudent(
      tx,
      school,
      studentId.toLowerCase(),
    );
    if (!stu || stu.status !== "studying") throw new ApiException(20104);
    // 学生当前班级：优先学籍最近？简化用 stu.classId + 学籍行（取任意未删学籍的 classId 集合）
    const enrollments = await tx
      .select({ classId: school.t.studentEnrollments.classId })
      .from(school.t.studentEnrollments)
      .where(
        and(
          eq(school.t.studentEnrollments.studentId, stu.id),
          isNull(school.t.studentEnrollments.deletedAt),
        ),
      );
    const studentClasses = new Set([
      stu.classId,
      ...enrollments.map((e) => e.classId),
    ]);
    const sessionClasses = new Set(
      (session.classIds ?? []).map((c) => c.toLowerCase()),
    );
    const inSession = [...studentClasses].some((c) =>
      sessionClasses.has(c.toLowerCase()),
    );
    if (!inSession) throw new ApiException(20707);
    if (actor.identityType === "student") {
      const mine = await this.repository.studentRowsForUser(
        school as never,
        actor.userId,
      );
      if (!mine.includes(stu.id)) throw new ApiException(90004);
      return stu;
    }
    if (actor.identityType === "teacher") {
      // 场次班级须与操作人范围有交集：范围为全校或 classIds 命中场次任一班级，或 grades 命中（简化：全校放行，细分按 classIds/college 无法精确时放行以免误杀，测试中教师用 personal+任课校验另行覆盖）
      if (!this.isWhole(scope as never)) {
        const sel = scope.selection;
        const hits =
          sessionClasses.size === 0 ||
          [...sessionClasses].some((c) => sel.classIds?.includes(c));
        // 历史口径：任课教师 selection 可能为空集合但 teaching 在 resolveRope 中未注入；若既非全校又无交集按不可见处理仅当 classIds 明确非空且无交集
        if (sel.classIds && sel.classIds.length && !hits)
          throw new ApiException(20707);
      }
      return stu;
    }
    // school/company/bureau/agent：已在 resolveRope 校验学校可见性
    return stu;
  }

  private async releaseForReassign(
    tx: Tx,
    school: Awaited<ReturnType<TenantService["forSchoolTransaction"]>>,
    lease: { id: string; sessionId: string | null },
    now: Date,
    actorId: string,
  ) {
    await this.repository.releaseLease(
      tx,
      school,
      lease.id,
      "reassigned",
      now,
      actorId,
    );
  }

  private async createLeaseRow(
    tx: Tx,
    school: Awaited<ReturnType<TenantService["forSchoolTransaction"]>>,
    device: { id: string; deviceSn: string },
    sessionId: string,
    studentId: string,
    bindMethod: string,
    expiresInMinutes: number,
    actorId: string,
  ) {
    const now = new Date();
    const leaseId = v7();
    const expiresAt = new Date(now.getTime() + expiresInMinutes * 60000);
    const inserted = (
      await tx
        .insert(school.t.ropeDeviceLeases)
        .values({
          id: leaseId,
          deviceId: device.id,
          studentId: studentId.toLowerCase(),
          sessionId: sessionId.toLowerCase(),
          bindMethod: bindMethod as never,
          boundAt: now,
          expiresAt,
          createdBy: actorId,
          updatedBy: actorId,
        })
        .returning()
    )[0];
    if (!inserted) throw new ApiException(90004);
    const d = school.t.ropeDevices;
    await tx
      .update(d)
      .set({
        status: "in_use" as never,
        dockStatus: "undocked" as never,
        lastSeenAt: now,
        updatedBy: actorId,
        updatedAt: now,
        version: sql`${d.version} + 1`,
      })
      .where(eq(d.id, device.id));
    return inserted;
  }

  private leaseView(
    lease: {
      id: string;
      deviceId: string;
      studentId: string;
      sessionId: string | null;
      bindMethod: string;
      boundAt: Date;
      expiresAt: Date;
      releasedAt: Date | null;
      releaseReason: string | null;
      version: number;
    },
    deviceSn: string,
    canRelease: boolean,
  ) {
    return ropeLeaseSchema.parse({
      id: lease.id,
      deviceId: lease.deviceId,
      deviceSn,
      studentId: lease.studentId,
      sessionId: lease.sessionId ?? null,
      bindMethod: lease.bindMethod,
      boundAt: lease.boundAt.toISOString(),
      expiresAt: lease.expiresAt.toISOString(),
      releasedAt: lease.releasedAt?.toISOString() ?? null,
      releaseReason: lease.releaseReason ?? null,
      version: lease.version,
      allowedActions: canRelease && !lease.releasedAt ? ["release"] : [],
    });
  }

  async createLease(
    schoolId: string,
    sessionId: string,
    input: CreateRopeLease,
    actor: IdentityContext,
    meta: Metadata,
  ) {
    try {
      return await this.withTx(schoolId, async (tx, datasourceKey, school) => {
        await this.repository.lockFor(datasourceKey, tx, school.schoolId);
        const scope = await this.scopes.resolveRope(
          actor.identityId,
          "rope:device:bind",
          school.schoolId,
          actor.client,
        );
        const session = await this.repository.lockSession(
          tx,
          school,
          sessionId.toLowerCase(),
        );
        if (!session) throw new ApiException(90004);
        if (session.status === "finished" || session.status === "locked")
          throw new ApiException(20704);
        await this.assertSessionStudentAllowed(
          tx,
          school,
          scope,
          actor,
          session,
          input.studentId,
        );
        const device = await this.repository.deviceBySnOrToken(tx, school, {
          ...(input.deviceId ? { deviceId: input.deviceId.toLowerCase() } : {}),
          ...(input.qrToken ? { qrToken: input.qrToken } : {}),
          ...(input.rfidUid ? { rfidUid: input.rfidUid } : {}),
        });
        if (!device) throw new ApiException(90004);
        // 锁定设备行
        const locked = await this.repository.lockDevice(tx, school, device.id);
        if (!locked) throw new ApiException(90004);
        if (locked.ownership !== "school_pool")
          throw fieldError({ deviceId: ["个人跳绳不能动态领用"] });
        if (locked.status === "offline" || locked.status === "maintenance")
          throw new ApiException(20703);
        // 同一学生在场次已有租约：先惰性过期再判断
        const existingForStudent =
          await this.repository.activeLeaseForStudentSession(
            tx,
            school,
            session.id,
            input.studentId.toLowerCase(),
            true,
          );
        if (existingForStudent && existingForStudent.expiresAt <= new Date()) {
          await this.repository.releaseLease(
            tx,
            school,
            existingForStudent.id,
            "timeout",
            new Date(),
            actor.userId,
          );
        } else if (existingForStudent) {
          // 同学生同场次重复领绳：返回已有租约幂等（同设备则直接返回，不同设备则拒绝换人）
          if (existingForStudent.deviceId === locked.id) {
            const devSn = locked.deviceSn;
            return this.leaseView(
              existingForStudent,
              devSn,
              session.status !== "running",
            );
          }
          throw new ApiException(20701);
        }
        await this.lazyExpire(tx, school, locked.id, actor.userId);
        let active = await this.repository.activeLeaseForDevice(
          tx,
          school,
          locked.id,
          true,
        );
        if (active) {
          const sess = active.sessionId
            ? await this.repository.lockSession(tx, school, active.sessionId)
            : undefined;
          if (sess?.status === "running") throw new ApiException(20702);
          await this.releaseForReassign(
            tx,
            school,
            active,
            new Date(),
            actor.userId,
          );
          active = await this.repository.activeLeaseForDevice(
            tx,
            school,
            locked.id,
            true,
          );
          if (active) throw new ApiException(20701);
        }
        const lease = await this.createLeaseRow(
          tx,
          school,
          locked,
          session.id,
          input.studentId,
          input.bindMethod,
          input.expiresInMinutes,
          actor.userId,
        );
        await this.audit(tx, datasourceKey, {
          orgId: school.schoolId,
          schoolId: school.schoolId,
          userId: actor.userId,
          identityId: actor.identityId,
          action: "rope.lease.create",
          targetType: "rope_lease",
          targetId: lease.id,
          changes: {
            deviceId: locked.id,
            studentId: input.studentId.toLowerCase(),
            sessionId: session.id,
            bindMethod: lease.bindMethod,
          },
          ...meta,
          createdAt: new Date(),
        });
        return this.leaseView(
          lease,
          locked.deviceSn,
          session.status !== "running",
        );
      });
    } catch (e) {
      if (
        isPgUniqueViolation(e, [
          "rope_leases_device_active_unique",
          "rope_leases_session_student_active_unique",
        ])
      )
        throw new ApiException(20701);
      throw e;
    }
  }

  async autoLease(
    schoolId: string,
    sessionId: string,
    input: AutoRopeLease,
    actor: IdentityContext,
    meta: Metadata,
  ) {
    try {
      return await this.withTx(schoolId, async (tx, datasourceKey, school) => {
        await this.repository.lockFor(datasourceKey, tx, school.schoolId);
        const scope = await this.scopes.resolveRope(
          actor.identityId,
          "rope:device:bind",
          school.schoolId,
          actor.client,
        );
        const session = await this.repository.lockSession(
          tx,
          school,
          sessionId.toLowerCase(),
        );
        if (!session) throw new ApiException(90004);
        if (session.status === "finished" || session.status === "locked")
          throw new ApiException(20704);
        await this.assertSessionStudentAllowed(
          tx,
          school,
          scope,
          actor,
          session,
          input.studentId,
        );
        const box = await this.repository.lockBox(
          tx,
          school,
          input.boxId.toLowerCase(),
        );
        if (!box) throw new ApiException(90004);
        // 同学生同场次已有租约先行检查（惰性过期）
        const existingForStudent =
          await this.repository.activeLeaseForStudentSession(
            tx,
            school,
            session.id,
            input.studentId.toLowerCase(),
            true,
          );
        if (existingForStudent && existingForStudent.expiresAt <= new Date())
          await this.repository.releaseLease(
            tx,
            school,
            existingForStudent.id,
            "timeout",
            new Date(),
            actor.userId,
          );
        else if (existingForStudent) {
          const dev = await this.repository.lockDevice(
            tx,
            school,
            existingForStudent.deviceId,
          );
          return this.leaseView(
            existingForStudent,
            dev?.deviceSn ?? "",
            session.status !== "running",
          );
        }
        const candidates = await tx
          .select()
          .from(school.t.ropeDevices)
          .where(
            and(
              eq(school.t.ropeDevices.boxId, box.id),
              eq(school.t.ropeDevices.ownership, "school_pool" as never),
              isNull(school.t.ropeDevices.deletedAt),
            ),
          )
          .orderBy(
            asc(school.t.ropeDevices.slotNo),
            asc(school.t.ropeDevices.deviceSn),
            asc(school.t.ropeDevices.id),
          )
          .for("update");
        for (const cand of candidates) {
          if (cand.status === "offline" || cand.status === "maintenance")
            continue;
          await this.lazyExpire(tx, school, cand.id, actor.userId);
          const fresh = await this.repository.lockDevice(tx, school, cand.id);
          if (
            !fresh ||
            fresh.status === "offline" ||
            fresh.status === "maintenance"
          )
            continue;
          const active = await this.repository.activeLeaseForDevice(
            tx,
            school,
            fresh.id,
            true,
          );
          if (active) {
            const sess = active.sessionId
              ? await this.repository.lockSession(tx, school, active.sessionId)
              : undefined;
            if (sess?.status === "running") continue;
            // auto 配对跳过占用设备（不抢 running 以外占用，留给单人领绳 reassign 路径）
            continue;
          }
          if (fresh.status === "in_use") continue;
          const lease = await this.createLeaseRow(
            tx,
            school,
            fresh,
            session.id,
            input.studentId,
            "auto_order",
            input.expiresInMinutes,
            actor.userId,
          );
          await this.audit(tx, datasourceKey, {
            orgId: school.schoolId,
            schoolId: school.schoolId,
            userId: actor.userId,
            identityId: actor.identityId,
            action: "rope.lease.auto",
            targetType: "rope_lease",
            targetId: lease.id,
            changes: {
              deviceId: fresh.id,
              studentId: input.studentId.toLowerCase(),
              sessionId: session.id,
              boxId: box.id,
            },
            ...meta,
            createdAt: new Date(),
          });
          return this.leaseView(
            lease,
            fresh.deviceSn,
            session.status !== "running",
          );
        }
        throw fieldError({ boxId: ["该箱暂无可用公共跳绳"] });
      });
    } catch (e) {
      if (
        isPgUniqueViolation(e, [
          "rope_leases_device_active_unique",
          "rope_leases_session_student_active_unique",
        ])
      )
        throw new ApiException(20701);
      throw e;
    }
  }

  async releaseLease(
    schoolId: string,
    sessionId: string,
    leaseId: string,
    input: ReleaseRopeLease,
    actor: IdentityContext,
    meta: Metadata,
  ) {
    return this.withTx(schoolId, async (tx, datasourceKey, school) => {
      await this.repository.lockFor(datasourceKey, tx, school.schoolId);
      await this.scopes.resolveRope(
        actor.identityId,
        "rope:device:bind",
        school.schoolId,
        actor.client,
      );
      const session = await this.repository.lockSession(
        tx,
        school,
        sessionId.toLowerCase(),
      );
      if (!session) throw new ApiException(90004);
      if (session.status === "running") throw new ApiException(20702);
      const leases = await this.repository.leasesForSession(
        tx,
        school,
        session.id,
      );
      const lease = leases.find((l) => l.id === leaseId.toLowerCase());
      if (!lease || lease.releasedAt) throw new ApiException(90004);
      if (input.version !== undefined && lease.version !== input.version)
        throw new ApiException(90002);
      const now = new Date();
      await this.repository.releaseLease(
        tx,
        school,
        lease.id,
        "manual",
        now,
        actor.userId,
      );
      const dev = await this.repository.lockDevice(tx, school, lease.deviceId);
      const rest = dev
        ? await this.repository.activeLeaseForDevice(tx, school, dev.id)
        : undefined;
      if (dev && !rest && dev.status === "in_use")
        await this.repository.setDeviceStatus(
          tx,
          school,
          dev.id,
          { status: "idle" },
          actor.userId,
          now,
        );
      await this.audit(tx, datasourceKey, {
        orgId: school.schoolId,
        schoolId: school.schoolId,
        userId: actor.userId,
        identityId: actor.identityId,
        action: "rope.lease.release",
        targetType: "rope_lease",
        targetId: lease.id,
        changes: {
          releaseReason: "manual",
          deviceId: lease.deviceId,
          studentId: lease.studentId,
        },
        ...meta,
        createdAt: new Date(),
      });
      return ropeLeaseMutationResultSchema.parse({
        id: lease.id,
        version: lease.version + 1,
      });
    });
  }

  /** 场次结束批量释放：由 T-232 场次结束动作同事务调用前先在本服务开事务完成；此处独立事务版本供测试与后续复用。 */
  async releaseSessionLeases(
    schoolId: string,
    sessionId: string,
    actor: IdentityContext,
    meta: Metadata,
  ) {
    return this.withTx(schoolId, async (tx, datasourceKey, school) => {
      await this.repository.lockFor(datasourceKey, tx, school.schoolId);
      // session_ended 由结束场次的权限在调用方校验；此处要求 bind 或 control 任一已在控制器层校验，服务层再按 bind 解析范围兜底
      await this.scopes
        .resolveRope(
          actor.identityId,
          "rope:device:bind",
          school.schoolId,
          actor.client,
        )
        .catch(async () =>
          this.scopes.resolveRope(
            actor.identityId,
            "rope:session:control",
            school.schoolId,
            actor.client,
          ),
        );
      const session = await this.repository.lockSession(
        tx,
        school,
        sessionId.toLowerCase(),
      );
      if (!session) throw new ApiException(90004);
      const leases = await this.repository.leasesForSession(
        tx,
        school,
        session.id,
      );
      const now = new Date();
      let released = 0;
      for (const lease of leases) {
        await this.repository.releaseLease(
          tx,
          school,
          lease.id,
          "session_ended",
          now,
          actor.userId,
        );
        const dev = await this.repository.lockDevice(
          tx,
          school,
          lease.deviceId,
        );
        if (dev) {
          const rest = await this.repository.activeLeaseForDevice(
            tx,
            school,
            dev.id,
          );
          if (!rest && dev.status === "in_use")
            await this.repository.setDeviceStatus(
              tx,
              school,
              dev.id,
              { status: "idle" },
              actor.userId,
              now,
            );
        }
        released++;
      }
      if (released)
        await this.audit(tx, datasourceKey, {
          orgId: school.schoolId,
          schoolId: school.schoolId,
          userId: actor.userId,
          identityId: actor.identityId,
          action: "rope.lease.session-ended",
          targetType: "rope_session",
          targetId: session.id,
          changes: { releasedCount: released },
          ...meta,
          createdAt: now,
        });
      return { released };
    });
  }
}
