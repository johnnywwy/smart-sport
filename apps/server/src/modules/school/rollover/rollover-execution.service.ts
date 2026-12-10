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
    try {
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
    try {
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
