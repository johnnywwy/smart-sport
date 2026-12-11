import { Inject, Injectable } from "@nestjs/common";
import {
  type CreateScoreRecord,
  type CreateScoreStandard,
  type PublishScoreRecord,
  scoreItemSchema,
  scoreItemsSchema,
  scoreLevelForScore,
  scoreMutationResultSchema,
  scoreRecordListSchema,
  scoreStandardSchema,
  scoreStandardsSchema,
  studentScoreSummarySchema,
  type UpdateScoreRecord,
  type UpdateScoreStandard,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { ApiException } from "../../../api-response.js";
import { TenantService } from "../../../infra/tenant/index.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import {
  GuardianLinksRepository,
  MobileLoginRepository,
} from "../../platform/mobile/index.js";
import { SportsRepository } from "../sports/index.js";
import { ScoresRepository } from "./scores.repository.js";

type Metadata = { traceId: string; ip: string; userAgent: string };

/**
 * 成绩服务（T-225，spec 19）。
 * 录入/查看：教师只能操作本人任教班级的学生成绩，非任教 20603/404，
 * 学校管理员（school 身份）可看本校全部；学生/家长只看已发布汇总，
 * 家长按绑定关系解析，不传学生 ID 伪造。得分由服务端按标准计算。
 * 标准维护：本校启用项目才可建标准；更新标准不回算历史成绩。
 */
@Injectable()
export class ScoresService {
  constructor(
    @Inject(ScoresRepository) private readonly repository: ScoresRepository,
    @Inject(SportsRepository) private readonly sports: SportsRepository,
    @Inject(TenantService) private readonly tenants: TenantService,
    @Inject(MobileLoginRepository)
    private readonly logins: MobileLoginRepository,
    @Inject(GuardianLinksRepository)
    private readonly links: GuardianLinksRepository,
  ) {}

  private requirePermission(actor: IdentityContext, permission: string) {
    if (!actor.permissions.has(permission as never))
      throw new ApiException(11101);
  }

  private requireStaff(actor: IdentityContext, permission: string) {
    this.requirePermission(actor, permission);
    if (actor.identityType !== "teacher" && actor.identityType !== "school")
      throw new ApiException(90004);
  }

  async items(schoolId: string, actor: IdentityContext) {
    this.requireStaff(actor, "school:score:view");
    const school = await this.tenants.forSchool(schoolId.toLowerCase());
    const [dict, enabledRows] = await Promise.all([
      this.repository.enabledSportItems(),
      this.repository.enabledItems(school),
    ]);
    const enabled = new Map(
      enabledRows.map((r) => [r.sportItemCode, { unit: r.unit, sort: r.sort }]),
    );
    // 本校 score_items 未配置时默认启用字典项目（与运动任务口径一致）。
    const items = dict
      .map((d) => {
        const local = enabled.get(d.code);
        return scoreItemSchema.parse({
          sportItemCode: d.code,
          sportItemName: d.name,
          unit: local?.unit ?? d.unit,
          enabled: enabledRows.length ? Boolean(local) : true,
          sort: local?.sort ?? 0,
        });
      })
      .filter((item) => item.enabled);
    return scoreItemsSchema.parse(items);
  }

  async standards(schoolId: string, actor: IdentityContext) {
    this.requireStaff(actor, "school:score:view");
    const school = await this.tenants.forSchool(schoolId.toLowerCase());
    const rows = await this.repository.listStandards(school);
    return scoreStandardsSchema.parse(
      rows.map((r) =>
        scoreStandardSchema.parse({
          id: r.id,
          sportItemCode: r.sportItemCode,
          gender: r.gender,
          stageLabel: r.stageLabel,
          segments: r.segments,
          version: r.version,
        }),
      ),
    );
  }

  async createStandard(
    schoolId: string,
    input: CreateScoreStandard,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    this.requireStaff(actor, "school:score:create");
    const sid = schoolId.toLowerCase();
    const school = await this.tenants.forSchool(sid);
    const dict = await this.repository.enabledSportItems();
    if (!dict.some((d) => d.code === input.sportItemCode))
      throw new ApiException(90004);
    const existing = await this.repository.findStandard(
      school,
      input.sportItemCode,
      input.gender,
      input.stageLabel,
    );
    if (existing) throw new ApiException(90002);
    return this.repository.transactionFor(school.datasourceKey, async (tx) => {
      await this.repository.lockFor(school.datasourceKey, tx, sid);
      const created = await this.repository.insertStandard(tx, school, {
        id: v7(),
        sportItemCode: input.sportItemCode,
        gender: input.gender,
        stageLabel: input.stageLabel,
        segments: input.segments as never,
        createdBy: actor.userId,
        updatedBy: actor.userId,
      });
      if (!created) throw new ApiException(90500);
      await this.audit(tx, school, {
        orgId: sid,
        schoolId: sid,
        userId: actor.userId,
        identityId: actor.identityId,
        action: "score-standard.create",
        targetType: "score_standard",
        targetId: created.id,
        changes: {
          sportItemCode: input.sportItemCode,
          gender: input.gender,
          stageLabel: input.stageLabel,
        },
        ...metadata,
        createdAt: new Date(),
      });
      return scoreStandardSchema.parse({
        id: created.id,
        sportItemCode: created.sportItemCode,
        gender: created.gender,
        stageLabel: created.stageLabel,
        segments: created.segments,
        version: created.version,
      });
    });
  }

  async updateStandard(
    schoolId: string,
    id: string,
    input: UpdateScoreStandard,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    this.requireStaff(actor, "school:score:update");
    const sid = schoolId.toLowerCase();
    const school = await this.tenants.forSchool(sid);
    return this.repository.transactionFor(school.datasourceKey, async (tx) => {
      await this.repository.lockFor(school.datasourceKey, tx, sid);
      const target = await this.repository.lockStandard(
        tx,
        school,
        id.toLowerCase(),
      );
      if (!target) throw new ApiException(90004);
      if (target.version !== input.version) throw new ApiException(90002);
      const updated = await this.repository.updateStandard(
        tx,
        school,
        target.id,
        input.version,
        actor.userId,
        {
          ...(input.sportItemCode !== undefined
            ? { sportItemCode: input.sportItemCode }
            : {}),
          ...(input.gender !== undefined ? { gender: input.gender } : {}),
          ...(input.stageLabel !== undefined
            ? { stageLabel: input.stageLabel }
            : {}),
          ...(input.segments !== undefined ? { segments: input.segments } : {}),
        },
      );
      if (!updated) throw new ApiException(90002);
      await this.audit(tx, school, {
        orgId: sid,
        schoolId: sid,
        userId: actor.userId,
        identityId: actor.identityId,
        action: "score-standard.update",
        targetType: "score_standard",
        targetId: updated.id,
        changes: { version: input.version },
        ...metadata,
        createdAt: new Date(),
      });
      return scoreStandardSchema.parse({
        id: updated.id,
        sportItemCode: updated.sportItemCode,
        gender: updated.gender,
        stageLabel: updated.stageLabel,
        segments: updated.segments,
        version: updated.version,
      });
    });
  }

  private async taughtKeys(
    school: Awaited<ReturnType<TenantService["forSchool"]>>,
    actor: IdentityContext,
    academicYearId: string,
    semesterId?: string,
  ) {
    if (actor.identityType === "school") return null;
    // 成绩记录的 semester_id 必填：有学期时按学期精确匹配教学班任教；
    // 无学期时教学班的任教学期无法确认，只认行政班任教关系（行政班不绑学期）。
    if (!semesterId) {
      const empty = "00000000-0000-0000-0000-000000000000";
      const rows = await this.sports.teachingClasses(
        school,
        actor.identityId,
        actor.userId,
        academicYearId,
        empty,
      );
      return new Set(
        rows
          .filter((r) => r.classKind === "admin")
          .map((r) => `${r.classKind}:${r.classId.toLowerCase()}`),
      );
    }
    const rows = await this.sports.teachingClasses(
      school,
      actor.identityId,
      actor.userId,
      academicYearId,
      semesterId,
    );
    return new Set(
      rows.map((r) => `${r.classKind}:${r.classId.toLowerCase()}`),
    );
  }

  private async assertCanManageStudent(
    school: Awaited<ReturnType<TenantService["forSchool"]>>,
    actor: IdentityContext,
    student: { id: string; classId: string },
    academicYearId: string,
    semesterId?: string,
  ) {
    if (actor.identityType === "school") return;
    const taught = await this.taughtKeys(
      school,
      actor,
      academicYearId,
      semesterId,
    );
    if (!taught) return;
    const keys = await this.repository.studentClassKeys(
      school,
      student.id,
      student.classId,
    );
    for (const key of keys) if (taught.has(key)) return;
    throw new ApiException(20603);
  }

  private async computeScore(
    school: Awaited<ReturnType<TenantService["forSchool"]>>,
    sportItemCode: string,
    gender: number,
    rawValue: number,
  ) {
    const byGender = await this.repository.findStandard(
      school,
      sportItemCode,
      (gender === 1 ? 1 : gender === 2 ? 2 : 0) as 0 | 1 | 2,
    );
    const standard =
      byGender ??
      (await this.repository.findStandard(school, sportItemCode, 0));
    if (!standard) throw new ApiException(20601);
    const segment = standard.segments.find(
      (s) =>
        (s.minRaw === null || rawValue >= s.minRaw) &&
        (s.maxRaw === null || rawValue < s.maxRaw),
    );
    if (!segment) throw new ApiException(20601);
    return { score: segment.score, level: scoreLevelForScore(segment.score) };
  }

  async createRecord(
    schoolId: string,
    input: CreateScoreRecord,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    this.requireStaff(actor, "school:score:create");
    const sid = schoolId.toLowerCase();
    const school = await this.tenants.forSchool(sid);
    const student = await this.repository.findStudent(
      school,
      input.studentId.toLowerCase(),
    );
    if (!student || student.deletedAt || student.status !== "studying")
      throw new ApiException(90004);
    await this.assertCanManageStudent(
      school,
      actor,
      student,
      input.academicYearId,
      input.semesterId,
    );
    const dict = await this.repository.enabledSportItems();
    const local = await this.repository.enabledItems(school);
    const localItem = local.find(
      (r) => r.sportItemCode === input.sportItemCode,
    );
    const dictItem = dict.find((d) => d.code === input.sportItemCode);
    // 本校 score_items 已配置时只认本校启用项；未配置时回退字典启用项。
    const item = local.length
      ? localItem
        ? { code: localItem.sportItemCode, unit: localItem.unit }
        : null
      : dictItem;
    if (!item) throw new ApiException(90004);
    const { score, level } = await this.computeScore(
      school,
      input.sportItemCode,
      student.gender,
      input.rawValue,
    );
    const existing = await this.repository.findRecordByStudentItemYear(
      school,
      student.id,
      input.academicYearId,
      input.sportItemCode,
    );
    if (existing) throw new ApiException(20602);
    return this.repository.transactionFor(school.datasourceKey, async (tx) => {
      await this.repository.lockFor(school.datasourceKey, tx, sid);
      const created = await this.repository.insertRecord(tx, school, {
        id: v7(),
        studentId: student.id,
        academicYearId: input.academicYearId,
        semesterId: input.semesterId,
        sportItemCode: input.sportItemCode,
        rawValue: input.rawValue,
        unit: item.unit,
        score,
        level,
        published: input.published,
        recorderIdentityId: actor.identityId,
        recorderName: null,
        createdBy: actor.userId,
        updatedBy: actor.userId,
      });
      if (!created) throw new ApiException(90500);
      await this.audit(tx, school, {
        orgId: sid,
        schoolId: sid,
        userId: actor.userId,
        identityId: actor.identityId,
        action: "score-record.create",
        targetType: "score_record",
        targetId: created.id,
        changes: {
          sportItemCode: input.sportItemCode,
          published: input.published,
        },
        ...metadata,
        createdAt: new Date(),
      });
      return scoreMutationResultSchema.parse({
        id: created.id,
        version: created.version,
        score: created.score,
        level: created.level,
        published: created.published,
      });
    });
  }

  /**
   * 成绩导入单行入口（T-226）：按学号定位学生并核对姓名，两者不一致整行失败；
   * 其余校验（任教、启用项目、算分、重复）全部复用 createRecord，不另建通道。
   * 审计与失败原因不回显原始成绩数值之外的学生敏感信息。
   */
  async importRecordRow(
    schoolId: string,
    input: {
      studentNo: string;
      studentName: string;
      academicYearId: string;
      semesterId: string;
      sportItemCode: string;
      rawValue: number;
      published: boolean;
    },
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    this.requireStaff(actor, "school:score:import");
    const sid = schoolId.toLowerCase();
    const school = await this.tenants.forSchool(sid);
    const student = await this.repository.findStudentByNo(
      school,
      input.studentNo.trim(),
    );
    if (!student || student.deletedAt || student.status !== "studying")
      throw new ApiException(90004);
    if (student.name !== input.studentName.trim())
      throw new ApiException(90004);
    // 导入权限已在上行单独校验；createRecord 还会要求 create 动作。
    // 两层权限同时满足才放行（教师预置 edit 档含 create，导入专属custom
    // 角色须同时授予 import 与 create，缺一整行失败），不借 import 推断 create。
    return this.createRecord(
      sid,
      {
        studentId: student.id,
        academicYearId: input.academicYearId,
        semesterId: input.semesterId,
        sportItemCode: input.sportItemCode,
        rawValue: input.rawValue,
        published: input.published,
      },
      actor,
      metadata,
    );
  }

  async listRecords(
    schoolId: string,
    query: {
      page: number;
      pageSize: number;
      keyword?: string;
      academicYearId: string;
      semesterId?: string;
      classKind?: "admin" | "teaching";
      classId?: string;
      sportItemCode?: string;
      published?: "true" | "false";
    },
    actor: IdentityContext,
  ) {
    this.requireStaff(actor, "school:score:view");
    const sid = schoolId.toLowerCase();
    const school = await this.tenants.forSchool(sid);
    let studentIds: readonly string[] | undefined;
    if (actor.identityType !== "school") {
      const taught = await this.taughtKeys(
        school,
        actor,
        query.academicYearId,
        query.semesterId,
      );
      if (query.classId) {
        const key = `${query.classKind ?? "admin"}:${query.classId.toLowerCase()}`;
        if (!taught?.has(key)) throw new ApiException(20603);
        studentIds = [
          ...(await this.repository.teachingStudentIds(school, [
            query.classId.toLowerCase(),
          ])),
        ];
      } else if (taught) {
        const classIds = [...taught].map((k) => k.split(":")[1] ?? "");
        studentIds = [
          ...(await this.repository.teachingStudentIds(school, classIds)),
        ];
      }
    } else if (query.classId) {
      studentIds = [
        ...(await this.repository.teachingStudentIds(school, [
          query.classId.toLowerCase(),
        ])),
      ];
    }
    const result = await this.repository.listRecords(school, {
      page: query.page,
      pageSize: query.pageSize,
      ...(query.keyword !== undefined ? { keyword: query.keyword } : {}),
      academicYearId: query.academicYearId,
      ...(query.semesterId !== undefined
        ? { semesterId: query.semesterId }
        : {}),
      ...(query.sportItemCode !== undefined
        ? { sportItemCode: query.sportItemCode }
        : {}),
      ...(query.published !== undefined
        ? { published: query.published === "true" }
        : {}),
      ...(studentIds !== undefined ? { studentIds } : {}),
    });
    const names = await this.repository.sportItemNames(
      result.rows.map((r) => r.sportItemCode),
    );
    const items = await Promise.all(
      result.rows.map(async (r) => {
        const className = await this.repository.classNameFor(school, r.classId);
        return {
          id: r.id,
          studentId: r.studentId,
          studentNo: r.studentNo,
          studentName: r.studentName,
          className,
          academicYearId: r.academicYearId,
          semesterId: r.semesterId,
          sportItemCode: r.sportItemCode,
          sportItemName: names.get(r.sportItemCode) ?? r.sportItemCode,
          rawValue: r.rawValue,
          unit: r.unit,
          score: r.score,
          level: r.level,
          published: r.published,
          createdBy: { identityId: r.recorderIdentityId, name: r.recorderName },
          createdAt: r.createdAt.toISOString(),
          version: r.version,
          allowedActions: r.published ? ["unpublish"] : ["update", "publish"],
        };
      }),
    );
    return scoreRecordListSchema.parse({
      items,
      total: result.total,
      page: query.page,
      pageSize: query.pageSize,
    });
  }

  async updateRecord(
    schoolId: string,
    id: string,
    input: UpdateScoreRecord,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    this.requireStaff(actor, "school:score:update");
    const sid = schoolId.toLowerCase();
    const school = await this.tenants.forSchool(sid);
    return this.repository.transactionFor(school.datasourceKey, async (tx) => {
      await this.repository.lockFor(school.datasourceKey, tx, sid);
      const target = await this.repository.lockRecord(
        tx,
        school,
        id.toLowerCase(),
      );
      if (!target) throw new ApiException(90004);
      if (target.version !== input.version) throw new ApiException(90002);
      if (target.published && input.rawValue !== undefined)
        throw new ApiException(20604);
      const student = await this.repository.findStudent(
        school,
        target.studentId,
      );
      if (!student) throw new ApiException(90004);
      await this.assertCanManageStudent(
        school,
        actor,
        student,
        target.academicYearId,
        target.semesterId,
      );
      let score = target.score;
      let level = target.level;
      if (input.rawValue !== undefined) {
        const computed = await this.computeScore(
          school,
          target.sportItemCode,
          student.gender,
          input.rawValue,
        );
        score = computed.score;
        level = computed.level;
      }
      const updated = await this.repository.updateRecord(
        tx,
        school,
        target.id,
        input.version,
        actor.userId,
        {
          ...(input.rawValue !== undefined
            ? { rawValue: input.rawValue, score, level }
            : {}),
          ...(input.published !== undefined
            ? { published: input.published }
            : {}),
        },
      );
      if (!updated) throw new ApiException(90002);
      await this.audit(tx, school, {
        orgId: sid,
        schoolId: sid,
        userId: actor.userId,
        identityId: actor.identityId,
        action: "score-record.update",
        targetType: "score_record",
        targetId: updated.id,
        changes: { published: updated.published },
        ...metadata,
        createdAt: new Date(),
      });
      return scoreMutationResultSchema.parse({
        id: updated.id,
        version: updated.version,
        score: updated.score,
        level: updated.level,
        published: updated.published,
      });
    });
  }

  async publishRecord(
    schoolId: string,
    id: string,
    input: PublishScoreRecord,
    actor: IdentityContext,
    metadata: Metadata,
  ) {
    this.requireStaff(actor, "school:score:publish");
    const sid = schoolId.toLowerCase();
    const school = await this.tenants.forSchool(sid);
    return this.repository.transactionFor(school.datasourceKey, async (tx) => {
      await this.repository.lockFor(school.datasourceKey, tx, sid);
      const target = await this.repository.lockRecord(
        tx,
        school,
        id.toLowerCase(),
      );
      if (!target) throw new ApiException(90004);
      if (target.version !== input.version) throw new ApiException(90002);
      const student = await this.repository.findStudent(
        school,
        target.studentId,
      );
      if (!student) throw new ApiException(90004);
      await this.assertCanManageStudent(
        school,
        actor,
        student,
        target.academicYearId,
        target.semesterId,
      );
      const updated = await this.repository.updateRecord(
        tx,
        school,
        target.id,
        input.version,
        actor.userId,
        {
          published: input.published,
        },
      );
      if (!updated) throw new ApiException(90002);
      await this.audit(tx, school, {
        orgId: sid,
        schoolId: sid,
        userId: actor.userId,
        identityId: actor.identityId,
        action: input.published
          ? "score-record.publish"
          : "score-record.unpublish",
        targetType: "score_record",
        targetId: updated.id,
        changes: { published: input.published },
        ...metadata,
        createdAt: new Date(),
      });
      return scoreMutationResultSchema.parse({
        id: updated.id,
        version: updated.version,
        score: updated.score,
        level: updated.level,
        published: updated.published,
      });
    });
  }

  private async summaryFor(
    school: Awaited<ReturnType<TenantService["forSchool"]>>,
    studentId: string,
    academicYearId: string,
  ) {
    const rows = await this.repository.publishedForStudent(
      school,
      studentId,
      academicYearId,
    );
    const names = await this.repository.sportItemNames(
      rows.map((r) => r.sportItemCode),
    );
    const scored = rows.filter((r) => r.score !== null);
    const totalScore = scored.length
      ? Math.round(
          (scored.reduce((s, r) => s + (r.score ?? 0), 0) / scored.length) * 10,
        ) / 10
      : null;
    return studentScoreSummarySchema.parse({
      academicYearId,
      testedCount: scored.length,
      totalScore,
      level: totalScore === null ? null : scoreLevelForScore(totalScore),
      items: rows.map((r) => ({
        sportItemCode: r.sportItemCode,
        sportItemName: names.get(r.sportItemCode) ?? r.sportItemCode,
        rawValue: r.rawValue,
        unit: r.unit,
        score: r.score,
        level: r.level,
        recordedAt: r.createdAt.toISOString(),
      })),
    });
  }

  async mySummary(
    schoolId: string,
    academicYearId: string,
    actor: IdentityContext,
  ) {
    if (actor.identityType !== "student") throw new ApiException(90004);
    this.requirePermission(actor, "school:score:view");
    const mapping = await this.logins.findByUser(actor.userId);
    if (!mapping) throw new ApiException(90004);
    const school = await this.tenants.forSchool(schoolId.toLowerCase());
    const student = await this.repository.findStudentByIndex(
      school,
      mapping.studentIndexId,
    );
    if (!student || student.deletedAt) throw new ApiException(90004);
    return this.summaryFor(school, student.id, academicYearId);
  }

  async guardianSummary(
    schoolId: string,
    studentIndexId: string,
    academicYearId: string,
    actor: IdentityContext,
  ) {
    if (actor.identityType !== "parent") throw new ApiException(90004);
    this.requirePermission(actor, "school:score:view");
    const link = await this.links.findByUserAndStudent(
      actor.userId,
      studentIndexId.toLowerCase(),
    );
    if (!link || link.revokedAt) throw new ApiException(90004);
    const school = await this.tenants.forSchool(schoolId.toLowerCase());
    const student = await this.repository.findStudentByIndex(
      school,
      studentIndexId.toLowerCase(),
    );
    if (!student || student.deletedAt) throw new ApiException(90004);
    const summary = await this.summaryFor(school, student.id, academicYearId);
    return {
      ...summary,
      studentIndexId: student.studentIndexId,
      studentName: student.name,
    };
  }

  private audit(
    tx: Parameters<Parameters<typeof this.repository.transactionFor>[1]>[0],
    school: Awaited<ReturnType<TenantService["forSchool"]>>,
    input: Parameters<typeof this.repository.audit>[1],
  ) {
    if (school.datasourceKey === "default")
      return this.repository.audit(tx as never, input);
    return this.repository.auditRemote(tx as never, input);
  }
}
