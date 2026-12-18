import { Inject, Injectable } from "@nestjs/common";
import { and, asc, desc, eq, gt, inArray, isNull, or } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { DRIZZLE } from "../../../database/registry.js";
import type { SchoolTransaction } from "../../../infra/tenant/school-write.repository.js";
import {
  organizations,
  ropePkParticipants,
  ropePkRooms,
} from "../../../schema/public.js";

export type RopePkRoomRow = typeof ropePkRooms.$inferSelect;
export type RopePkParticipantRow = typeof ropePkParticipants.$inferSelect;

type Tx =
  | Pick<NodePgDatabase, "select" | "insert" | "update">
  | SchoolTransaction;

/**
 * T-238 PK 公开协调仓储：只读写 public 聚合表；
 * 学校库场次聚合（人数/总次数）由 RopePkService 经 TenantService 水合后回写。
 */
@Injectable()
export class RopePkRepository {
  constructor(@Inject(DRIZZLE) private readonly db: NodePgDatabase) {}

  transaction<T>(run: (tx: SchoolTransaction) => Promise<T>) {
    return this.db.transaction(run);
  }

  async schoolName(db: Tx, schoolId: string) {
    const row = (
      await db
        .select({ name: organizations.name })
        .from(organizations)
        .where(
          and(eq(organizations.id, schoolId), isNull(organizations.deletedAt)),
        )
    )[0];
    return row?.name ?? null;
  }

  async roomById(db: Tx, id: string) {
    return (
      await db
        .select()
        .from(ropePkRooms)
        .where(and(eq(ropePkRooms.id, id), isNull(ropePkRooms.deletedAt)))
    )[0];
  }

  async listRoomsBySchool(schoolId: string, limit = 50) {
    const joinedRows = await this.db
      .select({ roomId: ropePkParticipants.roomId })
      .from(ropePkParticipants)
      .where(
        and(
          eq(ropePkParticipants.schoolId, schoolId),
          isNull(ropePkParticipants.deletedAt),
        ),
      );
    const joinedIds = [...new Set(joinedRows.map((r) => r.roomId))];
    const cond = joinedIds.length
      ? or(
          eq(ropePkRooms.hostSchoolId, schoolId),
          inArray(ropePkRooms.id, joinedIds),
        )
      : eq(ropePkRooms.hostSchoolId, schoolId);
    const rooms = await this.db
      .select()
      .from(ropePkRooms)
      .where(and(cond, isNull(ropePkRooms.deletedAt)))
      .orderBy(desc(ropePkRooms.createdAt))
      .limit(limit);
    if (!rooms.length) return [];
    const roomIds = rooms.map((r) => r.id);
    const allParts = await this.db
      .select()
      .from(ropePkParticipants)
      .where(
        and(
          inArray(ropePkParticipants.roomId, roomIds),
          isNull(ropePkParticipants.deletedAt),
        ),
      )
      .orderBy(asc(ropePkParticipants.createdAt), asc(ropePkParticipants.id));
    const partsByRoom = new Map<string, RopePkParticipantRow[]>();
    for (const p of allParts) {
      const list = partsByRoom.get(p.roomId) ?? [];
      list.push(p);
      partsByRoom.set(p.roomId, list);
    }
    return rooms.map((room) => ({
      room,
      parts: partsByRoom.get(room.id) ?? [],
    }));
  }

  async lockRoom(tx: SchoolTransaction, id: string) {
    return (
      await tx
        .select()
        .from(ropePkRooms)
        .where(and(eq(ropePkRooms.id, id), isNull(ropePkRooms.deletedAt)))
        .for("update")
    )[0];
  }

  async roomByInvite(db: Tx, inviteCode: string) {
    const now = new Date();
    return (
      await db
        .select()
        .from(ropePkRooms)
        .where(
          and(
            eq(ropePkRooms.inviteCode, inviteCode),
            isNull(ropePkRooms.deletedAt),
            gt(ropePkRooms.inviteExpiresAt, now),
          ),
        )
        .orderBy(asc(ropePkRooms.createdAt))
    )[0];
  }

  async inviteExists(inviteCode: string) {
    const now = new Date();
    const rows = await this.db
      .select({ id: ropePkRooms.id })
      .from(ropePkRooms)
      .where(
        and(
          eq(ropePkRooms.inviteCode, inviteCode),
          isNull(ropePkRooms.deletedAt),
          gt(ropePkRooms.inviteExpiresAt, now),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  async participants(db: Tx, roomId: string) {
    return db
      .select()
      .from(ropePkParticipants)
      .where(
        and(
          eq(ropePkParticipants.roomId, roomId),
          isNull(ropePkParticipants.deletedAt),
        ),
      )
      .orderBy(asc(ropePkParticipants.createdAt), asc(ropePkParticipants.id));
  }

  async participantBySession(
    db: Tx,
    roomId: string,
    schoolId: string,
    sessionId: string,
  ) {
    return (
      await db
        .select()
        .from(ropePkParticipants)
        .where(
          and(
            eq(ropePkParticipants.roomId, roomId),
            eq(ropePkParticipants.schoolId, schoolId),
            eq(ropePkParticipants.sessionId, sessionId),
            isNull(ropePkParticipants.deletedAt),
          ),
        )
    )[0];
  }

  async lockParticipants(tx: SchoolTransaction, roomId: string) {
    return tx
      .select()
      .from(ropePkParticipants)
      .where(
        and(
          eq(ropePkParticipants.roomId, roomId),
          isNull(ropePkParticipants.deletedAt),
        ),
      )
      .orderBy(asc(ropePkParticipants.createdAt), asc(ropePkParticipants.id))
      .for("update");
  }

  async insertRoom(
    tx: SchoolTransaction,
    values: typeof ropePkRooms.$inferInsert,
  ) {
    const [row] = await tx.insert(ropePkRooms).values(values).returning();
    if (!row) throw new Error("PK 房间插入失败");
    return row;
  }

  async insertParticipant(
    tx: SchoolTransaction,
    values: typeof ropePkParticipants.$inferInsert,
  ) {
    const [row] = await tx
      .insert(ropePkParticipants)
      .values(values)
      .returning();
    if (!row) throw new Error("PK 参与方插入失败");
    return row;
  }

  async updateRoom(
    tx: SchoolTransaction,
    id: string,
    patch: Partial<typeof ropePkRooms.$inferInsert>,
  ) {
    const [row] = await tx
      .update(ropePkRooms)
      .set(patch)
      .where(eq(ropePkRooms.id, id))
      .returning();
    return row;
  }

  async updateParticipant(
    tx: SchoolTransaction,
    id: string,
    patch: Partial<typeof ropePkParticipants.$inferInsert>,
  ) {
    const [row] = await tx
      .update(ropePkParticipants)
      .set(patch)
      .where(eq(ropePkParticipants.id, id))
      .returning();
    return row;
  }

  dbHandle() {
    return this.db;
  }
}
