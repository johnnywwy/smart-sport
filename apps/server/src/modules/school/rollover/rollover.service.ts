import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  type Rollover,
  type RolloverPreview,
  type RolloverPreviewInput,
  type RolloverRun,
  type RolloverUndo,
  type RolloverView,
  rolloverPreviewSchema,
  rolloverSchema,
  rolloverViewSchema,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { ApiException } from "../../../api-response.js";
import { TenantService } from "../../../infra/tenant/index.js";
import { OutboxService } from "../../foundation/outbox/index.js";
import { TasksService } from "../../foundation/tasks/index.js";
import {
  type IdentityContext,
  IdentityContextService,
} from "../../platform/identity-context/index.js";
import {
  type AcademicYearRow,
  RolloverRepository,
  type RolloverRow,
} from "./rollover.repository.js";
import { RolloverPlanner, startYearOf } from "./rollover-planner.js";

const RUN = "school:rollover:update";

/**
 * 学年切换（每校）：请求线程做预检查、预览与任务登记，实际升级与撤回由 worker 执行。
 * 全局当前学年仍由平台日历接口维护，切换只生成目标学年的学籍、班级与任课数据。
 */
@Injectable()
export class RolloverService {
  constructor(
    @Inject(RolloverRepository) private readonly repository: RolloverRepository,
    @Inject(RolloverPlanner) private readonly planner: RolloverPlanner,
    @Inject(TenantService) private readonly tenants: TenantService,
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService,
    @Inject(TasksService) private readonly tasks: TasksService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
  ) {}

  async view(actor: IdentityContext, schoolId: string): Promise<RolloverView> {
    await this.requireSchool(schoolId);
    const [current, profile] = await Promise.all([
      this.repository.currentYear(),
      this.repository.profile(schoolId),
    ]);
    const target = current
      ? await this.repository.draftAfter(startYearOf(current))
      : undefined;
    const rollover = target
      ? await this.repository.byYear(schoolId, target.id)
      : await this.repository.latest(schoolId);
    const startYear = target
      ? startYearOf(target)
      : current
        ? startYearOf(current) + 1
        : new Date().getUTCFullYear();
    const checks = await this.checks(
      schoolId,
      current,
      profile
        ? {
            stages: profile.stages as number[],
            stageYears: profile.stageYears as Record<string, number>,
          }
        : undefined,
      startYear,
    );
    return rolloverViewSchema.parse({
      currentAcademicYearId: current?.id ?? null,
      currentAcademicYearName: current?.name ?? null,
      targetAcademicYearId: target?.id ?? null,
      targetAcademicYearName: target?.name ?? null,
      rollover: rollover
        ? toRollover(
            rollover,
            actor.permissions.has(RUN),
            new Date(),
            target?.name ?? null,
          )
        : null,
      checks,
    });
  }

  async preview(
    _actor: IdentityContext,
    schoolId: string,
    input: RolloverPreviewInput,
  ): Promise<RolloverPreview> {
    await this.requireSchool(schoolId);
    const { current, target } = await this.requireContext(
      schoolId,
      input.academicYearId,
      false,
    );
    const profile = await this.requireProfile(schoolId);
    const school = await this.tenants.forSchool(schoolId);
    const startYear = target ? startYearOf(target) : startYearOf(current) + 1;
    const plan = await this.planner.plan(
      school,
      schoolId,
      profile,
      current,
      startYear,
      input.options,
    );
    return rolloverPreviewSchema.parse({
      currentAcademicYearId: current.id,
      targetAcademicYearId: target?.id ?? null,
      targetAcademicYearName: target?.name ?? null,
      grades: plan.grades,
      retained: plan.retained,
      emptyClasses: plan.emptyClasses,
      totals: plan.totals,
      checks: plan.checks,
    });
  }

  async run(
    actor: IdentityContext,
    schoolId: string,
    input: RolloverRun,
  ): Promise<Rollover> {
    await this.requireSchool(schoolId);
    const { current, target } = await this.requireContext(
      schoolId,
      input.academicYearId,
      true,
    );
    if (!target)
      throw new ApiException(90001, {
        fields: {
          academicYearId: ["未找到可升级的下一学年，请先由平台新建学年"],
        },
      });
    if (target.id === current.id)
      throw new ApiException(90001, {
        fields: { academicYearId: ["目标学年不能是当前学年"] },
      });
    if (target.status !== "draft")
      throw new ApiException(90001, {
        fields: { academicYearId: ["目标学年不是草稿状态，无法重复升级"] },
      });
    const profile = await this.requireProfile(schoolId);
    const school = await this.tenants.forSchool(schoolId);
    // 预览一次以校验选项，避免把非法留级/休学写入队列。
    await this.planner.plan(
      school,
      schoolId,
      profile,
      current,
      startYearOf(target),
      input.options,
    );
    const snapshot = await this.snapshot(actor);
    const row = await this.repository.transaction(async (tx) => {
      await this.repository.lock(tx, schoolId);
      const existing = await this.repository.byYear(schoolId, target.id);
      if (existing?.status === "running") throw new ApiException(20003);
      if (existing?.status === "undoing") throw new ApiException(20003);
      if (
        existing &&
        input.version !== undefined &&
        input.version !== existing.version
      )
        throw new ApiException(90002);
      const rollover = await this.repository.upsert(tx, {
        id: v7(),
        schoolId,
        academicYearId: target.id,
        options: input.options,
        actorId: actor.identityId,
      });
      if (!rollover) throw new Error("学年切换记录创建失败");
      const task = await this.tasks.create(
        actor,
        { type: "rollover", schoolId, summary: {} },
        tx,
      );
      await this.outbox.append(
        tx,
        {
          topic: "rollover.run.requested",
          schoolId,
          payload: { recordId: rollover.id, version: rollover.version },
        },
        actor.identityId,
      );
      await this.repository.audit(
        tx,
        auditInput(actor, schoolId, rollover, "school.rollover.run"),
      );
      const marked = await this.repository.markRunning(
        tx,
        rollover.id,
        task.id,
      );
      return marked ?? rollover;
    });
    await this.current(snapshot.revision);
    return toRollover(
      row,
      true,
      new Date(),
      (await this.repository.year(row.academicYearId))?.name ?? null,
    );
  }

  async undo(
    actor: IdentityContext,
    schoolId: string,
    input: RolloverUndo,
  ): Promise<Rollover> {
    await this.requireSchool(schoolId);
    const rollover = await this.repository.latest(schoolId);
    if (!rollover) throw new ApiException(90004);
    if (rollover.version !== input.version) throw new ApiException(90002);
    if (rollover.status === "undoing") throw new ApiException(20003);
    if (rollover.status !== "done")
      throw new ApiException(90001, {
        fields: { version: ["只有已完成的学年切换可以撤回"] },
      });
    if (!rollover.undoDeadline || rollover.undoDeadline.getTime() < Date.now())
      throw new ApiException(20004);
    const blockers = await this.blockers(rollover);
    if (blockers.length)
      throw new ApiException(20005, { fields: { version: blockers } });
    const snapshot = await this.snapshot(actor);
    const row = await this.repository.transaction(async (tx) => {
      await this.repository.lock(tx, schoolId);
      const marked = await this.repository.markUndoing(
        tx,
        rollover.id,
        input.version,
      );
      if (!marked) throw new ApiException(90002);
      await this.outbox.append(
        tx,
        {
          topic: "rollover.undo.requested",
          schoolId,
          payload: { recordId: marked.id, version: marked.version },
        },
        actor.identityId,
      );
      await this.repository.audit(
        tx,
        auditInput(actor, schoolId, marked, "school.rollover.undo.request"),
      );
      return marked;
    });
    await this.current(snapshot.revision);
    return toRollover(
      row,
      true,
      new Date(),
      (await this.repository.year(row.academicYearId))?.name ?? null,
    );
  }

  /** 平台为全部学校发起切换：登记每校待执行记录与任务，由 worker 逐校执行。 */
  async initiate(actor: IdentityContext, academicYearId: string) {
    const year = await this.repository.year(academicYearId);
    if (!year) throw new ApiException(90004);
    if (year.status !== "draft") throw new ApiException(90004);
    const schools = await this.repository.activeYears();
    const snapshot = await this.snapshot(actor);
    let count = 0;
    for (const school of schools) {
      const created = await this.repository.transaction(async (tx) => {
        await this.repository.lock(tx, school.id);
        const existing = await this.repository.byYear(school.id, year.id);
        if (existing && existing.status !== "undone") return false;
        const rollover = await this.repository.upsert(tx, {
          id: v7(),
          schoolId: school.id,
          academicYearId: year.id,
          options: {
            retained: [],
            graduation: "graduate",
            assignments: "follow",
          },
          actorId: actor.identityId,
        });
        if (!rollover) return false;
        const task = await this.tasks.create(
          actor,
          { type: "rollover", schoolId: school.id, summary: {} },
          tx,
        );
        await this.outbox.append(
          tx,
          {
            topic: "rollover.run.requested",
            schoolId: school.id,
            payload: { recordId: rollover.id, version: rollover.version },
          },
          actor.identityId,
        );
        await this.repository.markRunning(tx, rollover.id, task.id);
        return true;
      });
      if (created) count += 1;
    }
    await this.current(snapshot.revision);
    return { schools: count };
  }

  private async blockers(rollover: RolloverRow) {
    const schoolId = rollover.schoolId;
    const reasons: string[] = [];
    const imports = await this.repository.blockingImports(
      schoolId,
      rollover.academicYearId,
    );
    if (imports > 0) reasons.push("新学年已有导入批次");
    if (rollover.confirmedAt) {
      const transfers = await this.repository.blockingTransfers(
        schoolId,
        rollover.confirmedAt,
      );
      if (transfers > 0) reasons.push("新学年已有被确认的转学");
    }
    const promotions = await this.repository.blockingPromotions(rollover.id);
    if (promotions > 0)
      reasons.push(
        `已有 ${promotions} 名毕业生被对口学校确认建档，无法撤回本次升级`,
      );
    const school = await this.tenants.forSchool(schoolId);
    const createdIds = (rollover.createdIds ?? {}) as {
      enrollments?: string[];
      classes?: string[];
    };
    const variants = await this.repository.enrollmentsOf(
      school,
      rollover.academicYearId,
    );
    const created = new Set(createdIds.enrollments ?? []);
    if (variants.some((row) => !created.has(row.id)))
      reasons.push("新学年已产生其他业务数据");
    const classes = await this.repository.classesOf(school);
    const target = await this.repository.year(rollover.academicYearId);
    const targetYear = target ? startYearOf(target) : 0;
    const createdClasses = new Set(createdIds.classes ?? []);
    if (
      classes.some(
        (row) =>
          row.entryYear === targetYear &&
          row.status === 1 &&
          !createdClasses.has(row.id),
      )
    )
      reasons.push("新学年已手工新建班级");
    return reasons;
  }

  private async checks(
    schoolId: string,
    current: AcademicYearRow | undefined,
    profile:
      | { stages: number[]; stageYears: Record<string, number> }
      | undefined,
    startYear: number,
  ) {
    if (!current || !profile)
      return {
        unassignedStudents: 0,
        classesWithoutTeacher: 0,
        pendingTransfers: 0,
      };
    const school = await this.tenants.forSchool(schoolId);
    const plan = await this.planner.plan(
      school,
      schoolId,
      profile,
      current,
      startYear,
      { retained: [], graduation: "graduate", assignments: "follow" },
    );
    return plan.checks;
  }

  private async requireContext(
    _schoolId: string,
    academicYearId: string | undefined,
    requireTarget: boolean,
  ) {
    const current = await this.repository.currentYear();
    if (!current)
      throw new ApiException(90001, {
        fields: { academicYearId: ["当前学年未初始化"] },
      });
    const target = academicYearId
      ? await this.repository.year(academicYearId)
      : await this.repository.draftAfter(startYearOf(current));
    if (!target && requireTarget) throw new ApiException(90004);
    if (target && target.id === current.id)
      throw new ApiException(90001, {
        fields: { academicYearId: ["目标学年不能是当前学年"] },
      });
    return { current, target };
  }

  private async requireProfile(schoolId: string) {
    const profile = await this.repository.profile(schoolId);
    if (!profile || profile.deletedAt)
      throw new ApiException(90004, {
        fields: { schoolId: ["学校档案缺失，无法升级"] },
      });
    return {
      stages: profile.stages as number[],
      stageYears: profile.stageYears as Record<string, number>,
    };
  }

  private async requireSchool(schoolId: string) {
    const school = await this.repository.school(schoolId);
    if (!school) throw new ApiException(90004);
    if (school.type !== "school" || school.status !== 1)
      throw new ApiException(90004);
    return school;
  }

  private async snapshot(actor: IdentityContext) {
    const snapshot = await this.contexts.loadSnapshot(
      actor.identityId,
      actor.client,
    );
    if (
      snapshot.context.userId !== actor.userId ||
      snapshot.context.tokenVersion !== actor.tokenVersion
    )
      throw new ApiException(10005);
    return snapshot;
  }

  private async current(revision: string) {
    if (!(await this.contexts.isCurrent(revision)))
      throw new ServiceUnavailableException("身份权限正在变更，请重试");
  }
}

export function toRollover(
  row: RolloverRow,
  canUpdate: boolean,
  now: Date,
  yearName: string | null = null,
): Rollover {
  const allowedActions: ("run" | "undo")[] = [];
  if (canUpdate && ["pending", "failed", "done"].includes(row.status))
    allowedActions.push("run");
  if (
    canUpdate &&
    row.status === "done" &&
    row.undoDeadline &&
    row.undoDeadline.getTime() >= now.getTime()
  )
    allowedActions.push("undo");
  return rolloverSchema.parse({
    id: row.id,
    schoolId: row.schoolId,
    academicYearId: row.academicYearId,
    academicYearName: yearName,
    status: row.status,
    options: row.options,
    summary: row.summary ?? null,
    taskId: row.taskId ?? null,
    undoDeadline: row.undoDeadline?.toISOString() ?? null,
    confirmedAt: row.confirmedAt?.toISOString() ?? null,
    failureReason: row.failureReason ?? null,
    version: row.version,
    allowedActions,
  });
}

export function auditInput(
  actor: IdentityContext,
  schoolId: string,
  row: RolloverRow,
  action: string,
) {
  return {
    id: v7(),
    userId: actor.userId,
    identityId: actor.identityId,
    orgId: actor.orgId,
    schoolId,
    action,
    targetType: "school_rollover",
    targetId: row.id,
    changes: { academicYearId: row.academicYearId, status: row.status },
    ip: "http",
    userAgent: "admin",
    traceId: v7(),
    createdAt: new Date(),
  };
}
