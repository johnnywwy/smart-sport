import { Inject, Injectable, type OnModuleInit } from "@nestjs/common";
import {
  type PromotionTransferCancel,
  type PromotionTransferConfirm,
  type PromotionTransferListQuery,
  type PromotionTransferReject,
  promotionTransferSchema,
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
import { OutboxService } from "../../foundation/outbox/index.js";
import { TodosService } from "../../foundation/todos/index.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { syncStudentLoginInTransaction } from "../../platform/mobile/index.js";
import { StudentsRepository } from "../students/index.js";
import {
  type PromotionTransferRow,
  PromotionTransfersRepository,
} from "./promotion-transfers.repository.js";

type Metadata = { traceId: string; ip: string; userAgent: string };
const APPROVE = "school:transfer:approve";
const UPDATE = "school:transfer:update";

/**
 * 毕业升学转入双方确认：原学校升级生成待确认记录，目标学校确认时选班级、
 * 填学号后在目标校建档，并把 student_index 从“已毕业”改为目标校在读。
 * 与普通转学共用 school:transfer 特征权限：目标校用 approve 确认接收，
 * 原校用 update 撤回未确认的记录，不新增一套平行权限。
 */
@Injectable()
export class PromotionTransfersService implements OnModuleInit {
  constructor(
    @Inject(PromotionTransfersRepository)
    private readonly repository: PromotionTransfersRepository,
    @Inject(StudentsRepository)
    private readonly students: StudentsRepository,
    @Inject(TenantService) private readonly tenants: TenantService,
    @Inject(TodosService) private readonly todos: TodosService,
    @Inject(NotificationsService)
    private readonly notifications: NotificationsService,
    @Inject(MemberCredentials) private readonly credentials: MemberCredentials,
    @Inject(OutboxService) private readonly outbox: OutboxService,
  ) {}

  /** 待办中心“通过”即表示目标校已选班建档；待办里没有班次信息时钩子直接拒绝。 */
  onModuleInit() {
    this.todos.registerHandler("promotion_confirm", async () => {
      throw new ApiException(90001, {
        fields: {
          classId: ["请在转学管理中选择目标班级并填写学号后确认接收"],
        },
      });
    });
  }

  /** 升级执行时批量生成：同一毕业生对同一目标校已有 pending 时跳过，不重复送。 */
  async generateForGraduates(
    tx: SchoolTransaction,
    input: {
      rolloverId: string;
      fromSchoolId: string;
      toSchoolId: string;
      requesterIdentityId: string;
      actorUserId: string;
      graduates: {
        studentId: string;
        studentIndexId: string;
        studentName: string;
        idType: string;
        idCardEnc: string;
        idCardHash: string;
        gender: number;
        birthday: Date;
      }[];
      nextNo: () => Promise<string>;
    },
  ) {
    const created: PromotionTransferRow[] = [];
    for (const graduate of input.graduates) {
      if (
        await this.repository.pendingByHash(
          tx,
          graduate.idCardHash,
          input.toSchoolId,
        )
      )
        continue;
      const no = await input.nextNo();
      const row = await this.repository.create(tx, {
        id: v7(),
        no,
        idHash: graduate.idCardHash,
        fromSchoolId: input.fromSchoolId,
        toSchoolId: input.toSchoolId,
        rolloverId: input.rolloverId,
        studentId: graduate.studentId,
        studentIndexId: graduate.studentIndexId,
        studentName: graduate.studentName,
        idType: graduate.idType,
        idCardEnc: graduate.idCardEnc,
        gender: graduate.gender,
        birthday: graduate.birthday,
        status: "pending",
        requesterIdentityId: input.requesterIdentityId,
        createdBy: input.actorUserId,
        updatedBy: input.actorUserId,
      });
      const todo = await this.todos.create(
        {
          identityId: input.requesterIdentityId,
          userId: input.actorUserId,
        } as IdentityContext,
        tx,
        {
          type: "promotion_confirm",
          title: `升学转入：${graduate.studentName}`,
          assigneeOrgId: input.toSchoolId,
          requiredPermission: APPROVE,
          refType: "promotion_transfer",
          refId: row.id,
          payload: {
            studentName: graduate.studentName,
            fromSchoolId: input.fromSchoolId,
            toSchoolId: input.toSchoolId,
          },
        },
      );
      const attached = await this.repository.attachTodo(
        tx,
        row,
        todo.id,
        input.actorUserId,
      );
      created.push(attached ?? row);
    }
    return created;
  }

  async list(
    schoolId: string,
    query: PromotionTransferListQuery,
    actor: IdentityContext,
  ) {
    const school = schoolId.toLowerCase();
    const result = await this.repository.list(school, query);
    const canReceive = actor.permissions.has(APPROVE);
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
            : row.toSchoolId.toLowerCase() === school && canReceive
              ? (["confirm", "reject"] as const)
              : row.fromSchoolId.toLowerCase() === school && canCancel
                ? (["cancel"] as const)
                : [],
      })),
      total: result.total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  confirm(
    schoolId: string,
    id: string,
    input: PromotionTransferConfirm,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    return (async () => {
      const school = await this.tenants.forSchool(schoolId.toLowerCase());
      if (school.datasourceKey === "default") {
        return this.repository.transaction(async (tx) => {
          await this.repository.lock(tx, schoolId.toLowerCase());
          const row = await this.repository.lockById(tx, id.toLowerCase());
          if (!row || row.toSchoolId.toLowerCase() !== schoolId.toLowerCase())
            throw new ApiException(90004);
          if (row.version !== input.version) throw new ApiException(90002);
          if (row.status !== "pending") throw new ApiException(20203);
          const updated = await this.executeConfirm(
            tx,
            row,
            input,
            actor,
            metadata,
          );
          await this.notifyRequester(
            tx,
            row,
            "已确认接收",
            input.comment ?? null,
          );
          const names = await this.repository.names([
            row.fromSchoolId,
            row.toSchoolId,
          ]);
          return this.toResponse(updated, {
            direction: "in",
            fromSchoolName:
              names.get(row.fromSchoolId.toLowerCase()) ?? row.fromSchoolId,
            toSchoolName:
              names.get(row.toSchoolId.toLowerCase()) ?? row.toSchoolId,
          });
        });
      }
      // 独立目标校两阶段：先在平台库预检（行锁/版本/状态/索引/当前学年），
      // 再在目标校本地事务建档（含本地审计 outbox），最后回平台库迁索引、落决定与待办。
      const snapshot = await this.repository.transaction(async (tx) => {
        await this.repository.lock(tx, schoolId.toLowerCase());
        return this.repository.lockById(tx, id.toLowerCase());
      });
      if (
        !snapshot ||
        snapshot.toSchoolId.toLowerCase() !== schoolId.toLowerCase()
      )
        throw new ApiException(90004);
      if (snapshot.version !== input.version) throw new ApiException(90002);
      if (snapshot.status !== "pending") throw new ApiException(20203);
      const indexSnapshot = await this.students.lockIndexByHashReadOnly(
        snapshot.idHash,
      );
      if (
        !indexSnapshot ||
        indexSnapshot.status !== "graduated" ||
        indexSnapshot.schoolId.toLowerCase() !==
          snapshot.fromSchoolId.toLowerCase() ||
        indexSnapshot.id.toLowerCase() !== snapshot.studentIndexId.toLowerCase()
      )
        throw new ApiException(20203);
      const academicYearId = await this.repository.currentAcademicYearId();
      if (!academicYearId)
        throw new ApiException(90001, {
          fields: { academicYear: ["请先设置当前学年后再确认接收"] },
        });
      const createdStudentId = await this.confirmLocal(
        snapshot,
        input,
        actor,
        metadata,
        school.datasourceKey,
        academicYearId,
        indexSnapshot.id,
      );
      return this.repository.transaction(async (tx) => {
        await this.repository.lock(tx, schoolId.toLowerCase());
        const row = await this.repository.lockById(tx, id.toLowerCase());
        if (!row || row.toSchoolId.toLowerCase() !== schoolId.toLowerCase())
          throw new ApiException(90004);
        if (row.version !== input.version) throw new ApiException(90002);
        if (row.status !== "pending") throw new ApiException(20203);
        const index = await this.students.lockIndexByHash(tx, row.idHash);
        if (
          !index ||
          index.id.toLowerCase() !== row.studentIndexId.toLowerCase()
        )
          throw new ApiException(20203);
        // 索引可能已被上次失败收敛迁走：按已建档学生幂等跳过重复迁移。
        if (index.status !== "graduated") {
          if (
            index.schoolId.toLowerCase() !== row.toSchoolId.toLowerCase() ||
            index.studentId.toLowerCase() !== createdStudentId.toLowerCase()
          )
            throw new ApiException(20203);
        } else if (
          index.schoolId.toLowerCase() !== row.fromSchoolId.toLowerCase()
        ) {
          throw new ApiException(20203);
        } else {
          await this.students.updateIndex(tx, index.id, actor.userId, {
            schoolId: row.toSchoolId,
            studentId: createdStudentId,
            status: "studying",
            history: [
              ...index.history,
              {
                schoolId: row.toSchoolId,
                studentId: createdStudentId,
                status: "studying",
                at: new Date().toISOString(),
              },
            ],
          });
        }
        // 第二阶段迁索引后同事务同步登录映射并追加事件（幂等跳过分支同样保证映射已收敛）。
        await syncStudentLoginInTransaction(tx, {
          studentIndexId: index.id,
          schoolId: row.toSchoolId,
          studentNo: input.studentNo,
          userId: index.userId,
          actorId: actor.userId,
        });
        await this.outbox.append(
          tx,
          {
            topic: "school.student.no_changed",
            schoolId: row.toSchoolId,
            payload: { recordId: index.id, version: index.version + 1 },
          },
          actor.userId,
        );
        const updated = await this.repository.decide(
          tx,
          row,
          actor.identityId,
          {
            status: "approved",
            decidedBy: actor.identityId,
            decidedAt: new Date(),
            comment: input.comment ?? null,
            classId: input.classId.toLowerCase(),
            studentNo: input.studentNo,
          },
        );
        if (row.todoId)
          await this.todos.complete(tx, row.todoId, {
            status: "approved",
            comment: input.comment ?? null,
            actor,
          });
        await this.auditDecision(
          tx,
          updated ?? row,
          actor,
          "promotion.confirm",
          metadata,
        );
        await this.notifyRequester(
          tx,
          row,
          "已确认接收",
          input.comment ?? null,
        );
        const names = await this.repository.names([
          row.fromSchoolId,
          row.toSchoolId,
        ]);
        return this.toResponse(updated ?? row, {
          direction: "in",
          fromSchoolName:
            names.get(row.fromSchoolId.toLowerCase()) ?? row.fromSchoolId,
          toSchoolName:
            names.get(row.toSchoolId.toLowerCase()) ?? row.toSchoolId,
        });
      });
    })();
  }

  /** 独立目标校第一阶段：本地事务内校验班级/学号并建档，与本地审计 outbox 同提交；重跑复用已建档行。 */
  private async confirmLocal(
    row: PromotionTransferRow,
    input: PromotionTransferConfirm,
    actor: IdentityContext,
    metadata: Metadata,
    datasourceKey: string,
    academicYearId: string,
    indexId: string,
  ) {
    return this.repository.transactionFor(datasourceKey, async (tx) => {
      const toSchool = await this.tenants.forSchoolTransaction(
        tx,
        row.toSchoolId,
      );
      const targetClass = await this.findClass(tx, toSchool, input.classId);
      if (!targetClass) throw new ApiException(90004);
      // 已建档（上轮第一阶段成功、第二阶段未收敛）时复用同一学生行，不重复建档。
      const existing = await tx
        .select({
          id: toSchool.t.students.id,
          version: toSchool.t.students.version,
          studentNo: toSchool.t.students.studentNo,
        })
        .from(toSchool.t.students)
        .where(
          and(
            eq(toSchool.t.students.studentIndexId, indexId),
            isNull(toSchool.t.students.deletedAt),
          ),
        )
        .limit(1);
      const createdStudentId = existing[0]?.id ?? v7();
      let createdVersion = existing[0]?.version ?? 0;
      if (!existing[0]) {
        if (await this.students.findByStudentNo(tx, toSchool, input.studentNo))
          throw new ApiException(20103);
        const created = await this.students.insertStudent(tx, toSchool, {
          id: createdStudentId,
          studentNo: input.studentNo,
          name: row.studentName,
          gender: row.gender,
          birthday: row.birthday,
          idType: row.idType,
          idCardEnc: row.idCardEnc,
          idCardHash: row.idHash,
          classId: targetClass.id,
          status: "studying",
          studentIndexId: indexId,
          createdBy: actor.userId,
          updatedBy: actor.userId,
        });
        if (!created) throw new ApiException(90500);
        createdVersion = created.version;
        await this.students.insertEnrollment(tx, toSchool, {
          id: v7(),
          studentId: created.id,
          academicYearId,
          classId: targetClass.id,
          createdBy: actor.userId,
          updatedBy: actor.userId,
        });
      }
      // 远程目标校第一阶段只能在本地事务发事件；平台消费者再按索引现查收敛映射。
      // 复用已建档行时学号以库内真实值为准，事件不携带学号明文。
      await this.outbox.append(
        tx,
        {
          topic: "school.student.no_changed",
          schoolId: row.toSchoolId,
          payload: { recordId: indexId, version: createdVersion },
        },
        actor.userId,
      );
      await this.repository.auditWrite(tx, datasourceKey, {
        userId: actor.userId,
        identityId: actor.identityId,
        orgId: actor.orgId,
        schoolId: row.toSchoolId,
        action: "promotion.confirm.local",
        targetType: "promotion_transfer",
        targetId: row.id,
        changes: { studentId: createdStudentId },
        ...metadata,
        createdAt: new Date(),
      });
      return createdStudentId;
    });
  }

  reject(
    schoolId: string,
    id: string,
    input: PromotionTransferReject,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    return this.repository.transaction(async (tx) => {
      await this.repository.lock(tx, schoolId.toLowerCase());
      const row = await this.repository.lockById(tx, id.toLowerCase());
      if (!row || row.toSchoolId.toLowerCase() !== schoolId.toLowerCase())
        throw new ApiException(90004);
      if (row.version !== input.version) throw new ApiException(90002);
      if (row.status !== "pending") throw new ApiException(20203);
      const updated = await this.executeReject(
        tx,
        row,
        input.comment,
        actor,
        metadata,
      );
      await this.notifyRequester(tx, row, "已拒绝接收", input.comment);
      const names = await this.repository.names([
        row.fromSchoolId,
        row.toSchoolId,
      ]);
      return this.toResponse(updated, {
        direction: "in",
        fromSchoolName:
          names.get(row.fromSchoolId.toLowerCase()) ?? row.fromSchoolId,
        toSchoolName: names.get(row.toSchoolId.toLowerCase()) ?? row.toSchoolId,
      });
    });
  }

  cancel(
    schoolId: string,
    id: string,
    input: PromotionTransferCancel,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    return this.repository.transaction(async (tx) => {
      await this.repository.lock(tx, schoolId.toLowerCase());
      const row = await this.repository.lockById(tx, id.toLowerCase());
      if (!row || row.fromSchoolId.toLowerCase() !== schoolId.toLowerCase())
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
        "promotion.cancel",
        metadata,
      );
      const names = await this.repository.names([
        row.fromSchoolId,
        row.toSchoolId,
      ]);
      return this.toResponse(updated ?? row, {
        direction: "out",
        fromSchoolName:
          names.get(row.fromSchoolId.toLowerCase()) ?? row.fromSchoolId,
        toSchoolName: names.get(row.toSchoolId.toLowerCase()) ?? row.toSchoolId,
      });
    });
  }

  /**
   * 目标校确认：索引必须仍是原校已毕业，班级须在目标校存在且在读，
   * 学号在目标校唯一；新校建档、写当前学年学籍、索引迁到目标校在读。
   */
  private async executeConfirm(
    tx: SchoolTransaction,
    row: PromotionTransferRow,
    input: PromotionTransferConfirm,
    actor: IdentityContext,
    metadata: Metadata | null,
  ) {
    const toSchool = await this.tenants.forSchoolTransaction(
      tx,
      row.toSchoolId,
    );
    const index = await this.students.lockIndexByHash(tx, row.idHash);
    if (
      !index ||
      index.status !== "graduated" ||
      index.schoolId.toLowerCase() !== row.fromSchoolId.toLowerCase() ||
      index.id.toLowerCase() !== row.studentIndexId.toLowerCase()
    )
      throw new ApiException(20203);
    const academicYear = await this.repository.currentAcademicYear(tx);
    if (!academicYear)
      throw new ApiException(90001, {
        fields: { academicYear: ["请先设置当前学年后再确认接收"] },
      });
    const targetClass = await this.findClass(tx, toSchool, input.classId);
    if (!targetClass) throw new ApiException(90004);
    if (await this.students.findByStudentNo(tx, toSchool, input.studentNo))
      throw new ApiException(20103);

    const created = await this.students.insertStudent(tx, toSchool, {
      id: v7(),
      studentNo: input.studentNo,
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
    // 默认数据源升学确认：同事务迁移登录映射并追加引用事件兜底。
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
      comment: input.comment ?? null,
      classId: targetClass.id,
      studentNo: input.studentNo,
    });
    if (row.todoId)
      await this.todos.complete(tx, row.todoId, {
        status: "approved",
        comment: input.comment ?? null,
        actor,
      });
    await this.auditDecision(
      tx,
      updated ?? row,
      actor,
      "promotion.confirm",
      metadata,
    );
    return updated ?? row;
  }

  private async executeReject(
    tx: SchoolTransaction,
    row: PromotionTransferRow,
    comment: string,
    actor: IdentityContext,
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
      "promotion.reject",
      metadata,
    );
    return updated ?? row;
  }

  private async auditDecision(
    tx: SchoolTransaction,
    row: PromotionTransferRow,
    actor: IdentityContext,
    action: string,
    metadata: Metadata | null,
  ) {
    await this.repository.audit(tx, {
      userId: actor.userId,
      identityId: actor.identityId,
      orgId: row.toSchoolId,
      schoolId: row.toSchoolId,
      action,
      targetType: "promotion_transfer",
      targetId: row.id,
      changes: { status: [null, row.status], comment: row.comment },
      ...(metadata ?? {}),
      createdAt: new Date(),
    });
  }

  private async notifyRequester(
    tx: SchoolTransaction,
    row: PromotionTransferRow,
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
      title: `升学转入${verb}：${row.studentName}`,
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

  private toResponse(
    row: PromotionTransferRow,
    context: {
      direction: "in" | "out";
      fromSchoolName: string;
      toSchoolName: string;
    },
  ) {
    return promotionTransferSchema.parse({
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
