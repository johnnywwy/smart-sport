import { randomInt } from "node:crypto";
import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  type CreateRopePkRoom,
  type JoinRopePkRoom,
  type RopePkControl,
  type RopePkPublish,
  type RopePkReady,
  ropePkControlResultSchema,
  ropePkPublishResultSchema,
  ropePkRoomListSchema,
  ropePkRoomSchema,
  ropePkStreamEventSchema,
} from "@smart-sport/contracts";
import { eq } from "drizzle-orm";
import { v7 } from "uuid";
import { ApiException } from "../../../api-response.js";
import { isPgUniqueViolation } from "../../../database/pg-error.js";
import { auditWriter } from "../../../infra/audit/audit-writer.js";
import { TenantService } from "../../../infra/tenant/index.js";
import { ropePkParticipants } from "../../../schema/public.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { IdentityContextService } from "../../platform/identity-context/index.js";
import { SchoolDataScopeService } from "../data-scope/index.js";
import { RopePkRepository } from "./rope-pk.repository.js";
import { RopeSessionRepository } from "./rope-session.repository.js";
import { RopeSessionBroadcastService } from "./rope-session-broadcast.service.js";

type Metadata = { traceId: string; ip: string; userAgent: string };

const MAX_PARTICIPANTS = 8;
const INVITE_TTL_MS = 10 * 60 * 1000;
const versionConflict = () => new ApiException(90002);
const notFound = () => new ApiException(90004);

type RoomRow = Awaited<ReturnType<RopePkRepository["roomById"]>>;
type ParticipantRow = Awaited<
  ReturnType<RopePkRepository["participants"]>
>[number];

/**
 * T-238 跨班/跨校连麦 PK 服务（spec 20 第 4.5 节）。
 * 协调状态只存 public 聚合表；每次写操作后按参与方各自学校库水合聚合
 * （参测人数 = 有成绩记录的去重人数，人均 = 总次数 / 参测人数），
 * 广播与快照只含校名、班级展示名与聚合计数，绝不含学生明细。
 */
@Injectable()
export class RopePkService {
  constructor(
    @Inject(RopePkRepository)
    private readonly pkRepo: RopePkRepository,
    @Inject(RopeSessionRepository)
    private readonly sessions: RopeSessionRepository,
    @Inject(RopeSessionBroadcastService)
    private readonly broadcast: RopeSessionBroadcastService,
    @Inject(SchoolDataScopeService)
    private readonly scopes: SchoolDataScopeService,
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService,
    @Inject(TenantService) private readonly tenants: TenantService,
  ) {}

  private async snapshotActors(actor: IdentityContext) {
    const { context: fresh, revision } = await this.contexts.loadSnapshot(
      actor.identityId,
      actor.client,
    );
    if (
      fresh.userId !== actor.userId ||
      fresh.tokenVersion !== actor.tokenVersion
    )
      throw new ApiException(10005);
    return revision;
  }

  private async assertCurrent(revision: string) {
    if (!(await this.contexts.isCurrent(revision)))
      throw new ServiceUnavailableException("身份权限正在变更，请重试");
  }

  private async resolve(
    actor: IdentityContext,
    permission: string,
    schoolId: string,
  ) {
    return this.scopes.resolveRope(
      actor.identityId,
      permission as never,
      schoolId,
      actor.client,
    );
  }

  private async audit(
    tx: Parameters<typeof auditWriter.write>[0],
    actor: IdentityContext,
    schoolId: string,
    action: string,
    targetId: string,
    changes: Record<string, unknown>,
    meta: Metadata,
  ) {
    await auditWriter.write(tx, {
      userId: actor.userId,
      identityId: actor.identityId,
      orgId: actor.orgId,
      schoolId,
      action,
      targetType: "rope_pk_room",
      targetId,
      changes,
      ...meta,
      createdAt: new Date(),
    });
  }

  private scoreOf(room: NonNullable<RoomRow>, p: ParticipantRow) {
    return room.scoringMode === "total_jumps" ? p.totalJumps : p.avgJumps;
  }

  private decorate(
    room: NonNullable<RoomRow>,
    parts: ParticipantRow[],
    actor: IdentityContext,
    mySchoolId: string | null,
  ) {
    const isHostSchool = room.hostSchoolId === mySchoolId;
    const inviteAlive =
      room.status === "waiting" ||
      room.status === "ready" ||
      room.status === "running" ||
      room.status === "paused";
    const invite =
      isHostSchool && inviteAlive && room.inviteExpiresAt > new Date()
        ? room.inviteCode
        : null;
    const finished = room.status === "finished";
    const best =
      finished && parts.length
        ? Math.max(...parts.map((p) => this.scoreOf(room, p)))
        : null;
    const scoreFor = (p: ParticipantRow) => this.scoreOf(room, p);
    return ropePkRoomSchema.parse({
      id: room.id,
      inviteCode: invite,
      inviteExpiresAt: room.inviteExpiresAt.toISOString(),
      hostSchoolId: room.hostSchoolId,
      hostIdentityId: room.hostIdentityId,
      mode: room.mode,
      scoringMode: room.scoringMode,
      status: room.status,
      serverStartAt: room.serverStartAt?.toISOString() ?? null,
      endedAt: room.endedAt?.toISOString() ?? null,
      version: room.version,
      participants: parts.map((p) => {
        const mine = mySchoolId !== null && p.schoolId === mySchoolId;
        const allowed: string[] = [];
        if (mine && room.status !== "finished" && room.status !== "running")
          allowed.push("ready");
        if (mine && room.status !== "finished") allowed.push("control");
        void scoreFor;
        return {
          id: p.id,
          schoolId: p.schoolId,
          schoolName: p.schoolName,
          sessionId: p.sessionId,
          classDisplayName: p.classDisplayName,
          side: p.side,
          ready: p.ready,
          participantCount: p.participantCount,
          totalJumps: p.totalJumps,
          avgJumps:
            p.participantCount > 0 ? p.totalJumps / p.participantCount : 0,
          isWinner: best !== null && scoreFor(p) === best && best > 0,
          allowedActions: allowed,
        };
      }),
      allowedActions: (() => {
        const actions: string[] = [];
        const isHost = room.hostIdentityId === actor.identityId;
        const isParticipant = parts.some((p) => p.schoolId === mySchoolId);
        if (!isParticipant) return actions;
        if (room.status === "waiting" || room.status === "ready")
          actions.push("ready");
        if (isHost && room.status === "ready") actions.push("start");
        if (room.status === "running") actions.push("pause", "stop");
        if (room.status === "paused") actions.push("resume", "stop");
        if (isHost && room.status === "finished") actions.push("publish");
        return actions;
      })(),
    });
  }

  private async loadRoom(roomId: string) {
    const room = await this.pkRepo.roomById(
      this.pkRepo.dbHandle(),
      roomId.toLowerCase(),
    );
    if (!room) throw notFound();
    const parts = await this.pkRepo.participants(
      this.pkRepo.dbHandle(),
      room.id,
    );
    return { room, parts };
  }

  /** 水合单个参与方：经本校 TenantService 读取本校场次聚合，绝不跨校读学生明细到公开表。 */
  private async hydrateAggregate(part: ParticipantRow): Promise<{
    participantCount: number;
    totalJumps: number;
    avgJumps: number;
  }> {
    const school = await this.tenants.forSchool(part.schoolId);
    const records = await this.sessions.allRecords(
      school as never,
      part.sessionId,
    );
    const totalJumps = records.reduce((sum, r) => sum + r.jumps, 0);
    let participantCount = new Set(records.map((r) => r.studentId)).size;
    if (participantCount === 0) {
      const attendances = await this.sessions.allAttendances(
        school as never,
        part.sessionId,
      );
      const presentCnt = attendances.filter(
        (a) => a.status === "present" || a.status === "late",
      ).length;
      participantCount = presentCnt || part.participantCount;
    }
    return {
      participantCount,
      totalJumps,
      avgJumps:
        participantCount > 0 ? Math.round(totalJumps / participantCount) : 0,
    };
  }

  private async classDisplayNameFor(
    school: Awaited<ReturnType<TenantService["forSchool"]>>,
    session: { classIds: string[] },
  ) {
    const rows = await this.sessions.classRows(
      school.db as never,
      school as never,
      session.classIds,
    );
    if (!rows.length) return "参赛班级";
    return rows
      .map((row) => {
        const r = row as {
          name?: string | null;
          stage: number;
          entryYear: number;
          classNo: number;
        };
        return r.name ?? `${r.stage}年级${r.entryYear}级 ${r.classNo}班`;
      })
      .join("、");
  }

  private async schoolNameFor(schoolId: string) {
    const name = await this.pkRepo.schoolName(this.pkRepo.dbHandle(), schoolId);
    if (!name) throw notFound();
    return name;
  }

  /** 经本校 TenantService 在学校库事务内回写场次 pk_room_id，避免半成品房间无回指。 */
  private async backfillSessionPkRoom(
    schoolId: string,
    sessionId: string,
    roomId: string,
    actor: IdentityContext,
  ) {
    const known = await this.tenants.forSchool(schoolId.toLowerCase());
    const now = new Date();
    const t = known.t.ropeSessions;
    const db = known.db;
    await db
      .update(t)
      .set({
        pkRoomId: roomId,
        updatedBy: actor.userId,
        updatedAt: now,
      })
      .where(eq(t.id, sessionId));
  }

  private async broadcastRoom(roomId: string) {
    try {
      const { room, parts } = await this.loadRoom(roomId);
      const actorLike = {
        identityId: room.hostIdentityId,
      } as IdentityContext;
      const view = this.decorate(room, parts, actorLike, room.hostSchoolId);
      await this.broadcast.publishPk(room.id, {
        type: "room",
        room: view,
        serverTime: new Date().toISOString(),
      });
    } catch {
      // 广播失败不回滚已提交事务；订阅者下一次 snapshot 与后续事件会补齐
    }
  }

  async createRoom(
    input: CreateRopePkRoom,
    actor: IdentityContext,
    meta: Metadata,
  ) {
    const revision = await this.snapshotActors(actor);
    const scope = await this.resolve(
      actor,
      "rope:competition:control",
      input.schoolId,
    );
    const school = await this.tenants.forSchool(scope.schoolId);
    const session = await this.sessions.sessionVisible(
      school.db as never,
      school as never,
      scope as never,
      input.sessionId,
    );
    if (!session) throw notFound();
    const schoolName = await this.schoolNameFor(scope.schoolId);
    const classDisplayName = await this.classDisplayNameFor(school, session);
    const now = new Date();
    const roomId = v7();
    let created: NonNullable<RoomRow> | null = null;
    const expiresAt = new Date(now.getTime() + INVITE_TTL_MS);
    for (let i = 0; i < 10 && !created; i++) {
      const inviteCode = String(randomInt(0, 1_000_000)).padStart(6, "0");
      try {
        created = await this.pkRepo.transaction(async (tx) => {
          const room = await this.pkRepo.insertRoom(tx, {
            id: roomId,
            inviteCode,
            inviteExpiresAt: expiresAt,
            hostSchoolId: scope.schoolId,
            hostIdentityId: actor.identityId,
            mode: input.mode ?? session.mode,
            scoringMode: input.scoringMode,
            status: "waiting",
            createdBy: actor.userId,
            updatedBy: actor.userId,
            createdAt: now,
            updatedAt: now,
          });
          await this.pkRepo.insertParticipant(tx, {
            id: v7(),
            roomId: room.id,
            schoolId: scope.schoolId,
            schoolName,
            sessionId: session.id,
            classDisplayName,
            side: "red",
            ready: false,
            participantCount: 0,
            totalJumps: 0,
            avgJumps: 0,
            isWinner: false,
            createdBy: actor.userId,
            updatedBy: actor.userId,
            createdAt: now,
            updatedAt: now,
          });
          await this.audit(
            tx,
            actor,
            scope.schoolId,
            "rope.pk.create",
            room.id,
            {
              inviteExpiresAt: expiresAt.toISOString(),
              scoringMode: input.scoringMode,
            },
            meta,
          );
          return room;
        });
      } catch (error) {
        if (isPgUniqueViolation(error)) continue;
        throw error;
      }
    }
    if (!created)
      throw new ServiceUnavailableException("邀请码生成失败，请重试");
    await this.assertCurrent(revision);
    await this.backfillSessionPkRoom(
      scope.schoolId,
      session.id,
      created.id,
      actor,
    );
    const { room, parts } = await this.loadRoom(created.id);
    void this.broadcastRoom(created.id);
    return this.decorate(room, parts, actor, scope.schoolId);
  }

  async joinRoom(
    input: JoinRopePkRoom,
    actor: IdentityContext,
    meta: Metadata,
  ) {
    const revision = await this.snapshotActors(actor);
    const scope = await this.resolve(
      actor,
      "rope:competition:control",
      input.schoolId,
    );
    const school = await this.tenants.forSchool(scope.schoolId);
    const session = await this.sessions.sessionVisible(
      school.db as never,
      school as never,
      scope as never,
      input.sessionId,
    );
    if (!session) throw notFound();
    const schoolName = await this.schoolNameFor(scope.schoolId);
    const inviteCode = input.inviteCode.trim();
    const room = await this.pkRepo.roomByInvite(
      this.pkRepo.dbHandle(),
      inviteCode,
    );
    if (!room) throw new ApiException(20705);
    if (room.status !== "waiting" && room.status !== "ready")
      throw new ApiException(20708);
    const classDisplayName = await this.classDisplayNameFor(school, session);
    const now = new Date();
    let joined: ParticipantRow | null = null;
    try {
      joined = await this.pkRepo.transaction(async (tx) => {
        const locked = await this.pkRepo.lockRoom(tx, room.id);
        if (!locked) throw new ApiException(20705);
        if (locked.status !== "waiting" && locked.status !== "ready")
          throw new ApiException(20708);
        if (locked.inviteExpiresAt <= now) throw new ApiException(20705);
        const parts = await this.pkRepo.lockParticipants(tx, locked.id);
        if (
          parts.some(
            (p) => p.schoolId === scope.schoolId && p.sessionId === session.id,
          )
        )
          throw new ApiException(20708);
        if (parts.length >= MAX_PARTICIPANTS) throw new ApiException(20708);
        const side: "red" | "blue" = parts.length % 2 === 1 ? "blue" : "red";
        // 2 班红蓝对决：第二位定为 blue；3+ 班按加入顺序红蓝交替仅作展示分组
        const row = await this.pkRepo.insertParticipant(tx, {
          id: v7(),
          roomId: locked.id,
          schoolId: scope.schoolId,
          schoolName,
          sessionId: session.id,
          classDisplayName,
          side: parts.length === 0 ? "red" : side,
          ready: false,
          participantCount: 0,
          totalJumps: 0,
          avgJumps: 0,
          isWinner: false,
          createdBy: actor.userId,
          updatedBy: actor.userId,
          createdAt: now,
          updatedAt: now,
        });
        await this.audit(
          tx,
          actor,
          scope.schoolId,
          "rope.pk.join",
          locked.id,
          {
            sessionId: session.id,
          },
          meta,
        );
        return row;
      });
    } catch (error) {
      if (isPgUniqueViolation(error)) throw new ApiException(20708);
      throw error;
    }
    if (!joined) throw new ApiException(20708);
    await this.assertCurrent(revision);
    void this.broadcastRoom(room.id);
    const loaded = await this.loadRoom(room.id);
    return this.decorate(loaded.room, loaded.parts, actor, scope.schoolId);
  }

  async setReady(
    roomId: string,
    input: RopePkReady,
    actor: IdentityContext,
    meta: Metadata,
  ) {
    const revision = await this.snapshotActors(actor);
    await this.resolve(actor, "rope:competition:control", input.schoolId);
    const now = new Date();
    await this.pkRepo.transaction(async (tx) => {
      const room = await this.pkRepo.lockRoom(tx, roomId.toLowerCase());
      if (!room) throw notFound();
      if (input.version !== undefined && input.version !== room.version)
        throw versionConflict();
      if (room.status === "running" || room.status === "finished")
        throw new ApiException(20704);
      const parts = await this.pkRepo.lockParticipants(tx, room.id);
      const mine = parts.find(
        (p) =>
          p.schoolId === input.schoolId.toLowerCase() &&
          p.sessionId === input.sessionId,
      );
      if (!mine) throw notFound();
      // 写路径再校验：本校场次范围（经 scope 水合在事务外已做，此处以参与方存在性收口）
      await this.pkRepo.updateParticipant(tx, mine.id, {
        ready: input.ready,
        updatedBy: actor.userId,
        updatedAt: now,
        version: mine.version + 1,
      });
      const nextParts = parts.map((p) =>
        p.id === mine.id ? { ...p, ready: input.ready } : p,
      );
      const allReady = nextParts.length > 0 && nextParts.every((p) => p.ready);
      const nextStatus = allReady ? "ready" : "waiting";
      if (nextStatus !== room.status) {
        await this.pkRepo.updateRoom(tx, room.id, {
          status: nextStatus,
          updatedBy: actor.userId,
          updatedAt: now,
          version: room.version + 1,
        });
      }
      await this.audit(
        tx,
        actor,
        input.schoolId,
        "rope.pk.ready",
        room.id,
        {
          ready: input.ready,
          status: nextStatus,
        },
        meta,
      );
    });
    await this.assertCurrent(revision);
    void this.broadcastRoom(roomId.toLowerCase());
    const loaded = await this.loadRoom(roomId);
    return this.decorate(loaded.room, loaded.parts, actor, input.schoolId);
  }

  async control(
    roomId: string,
    input: RopePkControl,
    actor: IdentityContext,
    meta: Metadata,
  ) {
    const revision = await this.snapshotActors(actor);
    await this.resolve(actor, "rope:competition:control", input.schoolId);
    const now = new Date();
    let resultStatus = "";
    let resultVersion = 0;
    await this.pkRepo.transaction(async (tx) => {
      const room = await this.pkRepo.lockRoom(tx, roomId.toLowerCase());
      if (!room) throw notFound();
      if (input.version !== undefined && input.version !== room.version)
        throw versionConflict();
      const parts = await this.pkRepo.lockParticipants(tx, room.id);
      const isHost = room.hostIdentityId === actor.identityId;
      const isParticipant = parts.some(
        (p) =>
          p.schoolId === input.schoolId.toLowerCase() &&
          (!input.sessionId || p.sessionId === input.sessionId),
      );
      if (!isParticipant) throw notFound();
      let nextStatus = room.status;
      if (input.command === "START") {
        if (!isHost) throw new ApiException(11101);
        if (!(parts.length > 0 && parts.every((p) => p.ready)))
          throw new ApiException(20704);
        if (room.status !== "ready" && room.status !== "waiting")
          throw new ApiException(20704);
        nextStatus = "running";
      } else if (input.command === "PAUSE") {
        if (room.status !== "running") throw new ApiException(20704);
        nextStatus = "paused";
      } else if (input.command === "RESUME") {
        if (room.status !== "paused") throw new ApiException(20704);
        nextStatus = "running";
      } else if (input.command === "STOP") {
        if (room.status === "finished") throw new ApiException(20704);
        nextStatus = "finished";
      }
      const patch: Partial<typeof room> = {
        status: nextStatus,
        updatedBy: actor.userId,
        updatedAt: now,
        version: room.version + 1,
      };
      if (input.command === "START" && !room.serverStartAt)
        patch.serverStartAt = now;
      if (input.command === "STOP") patch.endedAt = now;
      const updated = await this.pkRepo.updateRoom(tx, room.id, patch);
      if (!updated) throw notFound();
      resultVersion = updated.version;
      resultStatus = updated.status;
      await this.audit(
        tx,
        actor,
        input.schoolId,
        "rope.pk.control",
        room.id,
        {
          command: input.command,
          status: [room.status, nextStatus],
        },
        meta,
      );
    });
    await this.assertCurrent(revision);
    void this.broadcastRoom(roomId.toLowerCase());
    const loaded = await this.loadRoom(roomId);
    const view = this.decorate(
      loaded.room,
      loaded.parts,
      actor,
      input.schoolId,
    );
    return ropePkControlResultSchema.parse({
      id: loaded.room.id,
      version: resultVersion || loaded.room.version,
      status: resultStatus || loaded.room.status,
      command: input.command,
      serverTime: now.toISOString(),
      room: view,
    });
  }

  async publish(
    roomId: string,
    input: RopePkPublish,
    actor: IdentityContext,
    meta: Metadata,
  ) {
    const revision = await this.snapshotActors(actor);
    await this.resolve(actor, "rope:competition:publish", input.schoolId);
    const now = new Date();
    await this.pkRepo.transaction(async (tx) => {
      const room = await this.pkRepo.lockRoom(tx, roomId.toLowerCase());
      if (!room) throw notFound();
      if (room.hostIdentityId !== actor.identityId)
        throw new ApiException(11101);
      if (input.version !== undefined && input.version !== room.version)
        throw versionConflict();
      if (room.status !== "finished") throw new ApiException(20704);
      await this.audit(
        tx,
        actor,
        input.schoolId,
        "rope.pk.publish",
        room.id,
        {
          status: "finished",
        },
        meta,
      );
    });
    await this.assertCurrent(revision);
    const loaded = await this.loadRoom(roomId);
    void this.broadcastRoom(roomId.toLowerCase());
    return ropePkPublishResultSchema.parse({
      id: loaded.room.id,
      version: loaded.room.version,
      status: "finished",
      serverTime: now.toISOString(),
      room: this.decorate(loaded.room, loaded.parts, actor, input.schoolId),
    });
  }

  async snapshot(roomId: string, actor: IdentityContext) {
    const { room, parts } = await this.loadRoom(roomId);
    // 读路径水合：实时聚合（人均随成绩变化），不回写公开表以外的学生明细
    const hydrated = await Promise.all(
      parts.map(async (p) => {
        try {
          const agg = await this.hydrateAggregate(p);
          return { ...p, ...agg };
        } catch {
          return p;
        }
      }),
    );
    return ropePkStreamEventSchema.parse({
      type: "snapshot",
      room: this.decorate(room, hydrated, actor, actor.orgId),
      serverTime: new Date().toISOString(),
    });
  }

  async listRooms(actor: IdentityContext, schoolId: string) {
    const viewPerm = actor.permissions.has("rope:competition:view")
      ? "rope:competition:view"
      : "rope:competition:control";
    await this.resolve(actor, viewPerm, schoolId);
    const rows = await this.pkRepo.listRoomsBySchool(schoolId);
    const items = rows.map(({ room, parts }) =>
      this.decorate(room, parts, actor, schoolId),
    );
    return ropePkRoomListSchema.parse({ items, total: items.length });
  }

  async getRoom(roomId: string, actor: IdentityContext, schoolId?: string) {
    const { room, parts } = await this.loadRoom(roomId);
    const mine = parts.find((p) => p.schoolId === (schoolId ?? actor.orgId));
    if (!mine && room.hostIdentityId !== actor.identityId) throw notFound();
    const hydrated = await Promise.all(
      parts.map(async (p) => {
        try {
          return { ...p, ...(await this.hydrateAggregate(p)) };
        } catch {
          return p;
        }
      }),
    );
    return this.decorate(room, hydrated, actor, schoolId ?? actor.orgId);
  }

  async refreshAggregates(roomId: string) {
    const { parts } = await this.loadRoom(roomId);
    const now = new Date();
    for (const part of parts) {
      const agg = await this.hydrateAggregate(part);
      await this.pkRepo.transaction(async (tx) => {
        await this.pkRepo.updateParticipant(tx, part.id, {
          participantCount: agg.participantCount,
          totalJumps: agg.totalJumps,
          avgJumps: agg.avgJumps,
          updatedAt: now,
          version: part.version + 1,
        });
      });
    }
    void this.broadcastRoom(roomId);
  }

  pkStream(roomId: string) {
    return this.broadcast.pkStream(roomId);
  }

  /**
   * T-240 大屏免登订阅校验：凭据方必须用已授权投屏令牌绑定的
   * (schoolId, sessionId) 命中本房参赛席之一，否则 404 不泄露房间存在与否。
   * 返回恒不含邀请码的聚合视图（decorate 传 mySchoolId=null）。
   */
  async screenRoomSnapshot(
    roomId: string,
    binding: { schoolId: string; sessionId: string },
  ) {
    const { room, parts } = await this.loadRoom(roomId);
    const mine = parts.find(
      (p) =>
        p.schoolId === binding.schoolId.toLowerCase() &&
        p.sessionId === binding.sessionId.toLowerCase(),
    );
    if (!mine) throw notFound();
    const hydrated = await Promise.all(
      parts.map(async (p) => {
        try {
          return { ...p, ...(await this.hydrateAggregate(p)) };
        } catch {
          return p;
        }
      }),
    );
    const actorLike = {
      identityId: room.hostIdentityId,
    } as IdentityContext;
    return ropePkStreamEventSchema.parse({
      type: "snapshot",
      room: this.decorate(room, hydrated, actorLike, null),
      serverTime: new Date().toISOString(),
    });
  }

  /** 登记与消费都重验 publish 权限、应用状态、参赛归属及本校场次范围。 */
  async authorizeReport(
    roomId: string,
    schoolId: string,
    actor: IdentityContext,
  ) {
    const revision = await this.snapshotActors(actor);
    const scope = await this.resolve(
      actor,
      "rope:competition:publish",
      schoolId,
    );
    const { room, parts } = await this.loadRoom(roomId);
    const mine = parts.find((p) => p.schoolId === scope.schoolId);
    if (!mine) throw notFound();
    const school = await this.tenants.forSchool(scope.schoolId);
    if (
      !(await this.sessions.reportSessionVisible(school, scope, mine.sessionId))
    )
      throw notFound();
    await this.assertCurrent(revision);
    return { room, parts, revision };
  }

  /** T-240 战报导出取数仅含聚合数据，不把其他参赛学校的学生明细下发。 */
  async reportRows(roomId: string, schoolId: string, actor: IdentityContext) {
    const { room, parts, revision } = await this.authorizeReport(
      roomId,
      schoolId,
      actor,
    );
    const hydrated = await Promise.all(
      parts.map(async (p) => {
        try {
          return { ...p, ...(await this.hydrateAggregate(p)) };
        } catch {
          return p;
        }
      }),
    );
    await this.assertCurrent(revision);
    const view = this.decorate(room, hydrated, actor, schoolId.toLowerCase());
    return { room: view, rows: view.participants };
  }

  // 供集成测试与运维直接水合单场
  async hydrateParticipant(participantId: string) {
    const db = this.pkRepo.dbHandle();
    const rows = await db
      .select()
      .from(ropePkParticipants)
      .where(eq(ropePkParticipants.id, participantId));
    const part = rows[0];
    if (!part) throw notFound();
    return this.hydrateAggregate(part as never);
  }
}
