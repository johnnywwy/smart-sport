import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  type CreateRopeSession,
  createRopeSessionSchema,
  type RopeControl,
  type RopeScoreSyncResult,
  type RopeScreenRemote,
  type RopeScreenRemoteResult,
  type RopeSessionListQuery,
  type RopeTelemetry,
  ropeAttendanceListSchema,
  ropeAttendanceMutationResultSchema,
  ropeAttendanceSchema,
  ropeControlResultSchema,
  ropeGuardianRecordsQuerySchema,
  ropeGuardianRecordsSchema,
  ropePublishResultSchema,
  ropeRecordListSchema,
  ropeRecordSchema,
  ropeScoreSyncResultSchema,
  ropeScreenAuthorizeResultSchema,
  ropeScreenRemoteResultSchema,
  ropeScreenStreamEventSchema,
  ropeSessionListSchema,
  ropeSessionMutationResultSchema,
  ropeSessionSchema,
  ropeStudentRecordsSchema,
  ropeStudentSessionsSchema,
  type SubmitRopeAttendance,
  type SyncRopeScores,
  scoreLevelForScore,
  type UpdateRopeSession,
  updateRopeSessionSchema,
} from "@smart-sport/contracts";
import { eq, sql } from "drizzle-orm";
import { v7 } from "uuid";
import { ApiException } from "../../../api-response.js";
import { isPgUniqueViolation } from "../../../database/pg-error.js";
import { TenantService } from "../../../infra/tenant/index.js";
import { FilesService } from "../../foundation/files/index.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { IdentityContextService } from "../../platform/identity-context/index.js";
import { GuardianLinksRepository } from "../../platform/mobile/index.js";
import { SchoolDataScopeService } from "../data-scope/index.js";
import { ScoresRepository } from "../scores/index.js";
import { SportsRepository } from "../sports/index.js";
import { FaceRecognitionProvider } from "./face-recognition.provider.js";
import { RopeRepository, type RopeScope } from "./rope.repository.js";
import { RopeScreenStore } from "./rope-screen.store.js";
import { RopeSessionRepository } from "./rope-session.repository.js";
import { RopeSessionBroadcastService } from "./rope-session-broadcast.service.js";

type Metadata = { traceId: string; ip: string; userAgent: string };

const fieldError = (fields: Record<string, string[]>) =>
  new ApiException(90001, { fields });
const versionConflict = () => new ApiException(90002);

const TRANSITIONS: Record<string, { from: string[]; to: string }> = {
  READY: { from: ["draft"], to: "ready" },
  START: { from: ["ready", "draft", "paused"], to: "running" },
  PAUSE: { from: ["running"], to: "paused" },
  RESUME: { from: ["paused"], to: "running" },
  STOP: { from: ["running", "paused", "ready", "draft"], to: "finished" },
  FINISH: { from: ["running", "paused", "ready", "draft"], to: "finished" },
  LOCK: { from: ["finished"], to: "locked" },
};

@Injectable()
export class RopeSessionService {
  constructor(
    @Inject(RopeSessionRepository)
    private readonly sessions: RopeSessionRepository,
    @Inject(RopeRepository) private readonly ropeRepo: RopeRepository,
    @Inject(RopeSessionBroadcastService)
    private readonly broadcast: RopeSessionBroadcastService,
    @Inject(FaceRecognitionProvider)
    private readonly face: FaceRecognitionProvider,
    @Inject(FilesService) private readonly files: FilesService,
    @Inject(SchoolDataScopeService)
    private readonly scopes: SchoolDataScopeService,
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService,
    @Inject(TenantService) private readonly tenants: TenantService,
    @Inject(RopeScreenStore) private readonly screenStore: RopeScreenStore,
    @Inject(ScoresRepository)
    private readonly scoreRepo: ScoresRepository,
    @Inject(SportsRepository) private readonly sportRepo: SportsRepository,
    @Inject(GuardianLinksRepository)
    private readonly guardianLinks: GuardianLinksRepository,
  ) {}

  private whole(scope: RopeScope) {
    const sel = scope.selection;
    return (
      sel.grades === undefined &&
      sel.classIds === undefined &&
      sel.collegeIds === undefined
    );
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

  private async withTx<T>(
    schoolId: string,
    run: (
      tx: Parameters<RopeRepository["transactionFor"]>[1] extends (
        tx: infer T,
      ) => unknown
        ? T
        : never,
      datasourceKey: string,
      school: Awaited<ReturnType<typeof this.tenants.forSchool>>,
    ) => Promise<T>,
  ): Promise<T> {
    const known = await this.tenants.forSchool(schoolId.toLowerCase());
    return this.ropeRepo.transactionFor(known.datasourceKey, async (tx) => {
      const school = await this.tenants.forSchoolTransaction(
        tx,
        known.schoolId,
      );
      return run(tx as never, known.datasourceKey, school as never);
    });
  }

  private async audit(
    tx: never,
    datasourceKey: string,
    input: Parameters<RopeRepository["auditWrite"]>[2],
  ) {
    return this.ropeRepo.auditWrite(tx, datasourceKey, input);
  }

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

  /** 行政班行是否命中当前范围：whole 直通；否则 classIds 直命中或年级/学院命中。 */
  private classInScope(
    scope: RopeScope,
    cls: {
      id: string;
      stage: number;
      entryYear: number;
      collegeId?: string | null;
    },
    academicStartYear?: number,
  ) {
    if (this.whole(scope)) return true;
    const sel = scope.selection;
    if ((sel.classIds ?? []).includes(cls.id)) return true;
    if (cls.collegeId && (sel.collegeIds ?? []).includes(cls.collegeId))
      return true;
    if (academicStartYear !== undefined && sel.grades?.length) {
      const ordinal = academicStartYear - cls.entryYear + 1;
      const code = cls.stage * 10 + ordinal;
      if (ordinal >= 1 && sel.grades.includes(code)) return true;
    }
    return false;
  }

  private async sessionClassesInScope(
    db: never,
    school: Awaited<ReturnType<typeof this.tenants.forSchool>>,
    scope: RopeScope,
    sessionClassIds: readonly string[],
    academicStartYear?: number,
  ) {
    if (this.whole(scope)) return true;
    if (!sessionClassIds.length) return false;
    const rows = await this.sessions.classRows(
      db,
      school as never,
      sessionClassIds,
    );
    return rows.some((row) =>
      this.classInScope(scope, row as never, academicStartYear),
    );
  }

  private async visibleSession(
    db: never,
    school: Awaited<ReturnType<typeof this.tenants.forSchool>>,
    scope: RopeScope,
    sessionId: string,
    actor: IdentityContext,
  ) {
    const session = await this.sessions.sessionVisible(
      db,
      school as never,
      scope,
      sessionId.toLowerCase(),
    );
    if (!session) throw new ApiException(90004);
    const studentRows =
      actor.identityType === "student" || actor.identityType === "parent"
        ? await this.ropeRepo.studentRowsForUser(school as never, actor.userId)
        : undefined;
    if (studentRows !== undefined) {
      if (!studentRows.length) throw new ApiException(90004);
      const own = await this.sessions.studentClassIds(
        db,
        school as never,
        studentRows,
      );
      const ownClassIds = new Set(own.map((r) => r.classId));
      if (!session.classIds.some((id) => ownClassIds.has(id)))
        throw new ApiException(90004);
      return session;
    }
    const yearStart = await this.academicStartYear(
      school as never,
      session.academicYearId,
    );
    if (
      !(await this.sessionClassesInScope(
        db,
        school,
        scope,
        session.classIds,
        yearStart,
      ))
    )
      throw new ApiException(90004);
    return session;
  }

  private async academicStartYear(
    school: Awaited<ReturnType<typeof this.tenants.forSchool>>,
    academicYearId: string,
  ) {
    void school;
    void academicYearId;
    return undefined;
  }

  private sessionView(
    row: {
      id: string;
      academicYearId: string;
      semesterId: string;
      sessionType: string;
      title: string;
      mode: string;
      targetValue: number | null;
      classIds: string[];
      pkRoomId: string | null;
      competitionRule: unknown;
      status: string;
      serverStartAt: Date | null;
      endedAt: Date | null;
      createdBy: string | null;
      version: number;
    },
    counts: { attendance: number; present: number; records: number },
    allowedActions: string[],
  ) {
    return ropeSessionSchema.parse({
      id: row.id,
      academicYearId: row.academicYearId,
      semesterId: row.semesterId,
      sessionType: row.sessionType,
      title: row.title,
      mode: row.mode,
      targetValue: row.targetValue,
      classIds: [...row.classIds],
      pkRoomId: row.pkRoomId,
      competitionRule:
        row.competitionRule &&
        typeof row.competitionRule === "object" &&
        !Array.isArray(row.competitionRule)
          ? (row.competitionRule as Record<string, unknown>)
          : {},
      status: row.status,
      serverStartAt: row.serverStartAt?.toISOString() ?? null,
      endedAt: row.endedAt?.toISOString() ?? null,
      createdBy: row.createdBy,
      version: row.version,
      attendanceCount: counts.attendance,
      presentCount: counts.present,
      recordCount: counts.records,
      allowedActions,
    });
  }

  async list(
    schoolId: string,
    query: RopeSessionListQuery,
    actor: IdentityContext,
  ) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const revision = await this.snapshotActors(actor);
      try {
        const scope = await this.resolve(actor, "rope:session:view", schoolId);
        const school = await this.tenants.forSchool(scope.schoolId);
        const studentRows =
          actor.identityType === "student" || actor.identityType === "parent"
            ? await this.ropeRepo.studentRowsForUser(
                school as never,
                actor.userId,
              )
            : undefined;
        const result = await this.sessions.sessionList(
          school as never,
          scope,
          query,
        );
        const visible: typeof result.items = [];
        const studentClassIds = studentRows?.length
          ? new Set(
              (
                await this.sessions.studentClassIds(
                  school.db as never,
                  school as never,
                  studentRows,
                )
              ).map((r) => r.classId),
            )
          : undefined;
        for (const row of result.items) {
          if (studentRows !== undefined) {
            if (
              studentClassIds?.size &&
              row.classIds.some((id) => studentClassIds.has(id))
            )
              visible.push(row);
            continue;
          }
          if (this.whole(scope)) {
            visible.push(row);
            continue;
          }
          const classes = await this.sessions.classRows(
            school.db as never,
            school as never,
            row.classIds,
          );
          if (classes.some((cls) => this.classInScope(scope, cls as never)))
            visible.push(row);
        }
        const caps = await this.capabilities(actor, schoolId);
        const counts = await this.sessions.countsBySession(
          school as never,
          visible.map((row) => row.id),
        );
        if (await this.contexts.isCurrent(revision))
          return ropeSessionListSchema.parse({
            total: visible.length,
            page: query.page,
            pageSize: query.pageSize,
            items: visible.map((row) =>
              this.sessionView(
                row as never,
                counts.get(row.id) ?? {
                  attendance: 0,
                  present: 0,
                  records: 0,
                },
                [
                  ...(caps.update ? ["update"] : []),
                  ...(caps.attendance ? ["attendance"] : []),
                  ...(caps.control ? ["control"] : []),
                ] as string[],
              ),
            ),
          });
      } catch (e) {
        if (await this.contexts.isCurrent(revision)) throw e;
      }
    }
    throw new ServiceUnavailableException("场次访问权限正在变更，请重试");
  }

  private async capabilities(actor: IdentityContext, schoolId: string) {
    const check = async (permission: string) => {
      try {
        await this.resolve(actor, permission, schoolId);
        return true;
      } catch (e) {
        if (
          !(e instanceof ApiException) ||
          ![11101, 90004, 13001, 13002, 13003].includes(e.code)
        )
          throw e;
        return false;
      }
    };
    return {
      update: await check("rope:session:update"),
      attendance: await check("rope:session:update"),
      control: await check("rope:session:control"),
    };
  }

  async read(schoolId: string, id: string, actor: IdentityContext) {
    const scope = await this.resolve(actor, "rope:session:view", schoolId);
    const school = await this.tenants.forSchool(scope.schoolId);
    const row = await this.visibleSession(
      school.db as never,
      school,
      scope,
      id,
      actor,
    );
    const caps = await this.capabilities(actor, schoolId);
    return this.sessionView(
      row as never,
      await this.realCounts(school, row.id),
      [
        ...(caps.update ? ["update"] : []),
        ...(caps.attendance ? ["attendance"] : []),
        ...(caps.control ? ["control"] : []),
      ] as string[],
    );
  }

  private async realCounts(
    school: Awaited<ReturnType<typeof this.tenants.forSchool>>,
    sessionId: string,
  ) {
    const att = await this.sessions.attendanceList(school as never, sessionId, {
      page: 1,
      pageSize: 1,
    });
    const rec = await this.sessions.recordList(school as never, sessionId, {
      page: 1,
      pageSize: 1,
    });
    const all = await this.sessions.allAttendances(school as never, sessionId);
    return {
      attendance: att.total,
      present: all.filter((a) => a.status === "present" || a.status === "late")
        .length,
      records: rec.total,
    };
  }

  private async assertClassesUsable(
    tx: never,
    school: Awaited<ReturnType<typeof this.tenants.forSchool>>,
    scope: RopeScope,
    classIds: readonly string[],
  ) {
    if (!classIds.length) throw fieldError({ classIds: ["至少选择一个班级"] });
    const rows = await this.sessions.classRows(tx, school as never, classIds);
    if (rows.length !== new Set(classIds).size)
      throw fieldError({ classIds: ["班级不存在或已删除"] });
    const missing = classIds.filter(
      (id) =>
        !rows.some(
          (row) => this.classInScope(scope, row as never) || this.whole(scope),
        ),
    );
    if (missing.length) throw new ApiException(20707);
  }

  async create(
    schoolId: string,
    input: CreateRopeSession,
    actor: IdentityContext,
    meta: Metadata,
  ) {
    const parsed = createRopeSessionSchema.parse(input);
    const revision = await this.snapshotActors(actor);
    const result = await this.withTx(
      schoolId,
      async (tx, datasourceKey, school) => {
        const scope = await this.resolve(
          actor,
          "rope:session:create",
          schoolId,
        );
        await this.ropeRepo.lockFor(
          datasourceKey,
          tx as never,
          school.schoolId,
        );
        await this.assertClassesUsable(
          tx as never,
          school,
          scope,
          parsed.classIds,
        );
        const id = v7();
        const now = new Date();
        const t = school.t.ropeSessions;
        const [row] = await (
          tx as never as {
            insert: (table: unknown) => {
              values: (value: unknown) => {
                returning: () => Promise<unknown[]>;
              };
            };
          }
        )
          .insert(t)
          .values({
            id,
            academicYearId: parsed.academicYearId,
            semesterId: parsed.semesterId,
            sessionType: parsed.sessionType,
            title: parsed.title,
            mode: parsed.mode,
            targetValue: parsed.targetValue ?? null,
            classIds: [...parsed.classIds],
            competitionRule: parsed.competitionRule ?? {},
            status: "draft",
            createdBy: actor.userId,
            updatedBy: actor.userId,
            createdAt: now,
            updatedAt: now,
          })
          .returning();
        await this.audit(tx as never, datasourceKey, {
          orgId: school.schoolId,
          schoolId: school.schoolId,
          userId: actor.userId,
          identityId: actor.identityId,
          action: "rope.session.create",
          targetType: "rope_session",
          targetId: id,
          changes: {
            title: parsed.title,
            sessionType: parsed.sessionType,
            mode: parsed.mode,
            classIds: [...parsed.classIds],
          },
          ...meta,
          createdAt: now,
        });
        void row;
        return { id, version: 0, status: "draft" as const };
      },
    );
    await this.assertCurrent(revision);
    return ropeSessionMutationResultSchema.parse(result);
  }

  async update(
    schoolId: string,
    id: string,
    input: UpdateRopeSession,
    actor: IdentityContext,
    meta: Metadata,
  ) {
    const parsed = updateRopeSessionSchema.parse(input);
    const revision = await this.snapshotActors(actor);
    const result = await this.withTx(
      schoolId,
      async (tx, datasourceKey, school) => {
        const scope = await this.resolve(
          actor,
          "rope:session:update",
          schoolId,
        );
        await this.ropeRepo.lockFor(
          datasourceKey,
          tx as never,
          school.schoolId,
        );
        const session = await this.sessions.lockSession(
          tx as never,
          school as never,
          id.toLowerCase(),
        );
        if (!session) throw new ApiException(90004);
        if (!["draft", "ready"].includes(session.status))
          throw new ApiException(20704);
        if (
          !(await this.sessionClassesInScope(
            tx as never,
            school,
            scope,
            session.classIds,
          ))
        )
          throw new ApiException(20707);
        if (session.version !== parsed.version) throw versionConflict();
        await this.assertClassesUsable(
          tx as never,
          school,
          scope,
          parsed.classIds,
        );
        const now = new Date();
        const t = school.t.ropeSessions;
        const [row] = await (
          tx as never as {
            update: (table: unknown) => {
              set: (value: unknown) => {
                where: (cond: unknown) => {
                  returning: () => Promise<unknown[]>;
                };
              };
            };
          }
        )
          .update(t)
          .set({
            academicYearId: parsed.academicYearId,
            semesterId: parsed.semesterId,
            sessionType: parsed.sessionType,
            title: parsed.title,
            mode: parsed.mode,
            targetValue: parsed.targetValue ?? null,
            classIds: [...parsed.classIds],
            competitionRule: parsed.competitionRule ?? {},
            updatedAt: now,
            updatedBy: actor.userId,
            version: sql`${t.version} + 1`,
          })
          .where(eq(t.id, session.id))
          .returning();
        const updated = row as { version: number; status: string };
        await this.audit(tx as never, datasourceKey, {
          orgId: school.schoolId,
          schoolId: school.schoolId,
          userId: actor.userId,
          identityId: actor.identityId,
          action: "rope.session.update",
          targetType: "rope_session",
          targetId: session.id,
          changes: {
            title: [session.title, parsed.title],
            classIds: [session.classIds, [...parsed.classIds]],
          },
          ...meta,
          createdAt: now,
        });
        return {
          id: session.id,
          version: updated.version,
          status: updated.status as
            | "draft"
            | "ready"
            | "running"
            | "paused"
            | "finished"
            | "locked",
        };
      },
    );
    await this.assertCurrent(revision);
    return ropeSessionMutationResultSchema.parse(result);
  }

  async attendance(
    schoolId: string,
    sessionId: string,
    input: SubmitRopeAttendance,
    actor: IdentityContext,
    meta: Metadata,
  ) {
    if (input.photoFileId && input.method === "manual")
      throw fieldError({ photoFileId: ["人工点名不关联照片"] });
    if (input.method === "photo_face" && !input.photoFileId)
      throw fieldError({ photoFileId: ["拍照考勤必须上传并关联考勤照片"] });
    const revision = await this.snapshotActors(actor);
    if (input.photoFileId)
      await this.files.requirePhoto(actor, schoolId, input.photoFileId);
    await this.face.confirm({
      schoolId: schoolId.toLowerCase(),
      sessionId: sessionId.toLowerCase(),
      studentId: input.studentId,
      photoFileId: input.photoFileId ?? null,
    });
    const result = await this.withTx(
      schoolId,
      async (tx, datasourceKey, school) => {
        const scope = await this.resolve(
          actor,
          "rope:session:update",
          schoolId,
        );
        await this.ropeRepo.lockFor(
          datasourceKey,
          tx as never,
          school.schoolId,
        );
        const session = await this.sessions.lockSession(
          tx as never,
          school as never,
          sessionId.toLowerCase(),
        );
        if (!session) throw new ApiException(90004);
        if (
          !(await this.sessionClassesInScope(
            tx as never,
            school,
            scope,
            session.classIds,
          ))
        )
          throw new ApiException(20707);
        const student = await this.sessions.lockStudent(
          tx as never,
          school as never,
          input.studentId,
        );
        if (!student || student.status !== "studying")
          throw new ApiException(20104);
        if (!session.classIds.includes(student.classId))
          throw new ApiException(20707);
        const existing = await this.sessions.lockAttendance(
          tx as never,
          school as never,
          session.id,
          student.id,
        );
        const now = new Date();
        let saved: { id: string; version: number };
        if (existing) {
          if (input.version !== undefined && input.version !== existing.version)
            throw versionConflict();
          const t = school.t.ropeSessionAttendances;
          const [row] = await (
            tx as never as {
              update: (table: unknown) => {
                set: (value: unknown) => {
                  where: (cond: unknown) => {
                    returning: () => Promise<unknown[]>;
                  };
                };
              };
            }
          )
            .update(t)
            .set({
              status: input.status,
              method: input.method,
              photoFileId:
                input.method === "photo_face"
                  ? (input.photoFileId ?? null)
                  : null,
              confirmedBy: actor.userId,
              updatedAt: now,
              updatedBy: actor.userId,
              version: sql`${t.version} + 1`,
            })
            .where(eq(t.id, existing.id))
            .returning();
          saved = row as { id: string; version: number };
        } else {
          if (input.version !== undefined && input.version !== 0)
            throw versionConflict();
          const t = school.t.ropeSessionAttendances;
          try {
            const [row] = await (
              tx as never as {
                insert: (table: unknown) => {
                  values: (value: unknown) => {
                    returning: () => Promise<unknown[]>;
                  };
                };
              }
            )
              .insert(t)
              .values({
                id: v7(),
                sessionId: session.id,
                studentId: student.id,
                status: input.status,
                method: input.method,
                photoFileId:
                  input.method === "photo_face"
                    ? (input.photoFileId ?? null)
                    : null,
                confirmedBy: actor.userId,
                createdBy: actor.userId,
                updatedBy: actor.userId,
                createdAt: now,
                updatedAt: now,
              })
              .returning();
            saved = row as { id: string; version: number };
          } catch (e) {
            if (isPgUniqueViolation(e))
              throw fieldError({ studentId: ["该学生已完成本场考勤"] });
            throw e;
          }
        }
        await this.audit(tx as never, datasourceKey, {
          orgId: school.schoolId,
          schoolId: school.schoolId,
          userId: actor.userId,
          identityId: actor.identityId,
          action: "rope.attendance.submit",
          targetType: "rope_session",
          targetId: session.id,
          changes: {
            studentId: student.id,
            status: input.status,
            method: input.method,
            hasPhoto: Boolean(input.photoFileId),
          },
          ...meta,
          createdAt: now,
        });
        const fresh = await this.sessions.attendanceVisible(
          tx as never,
          school as never,
          session.id,
          student.id,
        );
        if (!fresh) throw new ApiException(90004);
        return { attendance: fresh, session };
      },
    );
    await this.assertCurrent(revision);
    const attendance = ropeAttendanceSchema.parse({
      id: result.attendance.id,
      sessionId: result.attendance.sessionId,
      studentId: result.attendance.studentId,
      status: result.attendance.status,
      method: result.attendance.method,
      photoFileId: result.attendance.photoFileId ?? null,
      confirmedBy: result.attendance.confirmedBy ?? null,
      version: result.attendance.version,
      allowedActions: ["update"],
    });
    await this.broadcast.publish({
      type: "attendance",
      sessionId: result.session.id,
      schoolId: schoolId.toLowerCase(),
      attendance,
      serverTime: new Date().toISOString(),
    });
    return ropeAttendanceMutationResultSchema.parse({
      id: attendance.id,
      version: attendance.version,
    });
  }

  async attendanceList(
    schoolId: string,
    sessionId: string,
    query: { page: number; pageSize: number },
    actor: IdentityContext,
  ) {
    const scope = await this.resolve(actor, "rope:session:view", schoolId);
    const school = await this.tenants.forSchool(scope.schoolId);
    await this.visibleSession(
      school.db as never,
      school,
      scope,
      sessionId,
      actor,
    );
    const result = await this.sessions.attendanceList(
      school as never,
      sessionId.toLowerCase(),
      query,
    );
    return ropeAttendanceListSchema.parse({
      total: result.total,
      page: query.page,
      pageSize: query.pageSize,
      items: result.items.map((row) => ({
        id: row.id,
        sessionId: row.sessionId,
        studentId: row.studentId,
        status: row.status,
        method: row.method,
        photoFileId: row.photoFileId ?? null,
        confirmedBy: row.confirmedBy ?? null,
        version: row.version,
        allowedActions: ["update"],
      })),
    });
  }

  async control(
    schoolId: string,
    sessionId: string,
    input: RopeControl,
    actor: IdentityContext,
    meta: Metadata,
  ) {
    const revision = await this.snapshotActors(actor);
    const transition = TRANSITIONS[input.command];
    if (!transition) throw new ApiException(20704);
    let broadcastEvent: {
      id: string;
      version: number;
      status: string;
      serverTime: string;
    } | null = null;
    const result = await this.withTx(
      schoolId,
      async (tx, datasourceKey, school) => {
        const scope = await this.resolve(
          actor,
          "rope:session:control",
          schoolId,
        );
        await this.ropeRepo.lockFor(
          datasourceKey,
          tx as never,
          school.schoolId,
        );
        const session = await this.sessions.lockSession(
          tx as never,
          school as never,
          sessionId.toLowerCase(),
        );
        if (!session) throw new ApiException(90004);
        if (
          !(await this.sessionClassesInScope(
            tx as never,
            school,
            scope,
            session.classIds,
          ))
        )
          throw new ApiException(20707);
        if (input.version !== undefined && input.version !== session.version)
          throw versionConflict();
        if (!transition.from.includes(session.status))
          throw new ApiException(20704);
        const now = new Date();
        const t = school.t.ropeSessions;
        const endsSession = transition.to === "finished";
        const startsSession =
          transition.to === "running" && session.status !== "running";
        const [row] = await (
          tx as never as {
            update: (table: unknown) => {
              set: (value: unknown) => {
                where: (cond: unknown) => {
                  returning: () => Promise<unknown[]>;
                };
              };
            };
          }
        )
          .update(t)
          .set({
            status: transition.to,
            serverStartAt: startsSession
              ? (session.serverStartAt ?? now)
              : session.serverStartAt,
            endedAt: endsSession ? now : session.endedAt,
            updatedAt: now,
            updatedBy: actor.userId,
            version: sql`${t.version} + 1`,
          })
          .where(eq(t.id, session.id))
          .returning();
        const updated = row as { id: string; version: number; status: string };
        if (endsSession) {
          await this.releaseLeasesInTx(
            tx as never,
            datasourceKey,
            school,
            session,
            actor,
            meta,
            now,
          );
        }
        await this.audit(tx as never, datasourceKey, {
          orgId: school.schoolId,
          schoolId: school.schoolId,
          userId: actor.userId,
          identityId: actor.identityId,
          action: "rope.session.control",
          targetType: "rope_session",
          targetId: session.id,
          changes: {
            command: input.command,
            status: [session.status, transition.to],
          },
          ...meta,
          createdAt: now,
        });
        broadcastEvent = {
          id: updated.id,
          version: updated.version,
          status: updated.status,
          serverTime: now.toISOString(),
        };
        return {
          id: updated.id,
          version: updated.version,
          status: updated.status,
          command: input.command,
          serverTime: now.toISOString(),
        };
      },
    );
    await this.assertCurrent(revision);
    const parsed = ropeControlResultSchema.parse(result);
    const pending = broadcastEvent as {
      id: string;
      version: number;
      status: string;
      serverTime: string;
    } | null;
    if (pending)
      await this.broadcast.publish({
        type: "control",
        sessionId: pending.id,
        schoolId: schoolId.toLowerCase(),
        command: parsed.command,
        status: parsed.status as never,
        version: parsed.version,
        serverTime: parsed.serverTime,
      });
    if (parsed.status === "finished" || parsed.status === "locked") {
      await this.screenStore.revokeToken(schoolId, pending?.id ?? sessionId);
      await this.broadcast.publishScreen(schoolId, pending?.id ?? sessionId, {
        type: "revoked",
        sessionId: pending?.id ?? sessionId.toLowerCase(),
        serverTime: parsed.serverTime,
      });
    }
    return parsed;
  }

  private async releaseLeasesInTx(
    tx: never,
    _datasourceKey: string,
    school: Awaited<ReturnType<typeof this.tenants.forSchool>>,
    session: { id: string },
    actor: IdentityContext,
    _meta: Metadata,
    now: Date,
  ) {
    const leases = await this.ropeRepo.leasesForSession(
      tx as never,
      school as never,
      session.id,
    );
    for (const lease of leases) {
      await this.ropeRepo.releaseLease(
        tx as never,
        school as never,
        lease.id,
        "session_ended",
        now,
        actor.userId,
      );
      const dev = await this.ropeRepo.lockDevice(
        tx as never,
        school as never,
        lease.deviceId,
      );
      if (dev) {
        const rest = await this.ropeRepo.activeLeaseForDevice(
          tx as never,
          school as never,
          dev.id,
        );
        if (!rest && dev.status === "in_use")
          await this.ropeRepo.setDeviceStatus(
            tx as never,
            school as never,
            dev.id,
            { status: "idle" },
            actor.userId,
            now,
          );
      }
    }
  }

  async telemetry(
    schoolId: string,
    sessionId: string,
    input: RopeTelemetry,
    actor: IdentityContext,
    meta: Metadata,
  ) {
    const revision = await this.snapshotActors(actor);
    const isStaff = !["student", "parent"].includes(actor.identityType);
    const permission = isStaff ? "rope:session:control" : "rope:session:view";
    let eventRecord: ReturnType<typeof this.toRecord> | null = null;
    const result = await this.withTx(
      schoolId,
      async (tx, datasourceKey, school) => {
        const scope = await this.resolve(actor, permission, schoolId);
        await this.ropeRepo.lockFor(
          datasourceKey,
          tx as never,
          school.schoolId,
        );
        const session = await this.sessions.lockSession(
          tx as never,
          school as never,
          sessionId.toLowerCase(),
        );
        if (!session) throw new ApiException(90004);
        if (session.status !== "running") throw new ApiException(20704);
        const studentRows =
          actor.identityType === "student" || actor.identityType === "parent"
            ? await this.ropeRepo.studentRowsForUser(
                school as never,
                actor.userId,
              )
            : undefined;
        if (studentRows !== undefined) {
          if (!studentRows.includes(input.studentId))
            throw new ApiException(20707);
        } else if (
          !(await this.sessionClassesInScope(
            tx as never,
            school,
            scope,
            session.classIds,
          ))
        ) {
          throw new ApiException(20707);
        }
        const student = await this.sessions.lockStudent(
          tx as never,
          school as never,
          input.studentId,
        );
        if (!student || student.status !== "studying")
          throw new ApiException(20104);
        if (!session.classIds.includes(student.classId))
          throw new ApiException(20707);
        if (input.deviceId) {
          const dev = await this.ropeRepo.lockDevice(
            tx as never,
            school as never,
            input.deviceId,
          );
          if (!dev) throw fieldError({ deviceId: ["跳绳设备不存在"] });
        }
        const existing = await this.sessions.lockRecord(
          tx as never,
          school as never,
          session.id,
          student.id,
        );
        const merged = this.sessions.mergeTelemetry(existing as never, input);
        const now = new Date();
        const t = school.t.ropeSessionRecords;
        let saved: {
          id: string;
          sessionId: string;
          studentId: string;
          deviceId: string | null;
          jumps: number;
          trips: number;
          durationSec: number;
          rpmAvg: number | null;
          rpmPeak: number | null;
          rank: number | null;
          syncedScoreId: string | null;
          syncedSubmissionId: string | null;
          version: number;
        };
        if (existing) {
          const [row] = await (
            tx as never as {
              update: (table: unknown) => {
                set: (value: unknown) => {
                  where: (cond: unknown) => {
                    returning: () => Promise<unknown[]>;
                  };
                };
              };
            }
          )
            .update(t)
            .set({
              ...merged,
              updatedAt: now,
              updatedBy: actor.userId,
              version: sql`${t.version} + 1`,
            })
            .where(eq(t.id, existing.id))
            .returning();
          saved = row as never;
        } else {
          const [row] = await (
            tx as never as {
              insert: (table: unknown) => {
                values: (value: unknown) => {
                  returning: () => Promise<unknown[]>;
                };
              };
            }
          )
            .insert(t)
            .values({
              id: v7(),
              sessionId: session.id,
              studentId: student.id,
              ...merged,
              createdBy: actor.userId,
              updatedBy: actor.userId,
              createdAt: now,
              updatedAt: now,
            })
            .returning();
          saved = row as never;
        }
        if (input.battery !== undefined && input.deviceId) {
          await this.ropeRepo.setDeviceStatus(
            tx as never,
            school as never,
            input.deviceId,
            { battery: input.battery, lastSeenAt: now },
            actor.userId,
            now,
          );
        }
        await this.audit(tx as never, datasourceKey, {
          orgId: school.schoolId,
          schoolId: school.schoolId,
          userId: actor.userId,
          identityId: actor.identityId,
          action: "rope.telemetry.report",
          targetType: "rope_session",
          targetId: session.id,
          changes: {
            studentId: student.id,
            jumps: merged.jumps,
            trips: merged.trips,
            durationSec: merged.durationSec,
          },
          ...meta,
          createdAt: now,
        });
        eventRecord = this.toRecord(saved);
        return { record: eventRecord, clientSeq: input.clientSeq ?? null };
      },
    );
    await this.assertCurrent(revision);
    if (eventRecord)
      await this.broadcast.publish({
        type: "telemetry",
        sessionId: sessionId.toLowerCase(),
        schoolId: schoolId.toLowerCase(),
        record: eventRecord,
        clientSeq: result.clientSeq,
        serverTime: new Date().toISOString(),
      });
    if (!eventRecord)
      throw new ServiceUnavailableException("计数上报未生成记录");
    return eventRecord;
  }

  private toRecord(row: {
    id: string;
    sessionId: string;
    studentId: string;
    deviceId: string | null;
    jumps: number;
    trips: number;
    durationSec: number;
    rpmAvg: number | null;
    rpmPeak: number | null;
    rank: number | null;
    syncedScoreId: string | null;
    syncedSubmissionId: string | null;
    version: number;
  }) {
    return ropeRecordSchema.parse({
      id: row.id,
      sessionId: row.sessionId,
      studentId: row.studentId,
      deviceId: row.deviceId,
      jumps: row.jumps,
      trips: row.trips,
      durationSec: row.durationSec,
      rpmAvg: row.rpmAvg,
      rpmPeak: row.rpmPeak,
      rank: row.rank,
      syncedScoreId: row.syncedScoreId,
      syncedSubmissionId: row.syncedSubmissionId,
      version: row.version,
      allowedActions: ["view"],
    });
  }

  async recordList(
    schoolId: string,
    sessionId: string,
    query: { page: number; pageSize: number; keyword?: string },
    actor: IdentityContext,
  ) {
    const scope = await this.resolve(actor, "rope:session:view", schoolId);
    const school = await this.tenants.forSchool(scope.schoolId);
    const session = await this.visibleSession(
      school.db as never,
      school,
      scope,
      sessionId,
      actor,
    );
    const studentRows =
      actor.identityType === "student" || actor.identityType === "parent"
        ? await this.ropeRepo.studentRowsForUser(school as never, actor.userId)
        : undefined;
    const result = await this.sessions.recordList(
      school as never,
      session.id,
      query,
    );
    const items = studentRows
      ? result.items.filter((item) =>
          studentRows.includes(item.record.studentId),
        )
      : result.items;
    return ropeRecordListSchema.parse({
      total: studentRows ? items.length : result.total,
      page: query.page,
      pageSize: query.pageSize,
      items: items.map((item) => this.toRecord(item.record as never)),
    });
  }

  async snapshot(schoolId: string, sessionId: string, actor: IdentityContext) {
    const scope = await this.resolve(actor, "rope:session:view", schoolId);
    const school = await this.tenants.forSchool(scope.schoolId);
    const session = await this.visibleSession(
      school.db as never,
      school,
      scope,
      sessionId,
      actor,
    );
    const studentRows =
      actor.identityType === "student" || actor.identityType === "parent"
        ? await this.ropeRepo.studentRowsForUser(school as never, actor.userId)
        : undefined;
    const records = await this.sessions.allRecords(school as never, session.id);
    const attendances = await this.sessions.allAttendances(
      school as never,
      session.id,
    );
    return {
      type: "snapshot" as const,
      sessionId: session.id,
      schoolId: school.schoolId,
      status: session.status,
      serverTime: new Date().toISOString(),
      records: records
        .filter((row) => !studentRows || studentRows.includes(row.studentId))
        .map((row) => this.toRecord(row as never)),
      attendances: attendances
        .filter((row) => !studentRows || studentRows.includes(row.studentId))
        .map((row) =>
          ropeAttendanceSchema.parse({
            id: row.id,
            sessionId: row.sessionId,
            studentId: row.studentId,
            status: row.status,
            method: row.method,
            photoFileId: row.photoFileId ?? null,
            confirmedBy: row.confirmedBy ?? null,
            version: row.version,
            allowedActions: ["update"],
          }),
        ),
    };
  }

  sessionStream(schoolId: string, sessionId: string) {
    return this.broadcast.stream(schoolId, sessionId);
  }

  // ── T-233 投屏/遥控/转存 ──

  private async classDisplayNames(
    school: Awaited<ReturnType<typeof this.tenants.forSchool>>,
    classIds: readonly string[],
  ) {
    const rows = await this.sessions.classRows(
      school.db as never,
      school as never,
      classIds,
    );
    return rows.map((row) => {
      const r = row as {
        name?: string | null;
        stage: number;
        entryYear: number;
        classNo: number;
      };
      return r.name ?? `${r.stage}年级${r.entryYear}级 ${r.classNo}班`;
    });
  }

  async issueScreenPairCode() {
    return this.screenStore.issuePairCode();
  }

  async screenSnapshot(
    schoolId: string,
    sessionId: string,
    actor: IdentityContext,
  ) {
    const scope = await this.resolve(actor, "rope:session:view", schoolId);
    const school = await this.tenants.forSchool(scope.schoolId);
    const session = await this.visibleSession(
      school.db as never,
      school,
      scope,
      sessionId,
      actor,
    );
    const records = await this.sessions.allRecords(school as never, session.id);
    const classNames = await this.classDisplayNames(school, session.classIds);
    const recordAllowed =
      session.status === "finished" || session.status === "locked"
        ? records.some((r) => !r.syncedScoreId && !r.syncedSubmissionId)
        : false;
    const allowedActions = [
      ...(actor.permissions.has("rope:session:control") ? ["control"] : []),
      ...(recordAllowed ? ["sync_score"] : []),
    ] as never[];
    return ropeScreenStreamEventSchema.parse({
      type: "snapshot",
      screenState: "live",
      session: {
        id: session.id,
        title: session.title,
        status: session.status,
        serverStartAt: session.serverStartAt?.toISOString() ?? null,
        endedAt: session.endedAt?.toISOString() ?? null,
        classNames,
        students: records.map((r) => ({
          studentId: r.studentId,
          jumps: r.jumps,
          trips: r.trips,
          durationSec: r.durationSec,
          syncedScoreId: r.syncedScoreId ?? null,
          syncedSubmissionId: r.syncedSubmissionId ?? null,
        })),
        allowedActions,
        pkRoomId: session.pkRoomId ?? null,
      },
      serverTime: new Date().toISOString(),
    });
  }

  async authorizeScreen(
    schoolId: string,
    sessionId: string,
    pairCode: string,
    actor: IdentityContext,
    meta: Metadata,
  ) {
    const normalizedCode = pairCode.trim();
    const revision = await this.snapshotActors(actor);
    if (!(await this.screenStore.pairExists(normalizedCode))) {
      await this.screenStore.recordPairFailure(normalizedCode);
      throw new ApiException(20705);
    }
    const result = await this.withTx(
      schoolId,
      async (tx, datasourceKey, school) => {
        const scope = await this.resolve(
          actor,
          "rope:session:control",
          schoolId,
        );
        await this.ropeRepo.lockFor(
          datasourceKey,
          tx as never,
          school.schoolId,
        );
        const session = await this.sessions.lockSession(
          tx as never,
          school as never,
          sessionId.toLowerCase(),
        );
        if (!session) throw new ApiException(90004);
        if (["finished", "locked"].includes(session.status))
          throw new ApiException(20704);
        if (
          !(await this.sessionClassesInScope(
            tx as never,
            school,
            scope,
            session.classIds,
          ))
        )
          throw new ApiException(20707);
        await this.audit(tx as never, datasourceKey, {
          orgId: school.schoolId,
          schoolId: school.schoolId,
          userId: actor.userId,
          identityId: actor.identityId,
          action: "rope.screen.authorize",
          targetType: "rope_session",
          targetId: session.id,
          changes: { screen: true },
          ...meta,
          createdAt: new Date(),
        });
        return { sessionId: session.id, schoolId: school.schoolId };
      },
    );
    await this.assertCurrent(revision);
    const consumed = await this.screenStore.consumePairCode(normalizedCode);
    if (!consumed) {
      await this.screenStore.recordPairFailure(normalizedCode);
      throw new ApiException(20705);
    }
    const issued = await this.screenStore.issueToken({
      schoolId: result.schoolId,
      sessionId: result.sessionId,
      authorizedByIdentityId: actor.identityId,
      authorizedByUserId: actor.userId,
    });
    // 把令牌经本投屏码的 waiting 流推回大屏（T-237），大屏再凭令牌重连正式流。
    await this.broadcast.publishPairAuthorized(normalizedCode, {
      type: "authorized",
      screenToken: issued.token,
      sessionId: result.sessionId,
      schoolId: result.schoolId,
      expiresAt: issued.expiresAt,
      serverTime: new Date().toISOString(),
    });
    return ropeScreenAuthorizeResultSchema.parse({
      screenToken: issued.token,
      sessionId: result.sessionId,
      schoolId: result.schoolId,
      expiresAt: issued.expiresAt,
    });
  }

  async disconnectScreen(
    schoolId: string,
    sessionId: string,
    actor: IdentityContext,
    meta: Metadata,
  ) {
    const revision = await this.snapshotActors(actor);
    const targetId = sessionId.toLowerCase();
    await this.withTx(schoolId, async (tx, datasourceKey, school) => {
      const scope = await this.resolve(actor, "rope:session:control", schoolId);
      await this.ropeRepo.lockFor(datasourceKey, tx as never, school.schoolId);
      const session = await this.sessions.lockSession(
        tx as never,
        school as never,
        targetId,
      );
      if (!session) throw new ApiException(90004);
      if (
        !(await this.sessionClassesInScope(
          tx as never,
          school,
          scope,
          session.classIds,
        ))
      )
        throw new ApiException(20707);
      await this.audit(tx as never, datasourceKey, {
        orgId: school.schoolId,
        schoolId: school.schoolId,
        userId: actor.userId,
        identityId: actor.identityId,
        action: "rope.screen.disconnect",
        targetType: "rope_session",
        targetId: session.id,
        changes: { screen: false },
        ...meta,
        createdAt: new Date(),
      });
      return session.id;
    });
    await this.assertCurrent(revision);
    await this.screenStore.revokeToken(schoolId, targetId);
    await this.broadcast.publishScreen(schoolId, targetId, {
      type: "revoked",
      sessionId: targetId,
      serverTime: new Date().toISOString(),
    });
    return { revoked: true as const };
  }

  async remoteScreen(
    schoolId: string,
    sessionId: string,
    input: RopeScreenRemote,
    actor: IdentityContext,
    meta: Metadata,
  ): Promise<RopeScreenRemoteResult> {
    const targetId = sessionId.toLowerCase();
    let detail:
      | {
          id: string;
          version: number;
          status: string;
          command: string;
          serverTime: string;
        }
      | undefined;
    const needsControl = ["START", "PAUSE", "STOP"].includes(input.command);
    const serverTime = new Date().toISOString();
    if (needsControl) {
      const revision = await this.snapshotActors(actor);
      const command = input.command as "START" | "PAUSE" | "STOP";
      const controlled = await this.control(
        schoolId,
        targetId,
        {
          command,
          ...(input.version !== undefined ? { version: input.version } : {}),
        },
        actor,
        meta,
      );
      detail = {
        id: controlled.id,
        version: controlled.version,
        status: controlled.status,
        command: controlled.command,
        serverTime: controlled.serverTime,
      };
      await this.assertCurrent(revision);
      if (command === "STOP") {
        await this.screenStore.revokeToken(schoolId, targetId);
        await this.broadcast.publishScreen(schoolId, targetId, {
          type: "revoked",
          sessionId: targetId,
          serverTime,
        });
        return ropeScreenRemoteResultSchema.parse({
          command: input.command,
          view: input.view ?? null,
          layout: input.layout ?? null,
          soundOn: input.soundOn ?? null,
          sessionStatus: detail.status,
          sessionVersion: detail.version,
          serverTime,
          detail,
        });
      }
    } else {
      const revision = await this.snapshotActors(actor);
      await this.withTx(schoolId, async (tx, datasourceKey, school) => {
        const scope = await this.resolve(
          actor,
          "rope:session:control",
          schoolId,
        );
        await this.ropeRepo.lockFor(
          datasourceKey,
          tx as never,
          school.schoolId,
        );
        const session = await this.sessions.lockSession(
          tx as never,
          school as never,
          targetId,
        );
        if (!session) throw new ApiException(90004);
        if (
          !(await this.sessionClassesInScope(
            tx as never,
            school,
            scope,
            session.classIds,
          ))
        )
          throw new ApiException(20707);
        await this.audit(tx as never, datasourceKey, {
          orgId: school.schoolId,
          schoolId: school.schoolId,
          userId: actor.userId,
          identityId: actor.identityId,
          action: "rope.screen.remote",
          targetType: "rope_session",
          targetId: session.id,
          changes: {
            command: input.command,
            view: input.view ?? null,
            layout: input.layout ?? null,
            soundOn: input.soundOn ?? null,
          },
          ...meta,
          createdAt: new Date(),
        });
        return session;
      });
      await this.assertCurrent(revision);
    }
    await this.broadcast.publishScreen(schoolId, targetId, {
      type: "remote",
      command: input.command,
      view: input.view ?? null,
      layout: input.layout ?? null,
      soundOn: input.soundOn ?? null,
      serverTime,
    });
    const current = detail
      ? { status: detail.status, version: detail.version }
      : await (async () => {
          const scope = await this.resolve(
            actor,
            "rope:session:control",
            schoolId,
          );
          const school = await this.tenants.forSchool(scope.schoolId);
          const session = await this.visibleSession(
            school.db as never,
            school,
            scope,
            targetId,
            actor,
          );
          return { status: session.status, version: session.version };
        })();
    return ropeScreenRemoteResultSchema.parse({
      command: input.command,
      view: input.view ?? null,
      layout: input.layout ?? null,
      soundOn: input.soundOn ?? null,
      sessionStatus: current.status,
      sessionVersion: current.version,
      serverTime,
      ...(detail ? { detail } : {}),
    });
  }

  private async resolveSyncStandard(
    school: Awaited<ReturnType<typeof this.tenants.forSchool>>,
    sportItemCode: string,
    gender: number,
    rawValue: number,
  ) {
    const byGender = await this.scoreRepo.findStandard(
      school as never,
      sportItemCode,
      (gender === 1 ? 1 : gender === 2 ? 2 : 0) as 0 | 1 | 2,
    );
    const standard =
      byGender ??
      (await this.scoreRepo.findStandard(school as never, sportItemCode, 0));
    if (!standard) return null;
    const segment = standard.segments.find(
      (s) =>
        (s.minRaw === null || rawValue >= s.minRaw) &&
        (s.maxRaw === null || rawValue < s.maxRaw),
    );
    if (!segment) return null;
    return { score: segment.score, level: scoreLevelForScore(segment.score) };
  }

  async syncScores(
    schoolId: string,
    sessionId: string,
    input: SyncRopeScores,
    actor: IdentityContext,
    meta: Metadata,
  ): Promise<RopeScoreSyncResult> {
    const revision = await this.snapshotActors(actor);
    const result = await this.withTx(
      schoolId,
      async (tx, datasourceKey, school) => {
        const scope = await this.resolve(
          actor,
          "rope:session:sync_score",
          schoolId,
        );
        await this.ropeRepo.lockFor(
          datasourceKey,
          tx as never,
          school.schoolId,
        );
        const session = await this.sessions.lockSession(
          tx as never,
          school as never,
          sessionId.toLowerCase(),
        );
        if (!session) throw new ApiException(90004);
        if (session.status !== "finished" && session.status !== "locked")
          throw new ApiException(20704);
        if (
          !(await this.sessionClassesInScope(
            tx as never,
            school,
            scope,
            session.classIds,
          ))
        )
          throw new ApiException(20707);
        const records = await this.sessions.lockRecordsForSession(
          tx as never,
          school as never,
          session.id,
        );
        const selectedIds = input.studentIds?.map((id) => id.toLowerCase());
        const selected = selectedIds
          ? records.filter((r) => selectedIds.includes(r.studentId))
          : [...records];
        // 选中了不存在/不在班学生时整批拒绝，避免静默少转。
        if (selectedIds && selected.length !== new Set(selectedIds).size)
          throw new ApiException(20707);
        const studentIds = [...new Set(selected.map((r) => r.studentId))];
        const students = await this.sessions.studentRows(
          tx as never,
          school as never,
          studentIds,
        );
        const studentById = new Map(students.map((s) => [s.id, s as never]));
        const items: Array<{
          studentId: string;
          recordId: string;
          syncedScoreId: string | null;
          syncedSubmissionId: string | null;
          scoreId: string | null;
          score: number | null;
          level: "excellent" | "good" | "pass" | "fail" | null;
          skippedReason:
            | "already_synced"
            | "score_exists"
            | "no_standard"
            | "submission_only"
            | null;
        }> = [];
        let syncedCount = 0;
        let submissionCount = 0;
        let skippedCount = 0;
        const sportItemCode = input.sportItemCode;
        const dictItems = await this.scoreRepo.enabledSportItems();
        const localItems = await this.scoreRepo.enabledItems(school as never);
        const dictItem = dictItems.find((d) => d.code === sportItemCode);
        const localItem = localItems.find(
          (r) => r.sportItemCode === sportItemCode,
        );
        const unit =
          (localItems.length ? localItem?.unit : dictItem?.unit) ?? "次";
        const taskId = v7();
        const now = new Date();
        const tasksT = school.t.sportTasks;
        const [taskRow] = await (
          tx as never as {
            insert: (t: unknown) => {
              values: (v: unknown) => { returning: () => Promise<unknown[]> };
            };
          }
        )
          .insert(tasksT)
          .values({
            id: taskId,
            academicYearId: session.academicYearId,
            semesterId: session.semesterId,
            sportItemCode,
            requirementType: "count",
            requirementValue: 1,
            label: session.title.slice(0, 128),
            deadline: session.endedAt ?? now,
            status: "closed",
            creatorIdentityId: actor.identityId,
            creatorName: null,
            createdBy: actor.userId,
            updatedBy: actor.userId,
            createdAt: now,
            updatedAt: now,
          })
          .returning();
        void taskRow;
        const classIds = [
          ...new Set(
            selected
              .map((r) =>
                studentById.get(r.studentId)
                  ? (
                      studentById.get(r.studentId) as unknown as {
                        classId: string;
                      }
                    ).classId
                  : "",
              )
              .filter(Boolean),
          ),
        ];
        const deliveryByClass = new Map<string, string>();
        if (classIds.length) {
          const deliveryRows = await (
            tx as never as {
              insert: (t: unknown) => {
                values: (v: unknown[]) => {
                  returning: () => Promise<unknown[]>;
                };
              };
            }
          )
            .insert(school.t.sportTaskDeliveries)
            .values(
              classIds.map((classId) => ({
                id: v7(),
                taskId,
                classKind: "admin",
                classId,
                expectedCount: selected.filter(
                  (r) =>
                    (
                      studentById.get(r.studentId) as unknown as
                        | { classId: string }
                        | undefined
                    )?.classId === classId,
                ).length,
                createdBy: actor.userId,
                updatedBy: actor.userId,
                createdAt: now,
                updatedAt: now,
              })),
            )
            .returning();
          for (const row of deliveryRows as Array<{
            id: string;
            classId: string;
          }>)
            deliveryByClass.set(row.classId, row.id);
        }
        for (const record of selected) {
          const student = studentById.get(record.studentId) as
            | { id: string; gender: number; classId: string; status: string }
            | undefined;
          if (!student || student.status !== "studying") {
            items.push({
              studentId: record.studentId,
              recordId: record.id,
              syncedScoreId: record.syncedScoreId ?? null,
              syncedSubmissionId: record.syncedSubmissionId ?? null,
              scoreId: null,
              score: null,
              level: null,
              skippedReason: "score_exists",
            });
            skippedCount += 1;
            continue;
          }
          let syncedScoreId: string | null = record.syncedScoreId ?? null;
          let syncedSubmissionId: string | null =
            record.syncedSubmissionId ?? null;
          let scoreId: string | null = null;
          let score: number | null = null;
          let level: "excellent" | "good" | "pass" | "fail" | null = null;
          let skippedReason: (typeof items)[number]["skippedReason"] = null;
          if (!syncedScoreId) {
            const existingScore =
              await this.scoreRepo.findRecordByStudentItemYear(
                school as never,
                student.id,
                session.academicYearId,
                sportItemCode,
              );
            if (existingScore) {
              skippedReason = "score_exists";
              skippedCount += 1;
              syncedScoreId = existingScore.id;
            } else {
              const computed = await this.resolveSyncStandard(
                school as never,
                sportItemCode,
                student.gender,
                record.jumps,
              );
              if (!computed) {
                skippedReason = "no_standard";
                skippedCount += 1;
              } else {
                const createdScore = await this.scoreRepo.insertRecord(
                  tx as never,
                  school as never,
                  {
                    id: v7(),
                    studentId: student.id,
                    academicYearId: session.academicYearId,
                    semesterId: session.semesterId,
                    sportItemCode,
                    rawValue: record.jumps,
                    unit,
                    score: computed.score,
                    level: computed.level,
                    published: false,
                    recorderIdentityId: actor.identityId,
                    recorderName: null,
                    createdBy: actor.userId,
                    updatedBy: actor.userId,
                  },
                );
                if (createdScore) {
                  syncedScoreId = createdScore.id;
                  scoreId = createdScore.id;
                  score = computed.score;
                  level = computed.level;
                  syncedCount += 1;
                }
              }
            }
          } else {
            skippedReason = "already_synced";
            skippedCount += 1;
          }
          if (
            input.syncSportSubmission &&
            !syncedSubmissionId &&
            record.jumps > 0
          ) {
            const deliveryId = deliveryByClass.get(student.classId);
            if (deliveryId) {
              const createdSubmission = await this.sportRepo.insertSubmission(
                tx as never,
                school as never,
                {
                  id: v7(),
                  taskId,
                  deliveryId,
                  studentId: student.id,
                  value: record.jumps,
                  idempotencyKey: `rope-sync:${record.id}`,
                  submittedAt: session.endedAt ?? now,
                  createdBy: actor.userId,
                  updatedBy: actor.userId,
                },
              );
              if (createdSubmission) {
                syncedSubmissionId = createdSubmission.id;
                submissionCount += 1;
                if (skippedReason === "no_standard")
                  skippedReason = "submission_only";
              }
            }
          }
          if (
            syncedScoreId !== (record.syncedScoreId ?? null) ||
            syncedSubmissionId !== (record.syncedSubmissionId ?? null)
          ) {
            const t = school.t.ropeSessionRecords;
            await (
              tx as never as {
                update: (tbl: unknown) => {
                  set: (v: unknown) => {
                    where: (c: unknown) => {
                      returning: () => Promise<unknown[]>;
                    };
                  };
                };
              }
            )
              .update(t)
              .set({
                syncedScoreId,
                syncedSubmissionId,
                updatedAt: now,
                updatedBy: actor.userId,
                version: sql`${t.version} + 1`,
              })
              .where(eq(t.id, record.id))
              .returning();
          }
          items.push({
            studentId: record.studentId,
            recordId: record.id,
            syncedScoreId,
            syncedSubmissionId,
            scoreId,
            score,
            level,
            skippedReason,
          });
        }
        await this.audit(tx as never, datasourceKey, {
          orgId: school.schoolId,
          schoolId: school.schoolId,
          userId: actor.userId,
          identityId: actor.identityId,
          action: "rope.session.sync_scores",
          targetType: "rope_session",
          targetId: session.id,
          changes: {
            sportItemCode,
            syncedCount,
            submissionCount,
            skippedCount,
          },
          ...meta,
          createdAt: now,
        });
        return {
          sessionId: session.id,
          sportItemCode,
          syncedCount,
          submissionCount,
          skippedCount,
          items,
        };
      },
    );
    await this.assertCurrent(revision);
    return ropeScoreSyncResultSchema.parse(result);
  }

  async publishSession(
    schoolId: string,
    sessionId: string,
    input: { version?: number },
    actor: IdentityContext,
    meta: Metadata,
  ) {
    const controlled = await this.control(
      schoolId,
      sessionId,
      {
        command: "LOCK",
        ...(input.version !== undefined ? { version: input.version } : {}),
      },
      actor,
      meta,
    );
    return ropePublishResultSchema.parse({
      id: controlled.id,
      version: controlled.version,
      status: "locked",
    });
  }

  async screenSnapshotByToken(
    schoolId: string,
    sessionId: string,
    tokenBinding: { authorizedByIdentityId: string },
  ) {
    const { context: actor } = await this.contexts.loadSnapshot(
      tokenBinding.authorizedByIdentityId,
    );
    return this.screenSnapshot(schoolId, sessionId, actor);
  }

  screenLiveStream(schoolId: string, sessionId: string) {
    return this.broadcast.screenStream(schoolId, sessionId);
  }

  /** T-237 投屏码配对频道：waiting 流订阅本码，授权成功后收到 authorized。 */
  screenPairStream(pairCode: string) {
    return this.broadcast.pairStream(pairCode);
  }
  // ── T-234 学生场次与家长只读 ──

  private async ownStudentRows(
    school: Awaited<ReturnType<typeof this.tenants.forSchool>>,
    userId: string,
  ) {
    return this.ropeRepo.studentRowsForUser(school as never, userId);
  }

  async studentSessions(schoolId: string, actor: IdentityContext) {
    const scope = await this.resolve(actor, "rope:session:view", schoolId);
    const school = await this.tenants.forSchool(scope.schoolId);
    const ownRows = await this.ownStudentRows(school, actor.userId);
    if (!ownRows.length) return ropeStudentSessionsSchema.parse({ items: [] });
    const classMap = await this.sessions.studentClassIds(
      school.db as never,
      school as never,
      ownRows,
    );
    const ownClassIds = new Set(classMap.map((r) => r.classId));
    const result = await this.sessions.sessionList(school as never, scope, {
      page: 1,
      pageSize: 100,
    } as never);
    const visible = result.items.filter((row) =>
      row.classIds.some((id) => ownClassIds.has(id)),
    );
    const items = await Promise.all(
      visible.map(async (row) => {
        const records = await this.sessions.allRecords(school as never, row.id);
        const mine = records.find((r) => ownRows.includes(r.studentId));
        return {
          id: row.id,
          studentId: mine?.studentId ?? ownRows[0] ?? null,
          title: row.title,
          sessionType: row.sessionType,
          mode: row.mode,
          status: row.status,
          serverStartAt: row.serverStartAt?.toISOString() ?? null,
          endedAt: row.endedAt?.toISOString() ?? null,
          myRecord: mine
            ? {
                jumps: mine.jumps,
                trips: mine.trips,
                durationSec: mine.durationSec,
              }
            : null,
          canReport:
            actor.identityType === "student" && row.status === "running",
        };
      }),
    );
    return ropeStudentSessionsSchema.parse({ items });
  }

  async studentRecords(
    schoolId: string,
    query: { page: number; pageSize: number },
    actor: IdentityContext,
  ) {
    const scope = await this.resolve(actor, "rope:session:view", schoolId);
    const school = await this.tenants.forSchool(scope.schoolId);
    const ownRows = await this.ownStudentRows(school, actor.userId);
    if (!ownRows.length)
      return ropeStudentRecordsSchema.parse({
        items: [],
        total: 0,
        page: query.page,
        pageSize: query.pageSize,
      });
    const sessions = await this.sessions.sessionList(school as never, scope, {
      page: 1,
      pageSize: 100,
    } as never);
    const rows: Array<{
      id: string;
      sessionId: string;
      sessionTitle: string;
      sessionStatus: string;
      jumps: number;
      trips: number;
      durationSec: number;
      rpmAvg: number | null;
      rank: number | null;
      recordedAt: string;
    }> = [];
    for (const session of sessions.items) {
      const records = await this.sessions.allRecords(
        school as never,
        session.id,
      );
      for (const record of records) {
        if (!ownRows.includes(record.studentId)) continue;
        rows.push({
          id: record.id,
          sessionId: session.id,
          sessionTitle: session.title,
          sessionStatus: session.status,
          jumps: record.jumps,
          trips: record.trips,
          durationSec: record.durationSec,
          rpmAvg: record.rpmAvg ?? null,
          rank: record.rank ?? null,
          recordedAt: (record.updatedAt ?? record.createdAt).toISOString(),
        });
      }
    }
    rows.sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
    const total = rows.length;
    const start = (query.page - 1) * query.pageSize;
    return ropeStudentRecordsSchema.parse({
      items: rows.slice(start, start + query.pageSize),
      total,
      page: query.page,
      pageSize: query.pageSize,
    });
  }

  async guardianRecords(
    schoolId: string,
    query: { studentIndexId: string; page: number; pageSize: number },
    actor: IdentityContext,
  ) {
    if (actor.identityType !== "parent") throw new ApiException(90004);
    const sid = schoolId.toLowerCase();
    const parsed = ropeGuardianRecordsQuerySchema.parse({
      ...query,
      studentIndexId: query.studentIndexId.toLowerCase(),
    });
    const link = await this.guardianLinks.findByUserAndStudent(
      actor.userId,
      parsed.studentIndexId,
    );
    if (!link || link.revokedAt) throw new ApiException(90004);
    const scope = await this.resolve(actor, "rope:session:view", sid);
    const school = await this.tenants.forSchool(scope.schoolId);
    // 按平台绑定解析学校内学生行：guardian link 的 studentIndexId 对应 students.studentIndexId
    const st = school.t.students;
    const studentRows = await school.db
      .select()
      .from(st)
      .where(eq(st.studentIndexId, parsed.studentIndexId))
      .limit(1);
    const student = studentRows[0];
    if (!student || student.deletedAt) throw new ApiException(90004);
    const sessions = await this.sessions.sessionList(school as never, scope, {
      page: 1,
      pageSize: 100,
    } as never);
    const rows: Array<{
      id: string;
      sessionId: string;
      sessionTitle: string;
      sessionStatus: string;
      jumps: number;
      trips: number;
      durationSec: number;
      rpmAvg: number | null;
      rank: number | null;
      recordedAt: string;
    }> = [];
    for (const session of sessions.items) {
      const records = await this.sessions.allRecords(
        school as never,
        session.id,
      );
      for (const record of records) {
        if (record.studentId !== student.id) continue;
        rows.push({
          id: record.id,
          sessionId: session.id,
          sessionTitle: session.title,
          sessionStatus: session.status,
          jumps: record.jumps,
          trips: record.trips,
          durationSec: record.durationSec,
          rpmAvg: record.rpmAvg ?? null,
          rank: record.rank ?? null,
          recordedAt: (record.updatedAt ?? record.createdAt).toISOString(),
        });
      }
    }
    rows.sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
    const total = rows.length;
    const start = (parsed.page - 1) * parsed.pageSize;
    return ropeGuardianRecordsSchema.parse({
      studentIndexId: parsed.studentIndexId,
      studentId: student.id,
      studentName: student.name,
      items: rows.slice(start, start + parsed.pageSize),
      total,
      page: parsed.page,
      pageSize: parsed.pageSize,
    });
  }
}
