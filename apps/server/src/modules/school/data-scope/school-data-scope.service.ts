import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  type DataScopeOption,
  type DeclaredPermissionCode,
  idSchema,
  type SchoolSelection,
  schoolStageYearsSchema,
} from "@smart-sport/contracts";
import { calculateVisibleScope, shanghaiDate } from "@smart-sport/domain";
import { ApiException } from "../../../api-response.js";
import {
  type SchoolDatabase,
  TenantService,
} from "../../../infra/tenant/index.js";
import type { SchoolRowScope } from "../../../infra/tenant/scope-filter.js";
import {
  type IdentityContext,
  IdentityContextService,
} from "../../platform/identity-context/index.js";
// 直引打断与 scope-query 的整包循环（见 scope-query.service.ts 同处说明）。
import { ScopeService } from "../../platform/scope/scope.service.js";
import { SubscriptionStateService } from "../../platform/subscription/subscription-state.service.js";
import { AgentGrantsRepository } from "../agent-grants/index.js";
import { SchoolDataScopeRepository } from "./school-data-scope.repository.js";

export type SchoolCalendar = { academicYearId: string; semesterId: string };
@Injectable()
export class SchoolDataScopeService {
  constructor(
    @Inject(SchoolDataScopeRepository)
    private readonly repository: SchoolDataScopeRepository,
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService,
    @Inject(ScopeService) private readonly scopes: ScopeService,
    @Inject(TenantService) private readonly tenants: TenantService,
    @Inject(SubscriptionStateService)
    private readonly subscriptions: SubscriptionStateService,
    @Inject(AgentGrantsRepository)
    private readonly grants: AgentGrantsRepository,
  ) {}

  /**
   * 校内草稿预览：把所选年级/学院按完整行范围数命中行政班。
   * 年级以当前学年起始年换算（与班级列表同一口径）；无当前学年返回 0。
   */
  async previewClassCount(
    identityId: string,
    schoolId: string,
    rows: { type: string; value: string }[],
  ): Promise<number> {
    if (!idSchema.safeParse(schoolId).success) throw new ApiException(90004);
    schoolId = schoolId.toLowerCase();
    for (let attempt = 0; attempt < 3; attempt++) {
      const { context: actor, revision } =
        await this.contexts.loadSnapshot(identityId);
      if (!actor.permissions.has("org:member:view"))
        throw new ApiException(11101);
      const own =
        actor.orgType === "school" &&
        ["school", "teacher"].includes(actor.identityType) &&
        actor.orgId === schoolId;
      if (!own) throw new ApiException(90004);
      const school = await this.tenants.forSchool(schoolId);
      const profile = await this.repository.profile(schoolId);
      const year = await this.repository.currentYear();
      if (!profile || !year) return 0;
      const stageYears = schoolStageYearsSchema.parse(profile.stageYears);
      const selection = await this.expand(school, stageYears, rows);
      const count = await this.repository.countClasses(school, {
        schoolId,
        academicYearId: year.id,
        semesterId: year.id,
        academicStartYear: Number(shanghaiDate(year.startDate).slice(0, 4)),
        stageYears,
        selection,
        teachingClassIds: [],
      });
      if (await this.contexts.isCurrent(revision)) return count;
    }
    throw new ServiceUnavailableException("数据范围正在变更，请重试");
  }

  /**
   * 校内成员实际可见：以目标成员身份按所选动作解析当前学年范围，
   * 数命中行政班与学生（与列表同一过滤口径）。调用方负责成员可见性校验，
   * 本方法只认本校目标，跨校返回 404。
   */
  async visibleCounts(
    identityId: string,
    permission: DeclaredPermissionCode,
    schoolId: string,
  ): Promise<{
    classCount: number;
    studentCount: number;
    teacherCount: number;
  }> {
    if (!idSchema.safeParse(schoolId).success) throw new ApiException(90004);
    schoolId = schoolId.toLowerCase();
    const year = await this.repository.currentYear();
    if (!year) return { classCount: 0, studentCount: 0, teacherCount: 0 };
    const term = await this.repository.currentSemester(year.id);
    if (!term) return { classCount: 0, studentCount: 0, teacherCount: 0 };
    const scope = await this.resolve(identityId, permission, schoolId, {
      academicYearId: year.id,
      semesterId: term.id,
    });
    const school = await this.tenants.forSchool(schoolId);
    const [classCount, studentCount, teacherCount] = await Promise.all([
      this.repository.countClasses(school, scope),
      this.repository.countStudents(school, scope),
      this.repository.countTeachers(school, scope),
    ]);
    return { classCount, studentCount, teacherCount };
  }

  /** 详情或写操作的目标存在性检查；写入仍须在权限事务中重算并应用同一过滤条件。 */
  async requireRow(
    identityId: string,
    permission: DeclaredPermissionCode,
    schoolId: string,
    calendar: SchoolCalendar,
    kind: "class" | "student" | "teaching-class",
    id: string,
  ) {
    if (!idSchema.safeParse(id).success) throw new ApiException(90004);
    for (let attempt = 0; attempt < 3; attempt++) {
      const { revision } = await this.contexts.loadSnapshot(identityId);
      const scope = await this.resolve(
        identityId,
        permission,
        schoolId,
        calendar,
      );
      const school = await this.tenants.forSchool(scope.schoolId);
      const visible = await this.repository.visibleRow(school, scope, kind, id);
      if (!(await this.contexts.isCurrent(revision))) continue;
      if (!visible) throw new ApiException(90004);
      return;
    }
    throw new ServiceUnavailableException("数据范围正在变更，请重试");
  }

  /** 每次按所需动作及所选日历重读任课，不把查看范围或其他学期的结果用于写入。 */
  async resolve(
    identityId: string,
    permission: DeclaredPermissionCode,
    schoolId: string,
    calendar: SchoolCalendar,
  ): Promise<SchoolRowScope> {
    const parsed = idSchema.safeParse(schoolId);
    if (!parsed.success) throw new ApiException(90004);
    schoolId = parsed.data.toLowerCase();
    if (!permission.startsWith("school:")) throw new ApiException(11101);
    if (
      !idSchema.safeParse(calendar.academicYearId).success ||
      !idSchema.safeParse(calendar.semesterId).success
    )
      throw new ApiException(90004);
    for (let attempt = 0; attempt < 3; attempt++) {
      const { context: actor, revision } =
        await this.contexts.loadSnapshot(identityId);
      const option = actor.permissions.get(permission);
      if (!option) throw new ApiException(11101);
      const own =
        actor.orgType === "school" &&
        ["school", "teacher"].includes(actor.identityType) &&
        actor.orgId === schoolId;
      if (!own) {
        if (actor.identityType === "agent") {
          await this.requireAgentGrant(actor, permission, schoolId);
        } else if (["company", "bureau"].includes(actor.identityType)) {
          await this.scopes.requireSchool(identityId, permission, schoolId);
        } else {
          throw new ApiException(90004);
        }
      }
      await this.subscriptions.requireAccess(schoolId, permission, actor);
      const school = await this.tenants.forSchool(schoolId);
      const profile = await this.repository.profile(schoolId);
      const year = await this.repository.calendar(
        calendar.academicYearId,
        calendar.semesterId,
      );
      if (!profile || !year) throw new ApiException(90004);
      const stageYears = schoolStageYearsSchema.parse(profile.stageYears);
      const { selection, teachingClassIds } = own
        ? await this.ownScope(actor, option, school, stageYears, calendar)
        : {
            selection: { kind: "school" as const, schoolId },
            teachingClassIds: [],
          };
      if (await this.contexts.isCurrent(revision))
        return {
          schoolId,
          academicYearId: calendar.academicYearId,
          semesterId: calendar.semesterId,
          academicStartYear: Number(shanghaiDate(year.startDate).slice(0, 4)),
          stageYears,
          selection,
          teachingClassIds,
        };
    }
    throw new ServiceUnavailableException("数据范围正在变更，请重试");
  }
  /** 院系结构不随学年变化；只按明确负责学院过滤，不把任教班级扩大为学院管理范围。 */
  async resolveStructure(
    identityId: string,
    permission: DeclaredPermissionCode,
    schoolId: string,
  ): Promise<Pick<SchoolRowScope, "schoolId" | "stageYears" | "selection">> {
    if (!idSchema.safeParse(schoolId).success) throw new ApiException(90004);
    schoolId = schoolId.toLowerCase();
    for (let attempt = 0; attempt < 3; attempt++) {
      const { context: actor, revision } =
        await this.contexts.loadSnapshot(identityId);
      const option = actor.permissions.get(permission);
      if (!option || !permission.startsWith("school:college:"))
        throw new ApiException(11101);
      const own =
        actor.orgType === "school" &&
        ["school", "teacher"].includes(actor.identityType) &&
        actor.orgId === schoolId;
      if (!own) {
        if (actor.identityType === "agent") {
          await this.requireAgentGrant(actor, permission, schoolId);
        } else if (["company", "bureau"].includes(actor.identityType)) {
          await this.scopes.requireSchool(identityId, permission, schoolId);
        } else {
          throw new ApiException(90004);
        }
      }
      await this.subscriptions.requireAccess(schoolId, permission, actor);
      const school = await this.tenants.forSchool(schoolId);
      const profile = await this.repository.profile(schoolId);
      if (!profile) throw new ApiException(90004);
      const stageYears = schoolStageYearsSchema.parse(profile.stageYears);
      if (!stageYears["4"]) throw new ApiException(90004);
      const { selection } = own
        ? await this.ownScope(actor, option, school, stageYears)
        : { selection: { kind: "school" as const, schoolId } };
      if (await this.contexts.isCurrent(revision))
        return { schoolId, stageYears, selection };
    }
    throw new ServiceUnavailableException("院系访问范围正在变更，请重试");
  }
  /**
   * 跳绳范围不随学年变化：沿用结构范围口径，但接受 rope 前缀。
   * own 判断只认 school/teacher 本校；学生/家长由调用方另行按学生行收窄，
   * 公司/教育局/代理商仍走学校可见性与订阅校验，未订阅返回 13001。
   */
  async resolveRope(
    identityId: string,
    permission: DeclaredPermissionCode,
    schoolId: string,
    client: "admin" | "mobile" = "admin",
  ): Promise<Pick<SchoolRowScope, "schoolId" | "stageYears" | "selection">> {
    if (!idSchema.safeParse(schoolId).success) throw new ApiException(90004);
    schoolId = schoolId.toLowerCase();
    for (let attempt = 0; attempt < 3; attempt++) {
      const { context: actor, revision } = await this.contexts.loadSnapshot(
        identityId,
        client,
      );
      const option = actor.permissions.get(permission);
      if (!option || !permission.startsWith("rope:"))
        throw new ApiException(11101);
      const own =
        actor.orgType === "school" &&
        ["school", "teacher", "student", "parent"].includes(
          actor.identityType,
        ) &&
        actor.orgId === schoolId;
      if (!own) {
        if (actor.identityType === "agent") {
          await this.requireAgentGrant(actor, permission, schoolId);
        } else if (["company", "bureau"].includes(actor.identityType)) {
          await this.scopes.requireSchool(identityId, permission, schoolId);
        } else {
          throw new ApiException(90004);
        }
      }
      await this.subscriptions.requireAccess(schoolId, permission, actor);
      const school = await this.tenants.forSchool(schoolId);
      const profile = await this.repository.profile(schoolId);
      if (!profile) throw new ApiException(90004);
      const stageYears = schoolStageYearsSchema.parse(profile.stageYears);
      const year = own ? await this.repository.currentYear() : null;
      const term =
        own && year ? await this.repository.currentSemester(year.id) : null;
      const calendar =
        year && term
          ? { academicYearId: year.id, semesterId: term.id }
          : undefined;
      const resolvedOwn = own
        ? await this.ownScope(actor, option, school, stageYears, calendar)
        : null;
      const selection: SchoolSelection = resolvedOwn
        ? resolvedOwn.selection.classIds !== undefined
          ? {
              ...resolvedOwn.selection,
              classIds: [
                ...new Set([
                  ...resolvedOwn.selection.classIds,
                  ...resolvedOwn.teachingClassIds,
                ]),
              ],
            }
          : resolvedOwn.selection
        : { kind: "school" as const, schoolId };
      if (await this.contexts.isCurrent(revision))
        return { schoolId, stageYears, selection };
    }
    throw new ServiceUnavailableException("跳绳访问范围正在变更，请重试");
  }
  /** 代理商必须命中未撤销且在有效期内的授权，且所需动作在授权上限内。 */
  private async requireAgentGrant(
    actor: IdentityContext,
    permission: DeclaredPermissionCode,
    schoolId: string,
  ) {
    const grant = await this.grants.active(actor.orgId, schoolId);
    if (!grant) throw new ApiException(90004);
    if (!grant.permissions.includes(permission)) throw new ApiException(11101);
  }
  private async ownScope(
    actor: IdentityContext,
    option: DataScopeOption,
    school: SchoolDatabase,
    stageYears: ReturnType<typeof schoolStageYearsSchema.parse>,
    calendar?: SchoolCalendar,
  ) {
    const schoolId = school.schoolId;
    const selections = await this.repository.selections(
      actor.identityId,
      actor.orgId,
      actor.departmentId,
      option === "dept_and_below",
    );
    const teaching =
      actor.identityType === "teacher" && option === "personal" && calendar
        ? await this.repository.teaching(
            school,
            actor.identityId,
            actor.userId,
            calendar.academicYearId,
            calendar.semesterId,
          )
        : [];
    const department = await this.expand(
      school,
      stageYears,
      selections.department,
    );
    const personal = await this.expand(school, stageYears, selections.personal);
    const calculated = calculateVisibleScope({
      identity: {
        type: actor.identityType === "teacher" ? "teacher" : "school",
        schoolId,
        teaching: {
          kind: "school",
          schoolId,
          grades: [],
          collegeIds: [],
          classIds: teaching
            .filter((s) => s.kind === "admin")
            .map((s) => s.classId),
        },
      },
      option,
      hasDepartment: selections.hasDepartment,
      department: [department],
      departmentAndBelow: [department],
      extra: [personal],
    });
    const selection: SchoolSelection =
      calculated.kind === "school"
        ? calculated
        : {
            kind: "school",
            schoolId,
            grades: [],
            collegeIds: [],
            classIds: [],
          };
    const teachingClassIds = teaching
      .filter((s) => s.kind === "teaching")
      .map((s) => s.classId);
    return { selection, teachingClassIds };
  }
  private async expand(
    school: SchoolDatabase,
    stageYears: ReturnType<typeof schoolStageYearsSchema.parse>,
    rows: { type: string; value: string }[],
  ): Promise<SchoolSelection> {
    const schoolId = school.schoolId;
    return {
      kind: "school",
      schoolId,
      grades: [
        ...new Set(
          rows
            .filter((s) => s.type === "grade" && /^\d{2}$/.test(s.value))
            .map((s) => Number(s.value))
            .filter((code) => {
              const years =
                stageYears[
                  String(Math.floor(code / 10)) as keyof typeof stageYears
                ];
              return (
                years !== undefined && code % 10 >= 1 && code % 10 <= years
              );
            }),
        ),
      ],
      collegeIds: stageYears["4"]
        ? (
            await this.repository.colleges(
              school,
              rows
                .filter(
                  (s) =>
                    s.type === "college" && idSchema.safeParse(s.value).success,
                )
                .map((s) => s.value),
            )
          ).map((s) => s.id)
        : [],
      classIds: [],
    };
  }
}
