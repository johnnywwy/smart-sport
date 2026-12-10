import type { SchoolSelection } from "@smart-sport/contracts";
import {
  and,
  eq,
  exists,
  gt,
  inArray,
  isNotNull,
  isNull,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import type { SchoolDatabase } from "./tenant.service.js";

/** 仅由校内范围服务生成；学年、学期和任课班型不能被调用方合并或扩大。 */
export type SchoolRowScope = Readonly<{
  schoolId: string;
  academicYearId: string;
  semesterId: string;
  academicStartYear: number;
  stageYears: Readonly<Partial<Record<string, number>>>;
  selection: SchoolSelection;
  teachingClassIds: readonly string[];
}>;

const wholeSchool = (selection: SchoolSelection) =>
  selection.grades === undefined &&
  selection.classIds === undefined &&
  selection.collegeIds === undefined;

/** 行政班范围：年级、学院、直接任教行政班取并集；空集合永远拒绝。 */
export function classScopeFilter(
  school: SchoolDatabase,
  scope: SchoolRowScope,
): SQL {
  return classScopeWhere(school, scope, null) as SQL;
}

/** 已删行政班按同一范围口径，只把删除状态换成保留期内已删。 */
export function deletedClassScopeFilter(
  school: SchoolDatabase,
  scope: SchoolRowScope,
  deletedAfter: Date,
): SQL {
  return classScopeWhere(school, scope, deletedAfter) as SQL;
}

function classScopeWhere(
  school: SchoolDatabase,
  scope: SchoolRowScope,
  deletedAfter: Date | null,
): SQL {
  const { t } = school;
  if (
    scope.schoolId !== school.schoolId ||
    scope.schoolId !== scope.selection.schoolId
  )
    return sql`false`;
  const deletedState = deletedAfter
    ? and(isNotNull(t.classes.deletedAt), gt(t.classes.deletedAt, deletedAfter))
    : isNull(t.classes.deletedAt);
  if (!deletedState) return sql`false`;
  if (wholeSchool(scope.selection)) return deletedState;
  const grades = (scope.selection.grades ?? []).flatMap((code) => {
    const stage = Math.floor(code / 10);
    const ordinal = code % 10;
    const years = scope.stageYears[String(stage)];
    return Number.isInteger(code) && years && ordinal >= 1 && ordinal <= years
      ? [
          and(
            eq(t.classes.stage, stage),
            eq(t.classes.entryYear, scope.academicStartYear - ordinal + 1),
          ),
        ]
      : [];
  });
  return and(
    deletedState,
    or(
      ...grades,
      scope.selection.classIds?.length
        ? inArray(t.classes.id, scope.selection.classIds)
        : undefined,
      scope.selection.collegeIds?.length
        ? and(
            inArray(t.classes.collegeId, scope.selection.collegeIds),
            exists(
              school.db
                .select({ id: t.colleges.id })
                .from(t.colleges)
                .where(
                  and(
                    eq(t.colleges.id, t.classes.collegeId),
                    deletedAfter ? sql`true` : isNull(t.colleges.deletedAt),
                  ),
                ),
            ),
          )
        : undefined,
    ) ?? sql`false`,
  ) as SQL;
}

/** 学生按所选学年学籍过滤；任教教学班只授予成员学生，不扩大到其整个行政班。 */
export function studentScopeFilter(
  school: SchoolDatabase,
  scope: SchoolRowScope,
): SQL {
  return studentScopeWhere(school, scope, null) as SQL;
}

/** 已删学生按同一范围口径，只把删除状态换成保留期内已删。 */
export function deletedStudentScopeFilter(
  school: SchoolDatabase,
  scope: SchoolRowScope,
  deletedAfter: Date,
): SQL {
  return studentScopeWhere(school, scope, deletedAfter) as SQL;
}

function studentScopeWhere(
  school: SchoolDatabase,
  scope: SchoolRowScope,
  deletedAfter: Date | null,
): SQL {
  const { db, t } = school;
  if (
    scope.schoolId !== school.schoolId ||
    scope.schoolId !== scope.selection.schoolId
  )
    return sql`false`;
  const deletedState = deletedAfter
    ? and(
        isNotNull(t.students.deletedAt),
        gt(t.students.deletedAt, deletedAfter),
      )
    : isNull(t.students.deletedAt);
  if (!deletedState) return sql`false`;
  if (wholeSchool(scope.selection)) return deletedState;
  const enrolledClass = exists(
    db
      .select({ id: t.studentEnrollments.id })
      .from(t.studentEnrollments)
      .innerJoin(t.classes, eq(t.classes.id, t.studentEnrollments.classId))
      .where(
        and(
          eq(t.studentEnrollments.studentId, t.students.id),
          eq(t.studentEnrollments.academicYearId, scope.academicYearId),
          isNull(t.studentEnrollments.deletedAt),
          // 已删分支：行政班可存活可已删，只要求命中选择范围，不要求行政班已删。
          deletedAfter
            ? classRangeHit(school, scope)
            : classScopeFilter(school, scope),
        ),
      ),
  );
  const teachingMember = scope.teachingClassIds.length
    ? exists(
        db
          .select({ id: t.teachingClassStudents.id })
          .from(t.teachingClassStudents)
          .innerJoin(
            t.teachingClasses,
            eq(t.teachingClasses.id, t.teachingClassStudents.teachingClassId),
          )
          .where(
            and(
              eq(t.teachingClassStudents.studentId, t.students.id),
              inArray(t.teachingClasses.id, [...scope.teachingClassIds]),
              eq(t.teachingClasses.academicYearId, scope.academicYearId),
              eq(t.teachingClasses.semesterId, scope.semesterId),
              isNull(t.teachingClasses.deletedAt),
              isNull(t.teachingClassStudents.deletedAt),
            ),
          ),
      )
    : sql`false`;
  return and(deletedState, or(enrolledClass, teachingMember)) as SQL;
}

/** 已删学生恢复范围判断：行政班删除状态不参与，只看选择集命中。 */
export function classRangeHit(
  school: SchoolDatabase,
  scope: SchoolRowScope,
): SQL {
  const { t } = school;
  if (wholeSchool(scope.selection)) return sql`true`;
  const grades = (scope.selection.grades ?? []).flatMap((code) => {
    const stage = Math.floor(code / 10);
    const ordinal = code % 10;
    const years = scope.stageYears[String(stage)];
    return Number.isInteger(code) && years && ordinal >= 1 && ordinal <= years
      ? [
          and(
            eq(t.classes.stage, stage),
            eq(t.classes.entryYear, scope.academicStartYear - ordinal + 1),
          ),
        ]
      : [];
  });
  return (
    or(
      ...grades,
      scope.selection.classIds?.length
        ? inArray(t.classes.id, scope.selection.classIds)
        : undefined,
      scope.selection.collegeIds?.length
        ? inArray(t.classes.collegeId, scope.selection.collegeIds)
        : undefined,
    ) ?? sql`false`
  );
}

/** 教学班限所选学期；细分范围可见的学生名单仍须另用studentScopeFilter逐行过滤。 */
export function teachingClassScopeFilter(
  school: SchoolDatabase,
  scope: SchoolRowScope,
): SQL {
  return teachingClassScopeWhere(school, scope, null) as SQL;
}

/** 已删教学班按同一范围口径，只把删除状态换成保留期内已删。 */
export function deletedTeachingClassScopeFilter(
  school: SchoolDatabase,
  scope: SchoolRowScope,
  deletedAfter: Date,
): SQL {
  return teachingClassScopeWhere(school, scope, deletedAfter) as SQL;
}

function teachingClassScopeWhere(
  school: SchoolDatabase,
  scope: SchoolRowScope,
  deletedAfter: Date | null,
): SQL {
  const { db, t } = school;
  const deletedState = deletedAfter
    ? and(
        isNotNull(t.teachingClasses.deletedAt),
        gt(t.teachingClasses.deletedAt, deletedAfter),
      )
    : isNull(t.teachingClasses.deletedAt);
  const boundary = and(
    deletedState,
    eq(t.teachingClasses.academicYearId, scope.academicYearId),
    eq(t.teachingClasses.semesterId, scope.semesterId),
  );
  if (
    scope.schoolId !== school.schoolId ||
    scope.schoolId !== scope.selection.schoolId
  )
    return sql`false`;
  if (wholeSchool(scope.selection)) return boundary as SQL;
  return and(
    boundary,
    or(
      scope.teachingClassIds.length
        ? inArray(t.teachingClasses.id, [...scope.teachingClassIds])
        : undefined,
      exists(
        db
          .select({ id: t.teachingClassStudents.id })
          .from(t.teachingClassStudents)
          .innerJoin(
            t.students,
            eq(t.students.id, t.teachingClassStudents.studentId),
          )
          .where(
            and(
              eq(t.teachingClassStudents.teachingClassId, t.teachingClasses.id),
              isNull(t.teachingClassStudents.deletedAt),
              studentScopeFilter(school, {
                ...scope,
                selection: { ...scope.selection, classIds: [] },
                teachingClassIds: [],
              }),
            ),
          ),
      ),
    ),
  ) as SQL;
}

/** 院系仅按全校或明确学院范围过滤；年级和任课班级不扩大成整院管理权限。 */
export type SchoolStructureScope = Pick<
  SchoolRowScope,
  "schoolId" | "stageYears" | "selection"
>;
export function collegeScopeFilter(
  school: SchoolDatabase,
  scope: SchoolStructureScope,
): SQL {
  return collegeScopeWhere(school, scope, null);
}
export function deletedCollegeScopeFilter(
  school: SchoolDatabase,
  scope: SchoolStructureScope,
  deletedAfter: Date,
): SQL {
  return collegeScopeWhere(school, scope, deletedAfter);
}
function collegeScopeWhere(
  school: SchoolDatabase,
  scope: SchoolStructureScope,
  deletedAfter: Date | null,
): SQL {
  const c = school.t.colleges;
  if (
    scope.schoolId !== school.schoolId ||
    scope.selection.schoolId !== school.schoolId
  )
    return sql`false`;
  return and(
    deletedAfter
      ? and(isNotNull(c.deletedAt), gt(c.deletedAt, deletedAfter))
      : isNull(c.deletedAt),
    wholeSchool(scope.selection)
      ? sql`true`
      : scope.selection.collegeIds?.length
        ? inArray(c.id, scope.selection.collegeIds)
        : sql`false`,
  ) as SQL;
}
export function majorScopeFilter(
  school: SchoolDatabase,
  scope: SchoolStructureScope,
): SQL {
  return majorScopeWhere(school, scope, null);
}
export function deletedMajorScopeFilter(
  school: SchoolDatabase,
  scope: SchoolStructureScope,
  deletedAfter: Date,
): SQL {
  return majorScopeWhere(school, scope, deletedAfter);
}
function majorScopeWhere(
  school: SchoolDatabase,
  scope: SchoolStructureScope,
  deletedAfter: Date | null,
): SQL {
  const m = school.t.majors;
  // 已删专业按父学院的删除权限范围过滤：学院可为已删或在用，
  // 但专业本身必须在保留期内且父学院落在当前删除动作范围内。
  if (deletedAfter) {
    return and(
      isNotNull(m.deletedAt),
      gt(m.deletedAt, deletedAfter),
      exists(
        school.db
          .select({ id: school.t.colleges.id })
          .from(school.t.colleges)
          .where(
            and(
              eq(school.t.colleges.id, m.collegeId),
              wholeSchool(scope.selection)
                ? sql`true`
                : scope.selection.collegeIds?.length
                  ? inArray(school.t.colleges.id, [
                      ...scope.selection.collegeIds,
                    ])
                  : sql`false`,
            ),
          ),
      ),
    ) as SQL;
  }
  return and(
    isNull(m.deletedAt),
    exists(
      school.db
        .select({ id: school.t.colleges.id })
        .from(school.t.colleges)
        .where(
          and(
            eq(school.t.colleges.id, m.collegeId),
            collegeScopeFilter(school, scope),
          ),
        ),
    ),
  ) as SQL;
}
