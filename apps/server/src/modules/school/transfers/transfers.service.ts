import { Inject, Injectable, type OnModuleInit } from "@nestjs/common";
import {
  type TransferApprove,
  type TransferCancel,
  type TransferCreate,
  type TransferListQuery,
  type TransferReject,
  transferCapabilitiesSchema,
  transferSchema,
} from "@smart-sport/contracts";
import { and, eq, isNull } from "drizzle-orm";
import { v7 } from "uuid";
import { ApiException } from "../../../api-response.js";
import { MemberCredentials } from "../../../infra/crypto/member-credentials.js";
import {
  type SchoolDatabase,
  TenantService,
} from "../../../infra/tenant/index.js";
import type { SchoolTransaction } from "../../../infra/tenant/school-write.repository.js";
import { NotificationsService } from "../../foundation/notifications/index.js";
import { NumbersService } from "../../foundation/numbers/index.js";
import { OutboxService } from "../../foundation/outbox/index.js";
import { TodosService } from "../../foundation/todos/index.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { syncStudentLoginInTransaction } from "../../platform/mobile/index.js";
import { StudentsRepository } from "../students/index.js";
import {
  type TransferRow,
  TransfersRepository,
} from "./transfers.repository.js";

type Metadata = { traceId: string; ip: string; userAgent: string };
const APPROVE = "school:transfer:approve";
const UPDATE = "school:transfer:update";
const CREATE = "school:transfer:create";

/**
 * 转学双方确认：目标学校发起、原学校同意或拒绝、发起方撤回。
 * 同意在单个事务里完成原校转出、新校建档与索引迁移，任一步失败整体回滚。
 */
@Injectable()
export class TransfersService implements OnModuleInit {
  constructor(
    @Inject(TransfersRepository)
    private readonly repository: TransfersRepository,
    @Inject(StudentsRepository)
    private readonly students: StudentsRepository,
    @Inject(TenantService) private readonly tenants: TenantService,
    @Inject(TodosService) private readonly todos: TodosService,
    @Inject(NumbersService) private readonly numbers: NumbersService,
    @Inject(NotificationsService)
    private readonly notifications: NotificationsService,
    @Inject(MemberCredentials) private readonly credentials: MemberCredentials,
    @Inject(OutboxService) private readonly outbox: OutboxService,
  ) {}

  /** 待办中心处理转学待办时回到同一套业务动作，避免两处状态不一致。 */
  onModuleInit() {
    this.todos.registerHandler(
      "transfer_confirm",
      async (tx, todo, decision, actor) => {
        const row = await this.repository.lockById(tx, todo.refId);
        if (!row || row.status !== "pending") return;
        if (decision.status === "approved")
          await this.executeApproval(tx, row, actor, decision.comment, null);
        else
          await this.executeRejection(tx, row, actor, decision.comment, null);
      },
    );
  }

  async apply(
    schoolId: string,
    input: TransferCreate,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    const target = schoolId.toLowerCase();
    return this.repository.transaction(async (tx) => {
      await this.repository.lock(tx, target);
      const school = await this.tenants.forSchoolTransaction(tx, target);
      const dictItem = await this.students.findIdType(tx, input.idType);
      if (!dictItem) throw new ApiException(90001);
      if (!dictItem.enabled) throw new ApiException(30014);
      const targetClass = await this.findClass(tx, school, input.classId);
      if (!targetClass) throw new ApiException(90004);
      const idHash = this.credentials.idCardHash(input.idType, input.idNo);
      const index = await this.students.lockIndexByHash(tx, idHash);
      if (
        !index ||
        index.status !== "studying" ||
        index.schoolId.toLowerCase() === target
      )
        throw new ApiException(20204);
      if (await this.repository.pendingByHash(tx, idHash, target))
        throw new ApiException(20202);
      if (await this.students.findByStudentNo(tx, school, input.studentNo))
        throw new ApiException(20103);

      const no = await this.numbers.next("transfer", tx);
      const row = await this.repository.create(tx, {
        no,
        idHash,
        fromSchoolId: index.schoolId.toLowerCase(),
        toSchoolId: target,
        studentName: input.studentName,
        idType: input.idType,
        idCardEnc: this.credentials.encryptIdCard(input.idNo.trim()),
        gender: input.gender,
        birthday: new Date(input.birthday),
        classId: targetClass.id,
        studentNo: input.studentNo,
        status: "pending",
        requesterIdentityId: actor.identityId,
        createdBy: actor.userId,
        updatedBy: actor.userId,
      });
      const todo = await this.todos.create(actor, tx, {
        type: "transfer_confirm",
        title: `转学申请：${input.studentName}`,
        assigneeOrgId: index.schoolId,
        requiredPermission: APPROVE,
        refType: "transfer",
        refId: row.id,
        payload: {
          studentName: input.studentName,
          fromSchoolId: index.schoolId.toLowerCase(),
          toSchoolId: target,
        },
      });
      const attached = await this.repository.attachTodo(
        tx,
        row,
        todo.id,
        actor.userId,
      );
      await this.repository.audit(tx, {
        userId: actor.userId,
        identityId: actor.identityId,
        orgId: target,
        schoolId: target,
        action: "transfer.create",
        targetType: "transfer",
        targetId: row.id,
        changes: {
          no: row.no,
          fromSchoolId: row.fromSchoolId,
          studentName: row.studentName,
          maskedIdNo: this.credentials.maskedIdCard(row.idCardEnc),
        },
        ...metadata,
        createdAt: new Date(),
      });
      const names = await this.repository.names([
        row.fromSchoolId,
        row.toSchoolId,
      ]);
      return this.toResponse(attached ?? row, {
        direction: "in",
        fromSchoolName:
          names.get(row.fromSchoolId.toLowerCase()) ?? row.fromSchoolId,
        toSchoolName: names.get(row.toSchoolId.toLowerCase()) ?? row.toSchoolId,
      });
    });
  }

  async list(
    schoolId: string,
    query: TransferListQuery,
    actor: IdentityContext,
  ) {
    const school = schoolId.toLowerCase();
    const result = await this.repository.list(school, query);
    const canApprove = actor.permissions.has(APPROVE);
    const canCancel = actor.permissions.has(UPDATE);
    return {
      items: result.items.map(({ row, fromSchoolName, toSchoolName }) => ({
        ...this.toResponse(row, {
          direction: row.toSchoolId.toLowerCase() === school ? "in" : "out",
          fromSchoolName,
          toSchoolName,
        }),
        allowedActions:
          row.status !== "pending"
            ? []
            : row.fromSchoolId.toLowerCase() === school && canApprove
              ? (["approve", "reject"] as const)
              : row.toSchoolId.toLowerCase() === school && canCancel
                ? (["cancel"] as const)
                : [],
      })),
      total: result.total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  /** 只报告发起转入的能力；查看范围不能放大为新增权限。 */
  capabilities(actor: IdentityContext) {
    return transferCapabilitiesSchema.parse({
      canCreate: actor.permissions.has(CREATE),
    });
  }

  approve(
    schoolId: string,
    id: string,
    input: TransferApprove,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    return this.decide(schoolId, id, input, actor, metadata, "approved");
  }

  reject(
    schoolId: string,
    id: string,
    input: TransferReject,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    return this.decide(schoolId, id, input, actor, metadata, "rejected");
  }

  cancel(
    schoolId: string,
    id: string,
    input: TransferCancel,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    const school = schoolId.toLowerCase();
    return this.repository.transaction(async (tx) => {
      await this.repository.lock(tx, school);
      const row = await this.repository.lockById(tx, id.toLowerCase());
      if (!row || row.toSchoolId.toLowerCase() !== school)
        throw new ApiException(90004);
      if (row.version !== input.version) throw new ApiException(90002);
      if (row.status !== "pending") throw new ApiException(20203);
      const updated = await this.repository.decide(tx, row, actor.identityId, {
        status: "cancelled",
        decidedBy: actor.identityId,
        decidedAt: new Date(),
        comment: null,
      });
      if (row.todoId)
        await this.todos.complete(tx, row.todoId, {
          status: "cancelled",
          comment: null,
          actor,
        });
      await this.auditDecision(
        tx,
        updated ?? row,
        actor,
        school,
        "transfer.cancel",
        metadata,
      );
      const names = await this.repository.names([
        row.fromSchoolId,
        row.toSchoolId,
      ]);
      return this.toResponse(updated ?? row, {
        direction: "in",
        fromSchoolName:
          names.get(row.fromSchoolId.toLowerCase()) ?? row.fromSchoolId,
        toSchoolName: names.get(row.toSchoolId.toLowerCase()) ?? row.toSchoolId,
      });
    });
  }

  private decide(
    schoolId: string,
    id: string,
    input: TransferApprove | TransferReject,
    actor: IdentityContext,
    metadata: Metadata,
    status: "approved" | "rejected",
  ) {
    const school = schoolId.toLowerCase();
    const comment = input.comment ?? null;
    return this.repository.transaction(async (tx) => {
      await this.repository.lock(tx, school);
      const row = await this.repository.lockById(tx, id.toLowerCase());
      if (!row || row.fromSchoolId.toLowerCase() !== school)
        throw new ApiException(90004);
      if (row.version !== input.version) throw new ApiException(90002);
      if (row.status !== "pending") throw new ApiException(20203);
      const updated =
        status === "approved"
          ? await this.executeApproval(tx, row, actor, comment, metadata)
          : await this.executeRejection(tx, row, actor, comment, metadata);
      await this.notifyRequester(
        tx,
        row,
        status === "approved" ? "已通过" : "已驳回",
        comment,
      );
      const names = await this.repository.names([
        row.fromSchoolId,
        row.toSchoolId,
      ]);
      return this.toResponse(updated, {
        direction: "out",
        fromSchoolName:
          names.get(row.fromSchoolId.toLowerCase()) ?? row.fromSchoolId,
        toSchoolName: names.get(row.toSchoolId.toLowerCase()) ?? row.toSchoolId,
      });
    });
  }

  /** 原校转出 + 新校建档 + 索引迁移；调用方已锁转学行并校验状态。 */
  private async executeApproval(
    tx: SchoolTransaction,
    row: TransferRow,
    actor: IdentityContext,
    comment: string | null,
    metadata: Metadata | null,
  ) {
    const fromSchool = await this.tenants.forSchoolTransaction(
      tx,
      row.fromSchoolId,
    );
    const toSchool = await this.tenants.forSchoolTransaction(
      tx,
      row.toSchoolId,
    );
    const index = await this.students.lockIndexByHash(tx, row.idHash);
    if (
      !index ||
      index.status !== "studying" ||
      index.schoolId.toLowerCase() !== row.fromSchoolId.toLowerCase()
    )
      throw new ApiException(20203);
    const origin = await this.lockStudent(tx, fromSchool, index.studentId);
    if (!origin) throw new ApiException(20203);
    const academicYear = await this.repository.currentAcademicYear(tx);
    if (!academicYear)
      throw new ApiException(90001, {
        fields: { academicYear: ["请先设置当前学年后再完成转学"] },
      });
    const targetClass = await this.findClass(tx, toSchool, row.classId);
    if (!targetClass) throw new ApiException(90004);
    if (await this.students.findByStudentNo(tx, toSchool, row.studentNo))
      throw new ApiException(20103);

    await this.students.updateStudent(
      tx,
      fromSchool,
      origin.id,
      origin.version,
      actor.userId,
      { status: "transferred_out" },
    );
    const created = await this.students.insertStudent(tx, toSchool, {
      id: v7(),
      studentNo: row.studentNo,
      name: row.studentName,
      gender: row.gender,
      birthday: row.birthday,
      idType: row.idType,
      idCardEnc: row.idCardEnc,
      idCardHash: row.idHash,
      classId: targetClass.id,
      status: "studying",
      studentIndexId: index.id,
      createdBy: actor.userId,
      updatedBy: actor.userId,
    });
    if (!created) throw new ApiException(90500);
    await this.students.insertEnrollment(tx, toSchool, {
      id: v7(),
      studentId: created.id,
      academicYearId: academicYear.id,
      classId: targetClass.id,
      createdBy: actor.userId,
      updatedBy: actor.userId,
    });
    await this.students.updateIndex(tx, index.id, actor.userId, {
      schoolId: row.toSchoolId,
      studentId: created.id,
      status: "studying",
      history: [
        ...index.history,
        {
          schoolId: row.toSchoolId,
          studentId: created.id,
          status: "studying",
          at: new Date().toISOString(),
        },
      ],
    });
    // 转学后登录映射归属新校同事务迁移；事件供跨数据源消费者兜底最终收敛。
    await syncStudentLoginInTransaction(tx, {
      studentIndexId: index.id,
      schoolId: row.toSchoolId,
      studentNo: created.studentNo,
      userId: index.userId,
      actorId: actor.userId,
    });
    await this.outbox.append(
      tx,
      {
        topic: "school.student.no_changed",
        schoolId: row.toSchoolId,
        payload: { recordId: index.id, version: created.version },
      },
      actor.userId,
    );
    const updated = await this.repository.decide(tx, row, actor.identityId, {
      status: "approved",
      decidedBy: actor.identityId,
      decidedAt: new Date(),
      comment,
    });
    if (row.todoId)
      await this.todos.complete(tx, row.todoId, {
        status: "approved",
        comment,
        actor,
      });
    await this.repository.audit(tx, {
      userId: actor.userId,
      identityId: actor.identityId,
      orgId: row.fromSchoolId,
      schoolId: row.fromSchoolId,
      action: "student.transferred_out",
      targetType: "student",
      targetId: origin.id,
      changes: {
        status: ["studying", "transferred_out"],
        toSchoolId: row.toSchoolId,
      },
      createdAt: new Date(),
    });
    await this.auditDecision(
      tx,
      updated ?? row,
      actor,
      row.fromSchoolId,
      "transfer.approve",
      metadata,
    );
    return updated ?? row;
  }

  private async executeRejection(
    tx: SchoolTransaction,
    row: TransferRow,
    actor: IdentityContext,
    comment: string | null,
    metadata: Metadata | null,
  ) {
    const updated = await this.repository.decide(tx, row, actor.identityId, {
      status: "rejected",
      decidedBy: actor.identityId,
      decidedAt: new Date(),
      comment,
    });
    if (row.todoId)
      await this.todos.complete(tx, row.todoId, {
        status: "rejected",
        comment,
        actor,
      });
    await this.auditDecision(
      tx,
      updated ?? row,
      actor,
      row.fromSchoolId,
      "transfer.reject",
      metadata,
    );
    return updated ?? row;
  }

  private async auditDecision(
    tx: SchoolTransaction,
    row: TransferRow,
    actor: IdentityContext,
    schoolId: string,
    action: string,
    metadata: Metadata | null,
  ) {
    await this.repository.audit(tx, {
      userId: actor.userId,
      identityId: actor.identityId,
      orgId: schoolId,
      schoolId,
      action,
      targetType: "transfer",
      targetId: row.id,
      changes: { status: [null, row.status], comment: row.comment },
      ...(metadata ?? {}),
      createdAt: new Date(),
    });
  }

  private async notifyRequester(
    tx: SchoolTransaction,
    row: TransferRow,
    verb: string,
    comment: string | null,
  ) {
    const userId = await this.repository.ownerUserId(
      tx,
      row.requesterIdentityId,
    );
    if (!userId) return;
    await this.notifications.emit(tx, null, {
      userId,
      identityId: row.requesterIdentityId,
      client: "admin",
      category: "system",
      title: `转学申请${verb}：${row.studentName}`,
      content: comment ? `${verb}，处理意见：${comment}` : `${verb}`,
      link: null,
    });
  }

  private async findClass(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    classId: string,
  ) {
    return (
      (
        await tx
          .select({ id: school.t.classes.id })
          .from(school.t.classes)
          .where(
            and(
              eq(school.t.classes.id, classId),
              eq(school.t.classes.status, 1),
              isNull(school.t.classes.deletedAt),
            ),
          )
          .limit(1)
      )[0] ?? null
    );
  }

  private async lockStudent(
    tx: SchoolTransaction,
    school: SchoolDatabase,
    id: string,
  ) {
    return (
      (
        await tx
          .select()
          .from(school.t.students)
          .where(
            and(
              eq(school.t.students.id, id),
              isNull(school.t.students.deletedAt),
            ),
          )
          .for("update")
      )[0] ?? null
    );
  }

  private toResponse(
    row: TransferRow,
    context: {
      direction: "in" | "out";
      fromSchoolName: string;
      toSchoolName: string;
    },
  ) {
    return transferSchema.parse({
      id: row.id,
      no: row.no,
      status: row.status,
      direction: context.direction,
      studentName: row.studentName,
      maskedIdNo: this.credentials.maskedIdCard(row.idCardEnc),
      fromSchoolName: context.fromSchoolName,
      toSchoolName: context.toSchoolName,
      createdAt: row.createdAt.toISOString(),
      decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
      comment: row.comment,
      version: row.version,
      allowedActions: [] as const,
    });
  }
}
