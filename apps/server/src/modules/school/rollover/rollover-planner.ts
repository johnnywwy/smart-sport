import { Inject, Injectable } from "@nestjs/common";
import type {
  RolloverCheck,
  RolloverEmptyClass,
  RolloverGrade,
  RolloverOptions,
  RolloverRetained,
  RolloverTotals,
} from "@smart-sport/contracts";
import { calculateGrade, type SchoolStage } from "@smart-sport/domain";
import { ApiException } from "../../../api-response.js";
import type { SchoolDatabase } from "../../../infra/tenant/index.js";
import type { AcademicYearRow } from "./rollover.repository.js";
import { RolloverRepository } from "./rollover.repository.js";

export type RolloverClassSpec = {
  stage: number;
  entryYear: number;
  classNo: number;
  name: string | null;
  collegeId: string | null;
  majorId: string | null;
};

export type RolloverPlan = {
  grades: RolloverGrade[];
  retained: RolloverRetained[];
  emptyClasses: RolloverEmptyClass[];
  totals: RolloverTotals;
  checks: RolloverCheck;
  graduatingClassIds: string[];
  promotingStudents: { id: string; classId: string }[];
  graduatingStudents: {
    id: string;
    indexId: string;
    name: string;
    idType: string;
    idCardEnc: string;
    idCardHash: string;
    gender: number;
    birthday: Date;
  }[];
  repeatStudents: {
    id: string;
    indexId: string;
    target: RolloverClassSpec;
  }[];
  suspendStudents: { id: string }[];
  emptyClassSpecs: RolloverClassSpec[];
  assignmentCount: number;
};

type StageYears = Record<string, number>;

/**
 * 学年切换的纯计算：把班级（按学段与入学年份的固定行）、学生与当前学籍折算成
 * 升级、毕业、留级、休学与新起始年级空班的执行清单。预览与执行共用，避免口径分叉。
 */
@Injectable()
export class RolloverPlanner {
  constructor(
    @Inject(RolloverRepository)
    private readonly repository: RolloverRepository,
  ) {}

  async plan(
    school: SchoolDatabase,
    schoolId: string,
    profile: { stages: number[]; stageYears: StageYears },
    current: AcademicYearRow,
    targetStartYear: number,
    options: RolloverOptions,
  ): Promise<RolloverPlan> {
    const currentStartYear = startYearOf(current);
    const [classes, students, enrollments, assignments, pendingTransfers] =
      await Promise.all([
        this.repository.classesOf(school),
        this.repository.studentsOf(school),
        this.repository.enrollmentsOf(school, current.id),
        this.repository.assignmentsOf(school, current.id),
        this.repository.pendingTransfersInvolving(schoolId),
      ]);

    const stages = new Set(profile.stages);
    const yearsOf = (stage: number) => profile.stageYears[String(stage)] ?? 0;
    const activeClasses = classes.filter(
      (row) => row.status === 1 && stages.has(row.stage),
    );
    const classById = new Map(activeClasses.map((row) => [row.id, row]));
    const enrolledStudentIds = new Set(enrollments.map((row) => row.studentId));
    const assignmentClassIds = new Set(assignments.map((row) => row.classId));

    const retainedMap = new Map<string, "repeat" | "suspend">();
    const retainedRows: RolloverRetained[] = [];
    const repeatStudents: RolloverPlan["repeatStudents"] = [];
    const suspendStudents: RolloverPlan["suspendStudents"] = [];
    for (const entry of options.retained) {
      const student = students.find((row) => row.id === entry.studentId);
      if (!student)
        throw new ApiException(90001, {
          fields: { retained: [`学生不存在或不在读：${entry.studentId}`] },
        });
      if (student.status !== "studying")
        throw new ApiException(90001, {
          fields: { retained: [`学生不存在或不在读：${entry.studentId}`] },
        });
      const klass = classById.get(student.classId);
      if (!klass)
        throw new ApiException(90001, {
          fields: { retained: ["学生所在班级不在本次升级范围"] },
        });
      const years = yearsOf(klass.stage);
      const ordinal = currentStartYear - klass.entryYear + 1;
      if (ordinal < 1 || ordinal >= years)
        throw new ApiException(90001, {
          fields: { retained: ["毕业年级不能指定留级或休学"] },
        });
      retainedMap.set(student.id, entry.reason);
      retainedRows.push({
        studentId: student.id,
        name: student.name,
        className: className(
          klass.stage,
          klass.entryYear,
          currentStartYear,
          klass.classNo,
          klass.name,
        ),
        reason: entry.reason,
      });
      if (entry.reason === "repeat")
        repeatStudents.push({
          id: student.id,
          indexId: student.indexId,
          target: {
            stage: klass.stage,
            entryYear: klass.entryYear + 1,
            classNo: klass.classNo,
            name: null,
            collegeId: klass.collegeId,
            majorId: klass.majorId,
          },
        });
      else suspendStudents.push({ id: student.id });
    }

    const grades = new Map<string, RolloverGrade>();
    const promotingStudents: RolloverPlan["promotingStudents"] = [];
    const graduatingStudents: RolloverPlan["graduatingStudents"] = [];
    const graduatingClassIds = new Set<string>();
    for (const klass of activeClasses) {
      const years = yearsOf(klass.stage);
      if (!years) continue;
      const ordinal = currentStartYear - klass.entryYear + 1;
      if (ordinal < 1) continue;
      const key = `${klass.stage}:${klass.entryYear}`;
      const grade = grades.get(key) ?? {
        stage: klass.stage,
        entryYear: klass.entryYear,
        grade: nameOf(klass.stage, years, klass.entryYear, currentStartYear),
        nextGrade:
          ordinal + 1 > years
            ? "已毕业"
            : nameOf(klass.stage, years, klass.entryYear, currentStartYear + 1),
        promoting: 0,
        graduating: 0,
      };
      const members = students.filter(
        (student) =>
          student.classId === klass.id && student.status === "studying",
      );
      for (const student of members) {
        if (retainedMap.has(student.id)) continue;
        if (ordinal >= years) {
          grade.graduating += 1;
          graduatingStudents.push({
            id: student.id,
            indexId: student.indexId,
            name: student.name,
            idType: student.idType,
            idCardEnc: student.idCardEnc,
            idCardHash: student.idCardHash,
            gender: student.gender,
            birthday: student.birthday,
          });
          graduatingClassIds.add(klass.id);
        } else {
          grade.promoting += 1;
          promotingStudents.push({ id: student.id, classId: klass.id });
        }
      }
      grades.set(key, grade);
    }

    // 新学年起始年级：按当前学年起始年级的班级数量建等量空班。
    const emptyClassSpecs: RolloverClassSpec[] = [];
    for (const stage of stages) {
      const starting = activeClasses
        .filter(
          (row) => row.stage === stage && row.entryYear === currentStartYear,
        )
        .sort((a, b) => a.classNo - b.classNo);
      for (const klass of starting)
        emptyClassSpecs.push({
          stage,
          entryYear: targetStartYear,
          classNo: klass.classNo,
          name: null,
          collegeId: klass.collegeId,
          majorId: klass.majorId,
        });
    }

    const unassignedStudents = students.filter(
      (student) =>
        student.status === "studying" && !enrolledStudentIds.has(student.id),
    ).length;
    const classesWithoutTeacher = activeClasses.filter(
      (klass) => !assignmentClassIds.has(klass.id),
    ).length;

    const totals: RolloverTotals = {
      promoting: promotingStudents.length,
      graduating: graduatingStudents.length,
      retained: repeatStudents.length,
      suspended: suspendStudents.length,
      assignments: options.assignments === "follow" ? assignments.length : 0,
      emptyClasses: emptyClassSpecs.length,
    };

    return {
      grades: [...grades.values()].sort(
        (a, b) => a.stage - b.stage || a.entryYear - b.entryYear,
      ),
      retained: retainedRows,
      emptyClasses: emptyClassSpecs.map((spec) => ({
        stage: spec.stage,
        entryYear: spec.entryYear,
        classNo: spec.classNo,
        name:
          spec.name ??
          `${gradeLabel(spec, targetStartYear)}(${spec.classNo})班`,
      })),
      totals,
      checks: {
        unassignedStudents,
        classesWithoutTeacher,
        pendingTransfers,
      },
      graduatingClassIds: [...graduatingClassIds],
      promotingStudents,
      graduatingStudents,
      repeatStudents,
      suspendStudents,
      emptyClassSpecs,
      assignmentCount: totals.assignments,
    };
  }
}

export function startYearOf(year: AcademicYearRow) {
  return new Date(year.startDate).getUTCFullYear();
}

function nameOf(
  stage: number,
  years: number,
  entryYear: number,
  academicStartYear: number,
) {
  return calculateGrade({
    stage: stage as SchoolStage,
    years,
    enrollmentYear: entryYear,
    academicStartYear,
  }).name;
}

function gradeLabel(spec: RolloverClassSpec, academicStartYear: number) {
  const ordinal = academicStartYear - spec.entryYear + 1;
  const map: Record<number, string[]> = {
    1: ["一年级", "二年级", "三年级", "四年级", "五年级", "六年级"],
    2: ["初一", "初二", "初三", "初四"],
    3: ["高一", "高二", "高三"],
    4: ["大一", "大二", "大三", "大四", "大五"],
  };
  return map[spec.stage]?.[ordinal - 1] ?? "起始年级";
}

function className(
  stage: number,
  entryYear: number,
  academicStartYear: number,
  classNo: number,
  name: string | null,
) {
  if (name) return name;
  return `${gradeLabel(
    { stage, entryYear, classNo, name, collegeId: null, majorId: null },
    academicStartYear,
  )}(${classNo})班`;
}
