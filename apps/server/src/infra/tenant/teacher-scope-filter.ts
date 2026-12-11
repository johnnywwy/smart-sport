import {
  and,
  eq,
  exists,
  gt,
  isNotNull,
  isNull,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import {
  classRangeHit,
  classScopeFilter,
  type SchoolRowScope,
  teachingClassScopeFilter,
} from "./scope-filter.js";
import type { SchoolDatabase } from "./tenant.service.js";

/** 任课只在所选日历、有效教师及该动作可见的班级内返回。 */
export function assignmentScopeFilter(
  school: SchoolDatabase,
  scope: SchoolRowScope,
): SQL {
  const { db, t } = school;
  const a = t.teacherAssignments;
  if (
    scope.schoolId !== school.schoolId ||
    scope.selection.schoolId !== school.schoolId
  )
    return sql`false`;
  return and(
    isNull(a.deletedAt),
    eq(a.academicYearId, scope.academicYearId),
    exists(
      db
        .select({ id: t.teacherProfiles.id })
        .from(t.teacherProfiles)
        .where(
          and(
            eq(t.teacherProfiles.id, a.teacherProfileId),
            isNull(t.teacherProfiles.deletedAt),
          ),
        ),
    ),
    or(
      and(
        eq(a.classKind, "admin"),
        isNull(a.semesterId),
        exists(
          db
            .select({ id: t.classes.id })
            .from(t.classes)
            .where(
              and(eq(t.classes.id, a.classId), classScopeFilter(school, scope)),
            ),
        ),
      ),
      and(
        eq(a.classKind, "teaching"),
        eq(a.semesterId, scope.semesterId),
        exists(
          db
            .select({ id: t.teachingClasses.id })
            .from(t.teachingClasses)
            .where(
              and(
                eq(t.teachingClasses.id, a.classId),
                teachingClassScopeFilter(school, scope),
              ),
            ),
        ),
      ),
    ),
  ) as SQL;
}
/** 全校范围可见未安排任课的教师；细分范围仅见有可见任课关联的教师。 */
export function teacherScopeFilter(
  school: SchoolDatabase,
  scope: SchoolRowScope,
): SQL {
  return teacherScopeWhere(school, scope, null);
}

/** 已删教师按同一范围口径，只把删除状态换成保留期内已删；任课行未随删除清理，细分范围仍按任课关联命中。 */
export function deletedTeacherScopeFilter(
  school: SchoolDatabase,
  scope: SchoolRowScope,
  deletedAfter: Date,
): SQL {
  return teacherScopeWhere(school, scope, deletedAfter);
}

function teacherScopeWhere(
  school: SchoolDatabase,
  scope: SchoolRowScope,
  deletedAfter: Date | null,
): SQL {
  const { db, t } = school;
  if (
    scope.schoolId !== school.schoolId ||
    scope.selection.schoolId !== school.schoolId
  )
    return sql`false`;
  const selection = scope.selection;
  const whole =
    selection.grades === undefined &&
    selection.classIds === undefined &&
    selection.collegeIds === undefined;
  const deletedState = deletedAfter
    ? and(
        isNotNull(t.teacherProfiles.deletedAt),
        gt(t.teacherProfiles.deletedAt, deletedAfter),
      )
    : isNull(t.teacherProfiles.deletedAt);
  if (!deletedState) return sql`false`;
  return and(
    deletedState,
    whole
      ? sql`true`
      : exists(
          db
            .select({ id: t.teacherAssignments.id })
            .from(t.teacherAssignments)
            .where(
              and(
                eq(t.teacherAssignments.teacherProfileId, t.teacherProfiles.id),
                deletedAfter
                  ? assignmentRangeHit(school, scope)
                  : assignmentScopeFilter(school, scope),
              ),
            ),
        ),
  ) as SQL;
}

/**
 * 已删教师的任课范围命中：任课行本身未随教师删除清理，
 * 只要求任课落在当前日历且其班级命中选择范围，不要求教师档案存活。
 */
function assignmentRangeHit(
  school: SchoolDatabase,
  scope: SchoolRowScope,
): SQL {
  const { db, t } = school;
  const a = t.teacherAssignments;
  return and(
    isNull(a.deletedAt),
    eq(a.academicYearId, scope.academicYearId),
    or(
      and(
        eq(a.classKind, "admin"),
        isNull(a.semesterId),
        exists(
          db
            .select({ id: t.classes.id })
            .from(t.classes)
            .where(
              and(eq(t.classes.id, a.classId), classRangeHit(school, scope)),
            ),
        ),
      ),
      and(
        eq(a.classKind, "teaching"),
        eq(a.semesterId, scope.semesterId),
        exists(
          db
            .select({ id: t.teachingClasses.id })
            .from(t.teachingClasses)
            .where(
              and(
                eq(t.teachingClasses.id, a.classId),
                teachingClassScopeFilter(school, scope),
              ),
            ),
        ),
      ),
    ),
  ) as SQL;
}
