import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import type { OutboxReference, RolloverTotals } from "@smart-sport/contracts";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { v7 } from "uuid";
import { ApiException } from "../../../api-response.js";
import { TenantService } from "../../../infra/tenant/index.js";
import type { SchoolTransaction } from "../../../infra/tenant/school-write.repository.js";
import { promotionTransfers } from "../../../schema/public.js";
import { studentIndex } from "../../../schema/student-index.js";
import { NumbersService } from "../../foundation/numbers/index.js";
import { OutboxConsumerService } from "../../foundation/outbox/index.js";
import { TaskExecutionService } from "../../foundation/tasks/index.js";
import {
  type IdentityContext,
  IdentityContextService,
} from "../../platform/identity-context/index.js";
import { ParamsService } from "../../platform/params/index.js";
import { PromotionTransfersService } from "../promotion-transfers/index.js";
import {
  type RolloverCreatedIds,
  RolloverRepository,
  type RolloverRow,
} from "./rollover.repository.js";
import { RolloverPlanner, startYearOf } from "./rollover-planner.js";

/**
 * 学年切换的 worker 执行器：请求线程只登记记录、任务与事件，这里在目标事务内
 * 生成新学年学籍、处理毕业与留级、复制任课与新起始年级空班，并按 id 幂等重跑。
 * 毕业去向选“送对口”时，毕业生在本事务内生成待确认升学转入，撤回时一并取消。
 */
@Injectable()
export class RolloverExecutionService {
  constructor(
    @Inject(RolloverRepository) private readonly repository: RolloverRepository,
    @Inject(RolloverPlanner) private readonly planner: RolloverPlanner,
    @Inject(TenantService) private readonly tenants: TenantService,
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService,
    @Inject(ParamsService) private readonly params: ParamsService,
    @Inject(OutboxConsumerService)
    private readonly consumer: OutboxConsumerService,
    @Inject(TaskExecutionService)
    private readonly tasks: TaskExecutionService,
    @Inject(PromotionTransfersService)
    private readonly promotions: PromotionTransfersService,
    @Inject(NumbersService) private readonly numbers: NumbersService,
  ) {}

  async run(reference: OutboxReference) {
    const event = await this.consumer.read("rollover.run.requested", reference);
    const row = await this.repository.byId(event.payload.recordId);
    if (!row || !["pending", "running"].includes(row.status))
      return { skipped: true };
    const actor = await this.actor(row);
    await this.start(row.taskId);
    const school = await this.tenants.forSchool(row.schoolId);
    try {
      if (school.datasourceKey === "default") {
        return await this.consumer.consume(
          "default",
          "rollover.run.finish",
          event.topic,
          reference,
          async (tx) => {
            const locked = await this.repository.lockById(tx, row.id);
            if (!locked || !["pending", "running"].includes(locked.status))
              return { skipped: true };
            const outcome = await this.apply(tx, locked, actor);
            const days = await this.params
              .get("rollover.undo_days")
              .catch(() => 7);
            const deadline = new Date(Date.now() + days * 86_400_000);
            await this.repository.markDone(tx, {
              id: locked.id,
              actorId: actor.identityId,
              summary: outcome.summary,
              createdIds: outcome.createdIds,
              undoDeadline: deadline,
            });
            await this.finishTask(tx, locked.taskId, outcome.summary);
            await this.contexts.invalidate().catch(() => {});
            return { ...outcome.summary };
          },
        );
      }
      // 独立数据源：先在学校库本地事务落学籍等业务行（含本地审计 outbox），
      // 再回平台库收敛索引、升学转入、批次状态与消费回执；任一阶段失败可重跑收敛。
      const local = await this.applyLocal(row, actor, school.datasourceKey);
      return await this.consumer.consume(
        "default",
        "rollover.run.finish",
        event.topic,
        reference,
        async (tx) => {
          const locked = await this.repository.lockById(tx, row.id);
          if (!locked || !["pending", "running"].includes(locked.status))
            return { skipped: true };
          const days = await this.params
            .get("rollover.undo_days")
            .catch(() => 7);
          const deadline = new Date(Date.now() + days * 86_400_000);
          const finished = await this.finishPlatform(tx, locked, actor, local);
          await this.repository.markDone(tx, {
            id: locked.id,
            actorId: actor.identityId,
            summary: finished.summary,
            createdIds: finished.createdIds,
            undoDeadline: deadline,
          });
          await this.finishTask(tx, locked.taskId, finished.summary);
          await this.contexts.invalidate().catch(() => {});
          return { ...finished.summary };
        },
      );
    } catch (error) {
      await this.repository
        .transaction(async (tx) => {
          const locked = await this.repository.lockById(tx, row.id);
          if (locked?.status === "running")
            await this.repository.markFailed(tx, row.id, "学年切换执行失败");
        })
        .catch(() => {});
      await this.failTask(row.taskId);
      throw error;
    }
  }

  async undo(reference: OutboxReference) {
    const event = await this.consumer.read(
      "rollover.undo.requested",
      reference,
    );
    const row = await this.repository.byId(event.payload.recordId);
    if (!row) return { skipped: true };
    if (row.status !== "undoing") return { skipped: true };
    const actor = await this.actor(row);
    const school = await this.tenants.forSchool(row.schoolId);
    try {
      if (school.datasourceKey === "default") {
        return await this.consumer.consume(
          "default",
          "rollover.undo.finish",
          event.topic,
          reference,
          async (tx) => {
            const locked = await this.repository.lockById(tx, row.id);
            if (locked?.status !== "undoing") return { skipped: true };
            const undone = await this.revert(tx, locked, actor);
            await this.repository.audit(tx, {
              id: randomUUID(),
              userId: actor.userId,
              identityId: actor.identityId,
              orgId: actor.orgId,
              schoolId: locked.schoolId,
              action: "school.rollover.undo",
              targetType: "school_rollover",
              targetId: locked.id,
              changes: { undone },
              ip: "worker",
              userAgent: "worker",
              traceId: randomUUID(),
              createdAt: new Date(),
            });
            await this.repository.markUndone(tx, locked.id, actor.identityId);
            return { undone };
          },
        );
      }
      // 独立数据源撤回：先在平台库拦截已确认升学（20005 须在动学校行之前），
      // 再在学校库本地事务回滚业务行，最后平台收敛取消转入、恢复索引与批次状态。
      await this.assertUndoableOnPlatform(row);
      const undoneLocal = await this.revertLocal(
        row,
        actor,
        school.datasourceKey,
      );
      return await this.consumer.consume(
        "default",
        "rollover.undo.finish",
        event.topic,
        reference,
        async (tx) => {
          const locked = await this.repository.lockById(tx, row.id);
          if (locked?.status !== "undoing") return { skipped: true };
          const undonePlatform = await this.finishUndoOnPlatform(
            tx,
            locked,
            actor,
          );
          const undone = undonePlatform + undoneLocal;
          await this.repository.audit(tx, {
            id: randomUUID(),
            userId: actor.userId,
            identityId: actor.identityId,
            orgId: actor.orgId,
            schoolId: locked.schoolId,
            action: "school.rollover.undo",
            targetType: "school_rollover",
            targetId: locked.id,
            changes: { undone },
            ip: "worker",
            userAgent: "worker",
            traceId: randomUUID(),
            createdAt: new Date(),
          });
          await this.repository.markUndone(tx, locked.id, actor.identityId);
          return { undone };
        },
      );
    } catch (error) {
      await this.repository.revertUndo(row.id).catch(() => {});
      throw error;
    }
  }

  private async apply(
    tx: SchoolTransaction,
    row: RolloverRow,
    actor: IdentityContext,
  ) {
    const schoolId = row.schoolId;
    const [current, target, profile] = await Promise.all([
      this.repository.currentYear(),
      this.repository.year(row.academicYearId),
      this.repository.profile(schoolId),
    ]);
    if (!current || !target || !profile) throw new Error("学年或学校档案缺失");
    const school = await this.tenants.forSchoolTransaction(tx, schoolId);
    const plan = await this.planner.plan(
      school,
      schoolId,
      {
        stages: profile.stages as number[],
        stageYears: profile.stageYears as Record<string, number>,
      },
      current,
      startYearOf(target),
      row.options,
    );
    const actorId = actor.identityId;
    const now = new Date();
    // 重跑沿用上一轮已记录的新增 ID，撤回时不会漏掉早先生成的数据。
    const previous = (row.createdIds ?? {}) as RolloverCreatedIds;
    const created: RolloverCreatedIds = {
      enrollments: [...(previous.enrollments ?? [])],
      classes: [...(previous.classes ?? [])],
      archivedClasses: [...(previous.archivedClasses ?? [])],
      assignments: [...(previous.assignments ?? [])],
      graduatedStudents: [...(previous.graduatedStudents ?? [])],
      suspendedStudents: [...(previous.suspendedStudents ?? [])],
      archivedTeachingClasses: [...(previous.archivedTeachingClasses ?? [])],
    };

    // 毕业：归档班级、学生转毕业、学生索引同步。
    if (plan.graduatingClassIds.length) {
      await tx
        .update(school.t.classes)
        .set({
          status: 0,
          version: sql`${school.t.classes.version} + 1`,
          updatedBy: actorId,
          updatedAt: now,
        })
        .where(inArray(school.t.classes.id, plan.graduatingClassIds));
      created.archivedClasses?.push(...plan.graduatingClassIds);
    }
    const graduatingIds = plan.graduatingStudents.map((student) => student.id);
    if (graduatingIds.length) {
      await tx
        .update(school.t.students)
        .set({
          status: "graduated",
          version: sql`${school.t.students.version} + 1`,
          updatedBy: actorId,
          updatedAt: now,
        })
        .where(inArray(school.t.students.id, graduatingIds));
      await tx
        .update(studentIndex)
        .set({
          status: "graduated",
          version: sql`${studentIndex.version} + 1`,
          updatedAt: now,
          updatedBy: actorId,
          history: sql`jsonb_build_array(jsonb_build_object('schoolId',${studentIndex.schoolId}::text,'studentId',${studentIndex.studentId}::text,'status','graduated','at',now())) || ${studentIndex.history}`,
        })
        .where(
          and(
            eq(studentIndex.schoolId, schoolId),
            inArray(studentIndex.studentId, graduatingIds),
            isNull(studentIndex.deletedAt),
          ),
        );
      created.graduatedStudents?.push(...graduatingIds);
    }

    // 毕业送对口：毕业生在本事务内生成待确认升学转入，目标校确认后建档。
    if (
      (row.options as { graduation?: string })?.graduation === "transfer" &&
      plan.graduatingStudents.length
    ) {
      const targetSchoolId = profile.counterpartSchoolId ?? null;
      if (!targetSchoolId || targetSchoolId.toLowerCase() === schoolId)
        throw new ApiException(90001, {
          fields: {
            graduation: [
              "尚未设置有效的对口学校，请先到学校档案里维护后再送对口",
            ],
          },
        });
      const alreadySent = new Set(created.promotionTransfers ?? []);
      const graduates = plan.graduatingStudents
        .filter((student) => !alreadySent.has(student.id))
        .map((student) => ({
          studentId: student.id,
          studentIndexId: student.indexId,
          studentName: student.name,
          idType: student.idType,
          idCardEnc: student.idCardEnc,
          idCardHash: student.idCardHash,
          gender: student.gender,
          birthday: student.birthday,
        }));
      const generated = await this.promotions.generateForGraduates(tx, {
        rolloverId: row.id,
        fromSchoolId: schoolId,
        toSchoolId: targetSchoolId.toLowerCase(),
        requesterIdentityId: actor.identityId,
        actorUserId: actor.userId,
        graduates,
        nextNo: () => this.numbers.next("transfer", tx),
      });
      created.promotionTransfers = [
        ...(created.promotionTransfers ?? []),
        ...generated.map((item) => item.id),
      ];
    }

    // 升级：读写同一班级行，新学年生成一条学籍，按 (学生, 学年) 唯一索引幂等。
    const existing = await this.repository.enrollmentsOf(school, target.id);
    const enrolled = new Set(existing.map((item) => item.studentId));
    for (const student of plan.promotingStudents) {
      if (enrolled.has(student.id)) continue;
      const id = v7();
      await tx.insert(school.t.studentEnrollments).values({
        id,
        studentId: student.id,
        academicYearId: target.id,
        classId: student.classId,
        createdBy: actorId,
        updatedBy: actorId,
      });
      created.enrollments?.push(id);
    }

    // 留级：在原年级的班级行（入学年份 +1）下生成新学年学籍。
    for (const student of plan.repeatStudents) {
      const classId = await this.ensureClass(
        tx,
        school,
        student.target,
        created,
        actorId,
      );
      if (enrolled.has(student.id)) continue;
      const id = v7();
      await tx.insert(school.t.studentEnrollments).values({
        id,
        studentId: student.id,
        academicYearId: target.id,
        classId,
        createdBy: actorId,
        updatedBy: actorId,
      });
      created.enrollments?.push(id);
    }

    // 休学：不生成新学年学籍，只改学生状态。
    if (plan.suspendStudents.length) {
      const ids = plan.suspendStudents.map((student) => student.id);
      await tx
        .update(school.t.students)
        .set({
          status: "suspended",
          version: sql`${school.t.students.version} + 1`,
          updatedBy: actorId,
          updatedAt: now,
        })
        .where(inArray(school.t.students.id, ids));
      created.suspendedStudents?.push(...ids);
    }

    // 新学年起始年级空班。
    for (const spec of plan.emptyClassSpecs)
      await this.ensureClass(tx, school, spec, created, actorId);

    // 任课复制：只复制当前学年，教学任课按学期序号映射到新学年同学期。
    if (row.options.assignments === "follow") {
      const [currentSemesters, targetSemesters] = await Promise.all([
        this.repository.semesters(current.id),
        this.repository.semesters(target.id),
      ]);
      const termOf = new Map(
        currentSemesters.map((item) => [item.id, item.term]),
      );
      const targetByTerm = new Map(
        targetSemesters.map((item) => [item.term, item.id]),
      );
      const assignments = await this.repository.assignmentsOf(
        school,
        current.id,
      );
      for (const assignment of assignments) {
        const semesterId = assignment.semesterId
          ? (targetByTerm.get(termOf.get(assignment.semesterId) ?? 0) ?? null)
          : null;
        if (assignment.semesterId && !semesterId) continue;
        const id = v7();
        await tx.insert(school.t.teacherAssignments).values({
          id,
          teacherProfileId: assignment.teacherProfileId,
          classKind: assignment.classKind,
          classId: assignment.classId,
          academicYearId: target.id,
          semesterId,
          subject: assignment.subject,
          isHead: assignment.isHead,
          createdBy: actorId,
          updatedBy: actorId,
        });
        created.assignments?.push(id);
      }
    }

    // 教学班按学期开设、不复制，上学年教学班在切换时统一归档。
    const teachingClasses = await this.repository.teachingClassesOf(
      school,
      current.id,
    );
    const activeTeaching = teachingClasses
      .filter((item) => item.status === 1)
      .map((item) => item.id);
    if (activeTeaching.length) {
      await tx
        .update(school.t.teachingClasses)
        .set({
          status: 0,
          version: sql`${school.t.teachingClasses.version} + 1`,
          updatedBy: actorId,
          updatedAt: now,
        })
        .where(inArray(school.t.teachingClasses.id, activeTeaching));
      created.archivedTeachingClasses?.push(...activeTeaching);
    }

    return { summary: plan.totals, createdIds: created };
  }

  /**
   * 独立数据源第一阶段：在学校库本地事务内写学籍、班级、任课与学生状态，
   * 同事务写本地 audit.recorded outbox；平台侧索引与升学转入由第二阶段收敛。
   * 重跑守卫：已达目标状态的行不重复 +version，已有学籍/任课按既有行复用。
   * 已进入 createdIds 的学生再规划时 planner 不再选（状态已变），故首次规划
   * 快照须从本地学生行按 createdIds 重建在岗毕业生（见 finishPlatform 前重建）。
   */
  private async applyLocal(
    row: RolloverRow,
    actor: IdentityContext,
    datasourceKey: string,
  ) {
    return this.repository.transactionFor(datasourceKey, async (tx) => {
      const schoolId = row.schoolId;
      const [current, target, profile] = await Promise.all([
        this.repository.currentYear(),
        this.repository.year(row.academicYearId),
        this.repository.profile(schoolId),
      ]);
      if (!current || !target || !profile)
        throw new Error("学年或学校档案缺失");
      const school = await this.tenants.forSchoolTransaction(tx, schoolId);
      const plan = await this.planner.plan(
        school,
        schoolId,
        {
          stages: profile.stages as number[],
          stageYears: profile.stageYears as Record<string, number>,
        },
        current,
        startYearOf(target),
        row.options,
      );
      const actorId = actor.identityId;
      const now = new Date();
      const previous = (row.createdIds ?? {}) as RolloverCreatedIds;
      const created: RolloverCreatedIds = {
        enrollments: [...(previous.enrollments ?? [])],
        classes: [...(previous.classes ?? [])],
        archivedClasses: [...(previous.archivedClasses ?? [])],
        assignments: [...(previous.assignments ?? [])],
        graduatedStudents: [...(previous.graduatedStudents ?? [])],
        suspendedStudents: [...(previous.suspendedStudents ?? [])],
        archivedTeachingClasses: [...(previous.archivedTeachingClasses ?? [])],
        promotionTransfers: [...(previous.promotionTransfers ?? [])],
      };
      const known = (list: string[] | undefined, id: string) =>
        !!list?.includes(id);
      if (plan.graduatingClassIds.length) {
        const pending = plan.graduatingClassIds.filter(
          (id) => !known(created.archivedClasses, id),
        );
        if (pending.length) {
          await tx
            .update(school.t.classes)
            .set({
              status: 0,
              version: sql`${school.t.classes.version} + 1`,
              updatedBy: actorId,
              updatedAt: now,
            })
            .where(
              and(
                inArray(school.t.classes.id, pending),
                eq(school.t.classes.status, 1),
              ),
            );
          created.archivedClasses?.push(...pending);
        }
      }
      const graduatingIds = plan.graduatingStudents.map(
        (student) => student.id,
      );
      if (graduatingIds.length) {
        const pending = graduatingIds.filter(
          (id) => !known(created.graduatedStudents, id),
        );
        if (pending.length) {
          await tx
            .update(school.t.students)
            .set({
              status: "graduated",
              version: sql`${school.t.students.version} + 1`,
              updatedBy: actorId,
              updatedAt: now,
            })
            .where(
              and(
                inArray(school.t.students.id, pending),
                eq(school.t.students.status, "studying"),
              ),
            );
          created.graduatedStudents?.push(...pending);
        }
      }
      const existing = await this.repository.enrollmentsOf(school, target.id);
      const enrolled = new Set(existing.map((item) => item.studentId));
      for (const student of plan.promotingStudents) {
        if (enrolled.has(student.id)) continue;
        const id = v7();
        await tx.insert(school.t.studentEnrollments).values({
          id,
          studentId: student.id,
          academicYearId: target.id,
          classId: student.classId,
          createdBy: actorId,
          updatedBy: actorId,
        });
        created.enrollments?.push(id);
      }
      for (const student of plan.repeatStudents) {
        const classId = await this.ensureClass(
          tx,
          school,
          student.target,
          created,
          actorId,
        );
        if (enrolled.has(student.id)) continue;
        const id = v7();
        await tx.insert(school.t.studentEnrollments).values({
          id,
          studentId: student.id,
          academicYearId: target.id,
          classId,
          createdBy: actorId,
          updatedBy: actorId,
        });
        created.enrollments?.push(id);
      }
      if (plan.suspendStudents.length) {
        const ids = plan.suspendStudents.map((student) => student.id);
        const pending = ids.filter(
          (id) => !known(created.suspendedStudents, id),
        );
        if (pending.length) {
          await tx
            .update(school.t.students)
            .set({
              status: "suspended",
              version: sql`${school.t.students.version} + 1`,
              updatedBy: actorId,
              updatedAt: now,
            })
            .where(
              and(
                inArray(school.t.students.id, pending),
                eq(school.t.students.status, "studying"),
              ),
            );
          created.suspendedStudents?.push(...pending);
        }
      }
      for (const spec of plan.emptyClassSpecs)
        await this.ensureClass(tx, school, spec, created, actorId);
      if (row.options.assignments === "follow") {
        const [currentSemesters, targetSemesters] = await Promise.all([
          this.repository.semesters(current.id),
          this.repository.semesters(target.id),
        ]);
        const termOf = new Map(
          currentSemesters.map((item) => [item.id, item.term]),
        );
        const targetByTerm = new Map(
          targetSemesters.map((item) => [item.term, item.id]),
        );
        const assignments = await this.repository.assignmentsOf(
          school,
          current.id,
        );
        const existingAssignments = await this.repository.assignmentsOf(
          school,
          target.id,
        );
        const seenAssignment = new Set(
          existingAssignments.map(
            (a) =>
              `${a.teacherProfileId}:${a.classKind}:${a.classId}:${a.semesterId ?? ""}:${a.subject}:${a.isHead ? 1 : 0}`,
          ),
        );
        for (const assignment of assignments) {
          const semesterId = assignment.semesterId
            ? (targetByTerm.get(termOf.get(assignment.semesterId) ?? 0) ?? null)
            : null;
          if (assignment.semesterId && !semesterId) continue;
          const fingerprint = `${assignment.teacherProfileId}:${assignment.classKind}:${assignment.classId}:${semesterId ?? ""}:${assignment.subject}:${assignment.isHead ? 1 : 0}`;
          if (seenAssignment.has(fingerprint)) continue;
          seenAssignment.add(fingerprint);
          const id = v7();
          await tx.insert(school.t.teacherAssignments).values({
            id,
            teacherProfileId: assignment.teacherProfileId,
            classKind: assignment.classKind,
            classId: assignment.classId,
            academicYearId: target.id,
            semesterId,
            subject: assignment.subject,
            isHead: assignment.isHead,
            createdBy: actorId,
            updatedBy: actorId,
          });
          created.assignments?.push(id);
        }
      }
      const teachingClasses = await this.repository.teachingClassesOf(
        school,
        current.id,
      );
      const activeTeaching = teachingClasses
        .filter((item) => item.status === 1)
        .map((item) => item.id);
      const pendingTeaching = activeTeaching.filter(
        (id) => !known(created.archivedTeachingClasses, id),
      );
      if (pendingTeaching.length) {
        await tx
          .update(school.t.teachingClasses)
          .set({
            status: 0,
            version: sql`${school.t.teachingClasses.version} + 1`,
            updatedBy: actorId,
            updatedAt: now,
          })
          .where(
            and(
              inArray(school.t.teachingClasses.id, pendingTeaching),
              eq(school.t.teachingClasses.status, 1),
            ),
          );
        created.archivedTeachingClasses?.push(...pendingTeaching);
      }
      // 毕业生快照：本次新毕业的从 plan 取；重跑时已毕业学生不在 plan 中，
      // 按已记录的 graduatedStudents 从本地行补齐，保证平台收敛不丢人。
      const snapshotById = new Map(
        plan.graduatingStudents.map((student) => [student.id, student]),
      );
      const graduateIds = [
        ...new Set([
          ...plan.graduatingStudents.map((student) => student.id),
          ...(created.graduatedStudents ?? []),
        ]),
      ];
      // 已记录但不在本轮 plan 的毕业生：其学生行仍在本地，索引/转学快照需补。
      // 若本地行已不在（被删），平台侧按索引现状幂等跳过，不伪造快照。
      const missing = graduateIds.filter((id) => !snapshotById.has(id));
      const graduates = [...snapshotById.values()];
      if (missing.length) {
        const rows = await tx
          .select({
            id: school.t.students.id,
            indexId: school.t.students.studentIndexId,
            name: school.t.students.name,
            idType: school.t.students.idType,
            idCardEnc: school.t.students.idCardEnc,
            idCardHash: school.t.students.idCardHash,
            gender: school.t.students.gender,
            birthday: school.t.students.birthday,
          })
          .from(school.t.students)
          .where(inArray(school.t.students.id, missing));
        for (const r of rows) graduates.push(r);
      }
      await this.repository.auditWrite(tx, datasourceKey, {
        userId: actor.userId,
        identityId: actor.identityId,
        orgId: actor.orgId,
        schoolId,
        action: "school.rollover.local",
        targetType: "school_rollover",
        targetId: row.id,
        changes: { summary: plan.totals },
        ip: "worker",
        userAgent: "worker",
        traceId: randomUUID(),
        createdAt: now,
      });
      return {
        summary: plan.totals,
        createdIds: created,
        graduates,
        counterpartSchoolId: profile.counterpartSchoolId ?? null,
      };
    });
  }

  /** 独立数据源第二阶段：平台库同步学生索引、升学转入与编号，与批次状态同事务。 */
  private async finishPlatform(
    tx: SchoolTransaction,
    row: RolloverRow,
    actor: IdentityContext,
    local: Awaited<ReturnType<RolloverExecutionService["applyLocal"]>>,
  ) {
    const schoolId = row.schoolId;
    const now = new Date();
    const actorId = actor.identityId;
    const created = local.createdIds;
    const graduatingIds = local.graduates.map((student) => student.id);
    if (graduatingIds.length) {
      await tx
        .update(studentIndex)
        .set({
          status: "graduated",
          version: sql`${studentIndex.version} + 1`,
          updatedAt: now,
          updatedBy: actorId,
          history: sql`jsonb_build_array(jsonb_build_object('schoolId',${studentIndex.schoolId}::text,'studentId',${studentIndex.studentId}::text,'status','graduated','at',now())) || ${studentIndex.history}`,
        })
        .where(
          and(
            eq(studentIndex.schoolId, schoolId),
            inArray(studentIndex.studentId, graduatingIds),
            eq(studentIndex.status, "studying"),
            isNull(studentIndex.deletedAt),
          ),
        );
    }
    if (
      (row.options as { graduation?: string })?.graduation === "transfer" &&
      local.graduates.length
    ) {
      const targetSchoolId = local.counterpartSchoolId;
      if (!targetSchoolId || targetSchoolId.toLowerCase() === schoolId)
        throw new ApiException(90001, {
          fields: {
            graduation: [
              "尚未设置有效的对口学校，请先到学校档案里维护后再送对口",
            ],
          },
        });
      // 按平台侧既有转入收敛：查本次 rollover_id 已生成转入的学生集合，跳过已送。
      const existing = await tx
        .select({ studentId: promotionTransfers.studentId })
        .from(promotionTransfers)
        .where(
          and(
            eq(promotionTransfers.rolloverId, row.id),
            isNull(promotionTransfers.deletedAt),
          ),
        );
      const sent = new Set(existing.map((item) => item.studentId));
      const pendingGraduates = local.graduates
        .filter((student) => !sent.has(student.id))
        .map((student) => ({
          studentId: student.id,
          studentIndexId: student.indexId,
          studentName: student.name,
          idType: student.idType,
          idCardEnc: student.idCardEnc,
          idCardHash: student.idCardHash,
          gender: student.gender,
          birthday: student.birthday,
        }));
      if (pendingGraduates.length) {
        const generated = await this.promotions.generateForGraduates(tx, {
          rolloverId: row.id,
          fromSchoolId: schoolId,
          toSchoolId: targetSchoolId.toLowerCase(),
          requesterIdentityId: actor.identityId,
          actorUserId: actor.userId,
          graduates: pendingGraduates,
          nextNo: () => this.numbers.next("transfer", tx),
        });
        created.promotionTransfers = [
          ...(created.promotionTransfers ?? []),
          ...generated.map((item) => item.id),
        ];
      }
    }
    return { summary: local.summary, createdIds: created };
  }

  /** 撤回前平台侧拦截：已有被目标校确认的升学时不允许撤回（20005）。 */
  private async assertUndoableOnPlatform(row: RolloverRow) {
    // 以 rollover_id 查询为准，created_ids 未落库时也能拦截。
    const approved = await this.repository.blockingPromotions(row.id);
    if (approved > 0)
      throw new ApiException(20005, {
        fields: {
          version: [
            `已有 ${approved} 名毕业生被对口学校确认建档，无法撤回本次升级`,
          ],
        },
      });
  }

  /** 独立数据源撤回第一阶段：学校库本地回滚学籍/班级/学生状态并写本地审计。 */
  private async revertLocal(
    row: RolloverRow,
    actor: IdentityContext,
    datasourceKey: string,
  ) {
    return this.repository.transactionFor(datasourceKey, async (tx) => {
      const school = await this.tenants.forSchoolTransaction(tx, row.schoolId);
      const createdIds = (row.createdIds ?? {}) as RolloverCreatedIds;
      const actorId = actor.identityId;
      const now = new Date();
      let undone = 0;
      if (createdIds.enrollments?.length) {
        await tx
          .update(school.t.studentEnrollments)
          .set({
            deletedAt: now,
            version: sql`${school.t.studentEnrollments.version} + 1`,
            updatedBy: actorId,
            updatedAt: now,
          })
          .where(
            inArray(school.t.studentEnrollments.id, createdIds.enrollments),
          );
        undone += createdIds.enrollments.length;
      }
      if (createdIds.assignments?.length) {
        await tx
          .update(school.t.teacherAssignments)
          .set({
            deletedAt: now,
            version: sql`${school.t.teacherAssignments.version} + 1`,
            updatedBy: actorId,
            updatedAt: now,
          })
          .where(
            inArray(school.t.teacherAssignments.id, createdIds.assignments),
          );
        undone += createdIds.assignments.length;
      }
      if (createdIds.classes?.length) {
        const referenced = await tx
          .select({ id: school.t.studentEnrollments.classId })
          .from(school.t.studentEnrollments)
          .where(
            and(
              inArray(school.t.studentEnrollments.classId, createdIds.classes),
              isNull(school.t.studentEnrollments.deletedAt),
            ),
          );
        const blocked = new Set(referenced.map((item) => item.id));
        const removable = createdIds.classes.filter((id) => !blocked.has(id));
        if (removable.length) {
          await tx
            .update(school.t.classes)
            .set({
              deletedAt: now,
              version: sql`${school.t.classes.version} + 1`,
              updatedBy: actorId,
              updatedAt: now,
            })
            .where(inArray(school.t.classes.id, removable));
          undone += removable.length;
        }
      }
      if (createdIds.archivedClasses?.length) {
        await tx
          .update(school.t.classes)
          .set({
            status: 1,
            version: sql`${school.t.classes.version} + 1`,
            updatedBy: actorId,
            updatedAt: now,
          })
          .where(inArray(school.t.classes.id, createdIds.archivedClasses));
        undone += createdIds.archivedClasses.length;
      }
      if (createdIds.archivedTeachingClasses?.length) {
        await tx
          .update(school.t.teachingClasses)
          .set({
            status: 1,
            version: sql`${school.t.teachingClasses.version} + 1`,
            updatedBy: actorId,
            updatedAt: now,
          })
          .where(
            inArray(
              school.t.teachingClasses.id,
              createdIds.archivedTeachingClasses,
            ),
          );
        undone += createdIds.archivedTeachingClasses.length;
      }
      const restored = [
        ...(createdIds.graduatedStudents ?? []),
        ...(createdIds.suspendedStudents ?? []),
      ];
      if (restored.length) {
        await tx
          .update(school.t.students)
          .set({
            status: "studying",
            version: sql`${school.t.students.version} + 1`,
            updatedBy: actorId,
            updatedAt: now,
          })
          .where(inArray(school.t.students.id, restored));
        undone += restored.length;
      }
      await this.repository.auditWrite(tx, datasourceKey, {
        userId: actor.userId,
        identityId: actor.identityId,
        orgId: actor.orgId,
        schoolId: row.schoolId,
        action: "school.rollover.undo.local",
        targetType: "school_rollover",
        targetId: row.id,
        changes: { undone },
        ip: "worker",
        userAgent: "worker",
        traceId: randomUUID(),
        createdAt: now,
      });
      return undone;
    });
  }

  /** 独立数据源撤回第二阶段：平台库取消未确认升学、恢复学生索引。 */
  private async finishUndoOnPlatform(
    tx: SchoolTransaction,
    row: RolloverRow,
    actor: IdentityContext,
  ) {
    const createdIds = (row.createdIds ?? {}) as RolloverCreatedIds;
    const actorId = actor.identityId;
    const now = new Date();
    let undone = 0;
    // createdIds 未收敛时以 rollover_id 查询补齐，保证重跑可收敛。
    const rows = await tx
      .select({
        id: promotionTransfers.id,
        status: promotionTransfers.status,
      })
      .from(promotionTransfers)
      .where(
        and(
          eq(promotionTransfers.rolloverId, row.id),
          isNull(promotionTransfers.deletedAt),
        ),
      )
      .for("update");
    const approved = rows.filter((item) => item.status === "approved");
    if (approved.length)
      throw new ApiException(20005, {
        fields: {
          version: [
            `已有 ${approved.length} 名毕业生被对口学校确认建档，无法撤回本次升级`,
          ],
        },
      });
    const pending = rows.filter((item) => item.status === "pending");
    for (const item of pending) {
      await tx
        .update(promotionTransfers)
        .set({
          status: "cancelled",
          decidedAt: now,
          decidedBy: actorId,
          comment: "学年升级已撤回，升学转入同步取消",
          version: sql`${promotionTransfers.version} + 1`,
          updatedBy: actorId,
          updatedAt: now,
        })
        .where(eq(promotionTransfers.id, item.id));
      undone += 1;
    }
    if (createdIds.graduatedStudents?.length) {
      await tx
        .update(studentIndex)
        .set({
          status: "studying",
          version: sql`${studentIndex.version} + 1`,
          updatedAt: now,
          updatedBy: actorId,
          history: sql`jsonb_build_array(jsonb_build_object('schoolId',${studentIndex.schoolId}::text,'studentId',${studentIndex.studentId}::text,'status','studying','at',now())) || ${studentIndex.history}`,
        })
        .where(
          and(
            eq(studentIndex.schoolId, row.schoolId),
            inArray(studentIndex.studentId, createdIds.graduatedStudents),
            eq(studentIndex.status, "graduated"),
            isNull(studentIndex.deletedAt),
          ),
        );
    }
    await this.contexts.invalidate().catch(() => {});
    return undone;
  }

  private async revert(
    tx: SchoolTransaction,
    row: RolloverRow,
    actor: IdentityContext,
  ) {
    const school = await this.tenants.forSchoolTransaction(tx, row.schoolId);
    const createdIds = (row.createdIds ?? {}) as RolloverCreatedIds;
    const actorId = actor.identityId;
    const now = new Date();
    let undone = 0;

    // 本次生成的升学转入：已确认建档的毕业生不能再撤回（20005），未确认的随撤回取消。
    const promotionIds = createdIds.promotionTransfers ?? [];
    if (promotionIds.length) {
      const promotions = await tx
        .select({
          id: promotionTransfers.id,
          status: promotionTransfers.status,
          studentName: promotionTransfers.studentName,
        })
        .from(promotionTransfers)
        .where(
          and(
            inArray(promotionTransfers.id, promotionIds),
            isNull(promotionTransfers.deletedAt),
          ),
        )
        .for("update");
      const approved = promotions.filter((item) => item.status === "approved");
      if (approved.length)
        throw new ApiException(20005, {
          fields: {
            version: [
              `已有 ${approved.length} 名毕业生被对口学校确认建档，无法撤回本次升级`,
            ],
          },
        });
      const pending = promotions.filter((item) => item.status === "pending");
      for (const item of pending) {
        await tx
          .update(promotionTransfers)
          .set({
            status: "cancelled",
            decidedAt: now,
            decidedBy: actorId,
            comment: "学年升级已撤回，升学转入同步取消",
            version: sql`${promotionTransfers.version} + 1`,
            updatedBy: actorId,
            updatedAt: now,
          })
          .where(eq(promotionTransfers.id, item.id));
        undone += 1;
      }
    }

    if (createdIds.enrollments?.length) {
      await tx
        .update(school.t.studentEnrollments)
        .set({
          deletedAt: now,
          version: sql`${school.t.studentEnrollments.version} + 1`,
          updatedBy: actorId,
          updatedAt: now,
        })
        .where(inArray(school.t.studentEnrollments.id, createdIds.enrollments));
      undone += createdIds.enrollments.length;
    }
    if (createdIds.assignments?.length) {
      await tx
        .update(school.t.teacherAssignments)
        .set({
          deletedAt: now,
          version: sql`${school.t.teacherAssignments.version} + 1`,
          updatedBy: actorId,
          updatedAt: now,
        })
        .where(inArray(school.t.teacherAssignments.id, createdIds.assignments));
      undone += createdIds.assignments.length;
    }
    if (createdIds.classes?.length) {
      const referenced = await tx
        .select({ id: school.t.studentEnrollments.classId })
        .from(school.t.studentEnrollments)
        .where(
          and(
            inArray(school.t.studentEnrollments.classId, createdIds.classes),
            isNull(school.t.studentEnrollments.deletedAt),
          ),
        );
      const blocked = new Set(referenced.map((item) => item.id));
      const removable = createdIds.classes.filter((id) => !blocked.has(id));
      if (removable.length) {
        await tx
          .update(school.t.classes)
          .set({
            deletedAt: now,
            version: sql`${school.t.classes.version} + 1`,
            updatedBy: actorId,
            updatedAt: now,
          })
          .where(inArray(school.t.classes.id, removable));
        undone += removable.length;
      }
    }
    if (createdIds.archivedClasses?.length) {
      await tx
        .update(school.t.classes)
        .set({
          status: 1,
          version: sql`${school.t.classes.version} + 1`,
          updatedBy: actorId,
          updatedAt: now,
        })
        .where(inArray(school.t.classes.id, createdIds.archivedClasses));
      undone += createdIds.archivedClasses.length;
    }
    if (createdIds.archivedTeachingClasses?.length) {
      await tx
        .update(school.t.teachingClasses)
        .set({
          status: 1,
          version: sql`${school.t.teachingClasses.version} + 1`,
          updatedBy: actorId,
          updatedAt: now,
        })
        .where(
          inArray(
            school.t.teachingClasses.id,
            createdIds.archivedTeachingClasses,
          ),
        );
      undone += createdIds.archivedTeachingClasses.length;
    }
    const restored = [
      ...(createdIds.graduatedStudents ?? []),
      ...(createdIds.suspendedStudents ?? []),
    ];
    if (restored.length) {
      await tx
        .update(school.t.students)
        .set({
          status: "studying",
          version: sql`${school.t.students.version} + 1`,
          updatedBy: actorId,
          updatedAt: now,
        })
        .where(inArray(school.t.students.id, restored));
      undone += restored.length;
    }
    if (createdIds.graduatedStudents?.length) {
      await tx
        .update(studentIndex)
        .set({
          status: "studying",
          version: sql`${studentIndex.version} + 1`,
          updatedAt: now,
          updatedBy: actorId,
          history: sql`jsonb_build_array(jsonb_build_object('schoolId',${studentIndex.schoolId}::text,'studentId',${studentIndex.studentId}::text,'status','studying','at',now())) || ${studentIndex.history}`,
        })
        .where(
          and(
            eq(studentIndex.schoolId, row.schoolId),
            inArray(studentIndex.studentId, createdIds.graduatedStudents),
            isNull(studentIndex.deletedAt),
          ),
        );
    }
    await this.contexts.invalidate().catch(() => {});
    return undone;
  }

  private async ensureClass(
    tx: SchoolTransaction,
    school: Awaited<ReturnType<TenantService["forSchoolTransaction"]>>,
    spec: {
      stage: number;
      entryYear: number;
      classNo: number;
      name: string | null;
      collegeId: string | null;
      majorId: string | null;
    },
    created: RolloverCreatedIds,
    actorId: string,
  ) {
    const [existing] = await tx
      .select({ id: school.t.classes.id })
      .from(school.t.classes)
      .where(
        and(
          eq(school.t.classes.stage, spec.stage),
          eq(school.t.classes.entryYear, spec.entryYear),
          eq(school.t.classes.classNo, spec.classNo),
          spec.majorId
            ? eq(school.t.classes.majorId, spec.majorId)
            : isNull(school.t.classes.majorId),
          isNull(school.t.classes.deletedAt),
        ),
      );
    if (existing) return existing.id;
    const id = v7();
    await tx.insert(school.t.classes).values({
      id,
      stage: spec.stage,
      entryYear: spec.entryYear,
      classNo: spec.classNo,
      name: spec.name,
      collegeId: spec.collegeId,
      majorId: spec.majorId,
      status: 1,
      createdBy: actorId,
      updatedBy: actorId,
    });
    created.classes?.push(id);
    return id;
  }

  private async actor(row: RolloverRow): Promise<IdentityContext> {
    const identityId = row.createdBy ?? row.updatedBy;
    if (!identityId) throw new Error("学年切换缺少发起身份");
    return this.contexts.load(identityId, "admin");
  }

  private async start(taskId: string | null) {
    if (!taskId) return;
    const task = await this.tasks.checkpoint(taskId);
    if (task.status === "queued")
      await this.tasks.transition(task.id, task.version, { action: "start" });
  }

  private async finishTask(
    tx: SchoolTransaction,
    taskId: string | null,
    summary: RolloverTotals,
  ) {
    if (!taskId) return;
    const task = await this.tasks.checkpoint(taskId, tx);
    if (task.status !== "running") return;
    const total = summary.promoting + summary.graduating;
    await this.tasks.transition(
      taskId,
      task.version,
      {
        action: "finish",
        status: "succeeded",
        summary: {
          total,
          processed: total,
          succeeded: total,
          failed: 0,
          skipped: 0,
        },
      },
      tx,
    );
  }

  private async failTask(taskId: string | null) {
    if (!taskId) return;
    const task = await this.tasks.checkpoint(taskId).catch(() => null);
    if (task && task.status === "running")
      await this.tasks
        .transition(task.id, task.version, { action: "fail" })
        .catch(() => {});
  }
}
