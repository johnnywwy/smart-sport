import type {
  AdministrativeClass,
  ClassCalendarQuery,
} from "@smart-sport/contracts";
export const period: ClassCalendarQuery = {
  academicYearId: "01946000-0000-7000-8000-000000000001",
  semesterId: "01946000-0000-7000-8000-000000000002",
};
export const row: AdministrativeClass = {
  id: "01946000-0000-7000-8000-000000000003",
  stage: 2,
  entryYear: 2024,
  classNo: 1,
  name: null,
  displayName: "初三(1)班",
  gradeCode: 23,
  gradeName: "初三",
  gradeStatus: "enrolled",
  college: null,
  major: null,
  status: 1,
  studentCount: 36,
  teachers: [
    {
      id: "01946000-0000-7000-8000-000000000004",
      name: "示例教师",
      subject: "pe",
      isHead: false,
    },
  ],
  version: 0,
  allowedActions: [],
};
