import {
  assignmentListSchema,
  studentListSchema,
} from "@smart-sport/contracts";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../../api/client";
import { useSession } from "../../stores/session";
import { useCurrentCalendar } from "./use-current-calendar";

type Calendar = { academicYearId: string; semesterId: string };

function calendarParams(calendar: Calendar) {
  return new URLSearchParams({
    academicYearId: calendar.academicYearId,
    semesterId: calendar.semesterId,
  });
}

/**
 * 我任教的班级（T-214）：复用任课列表接口，范围由教师本人身份的权限范围
 * 决定，前端不传 teacherId 也不伪造范围；行政班与教学班按 kind 分段展示。
 */
export function useTeacherClasses(kind?: "admin" | "teaching") {
  const generation = useSession((s) => s.generation);
  const identityId = useSession((s) => s.currentIdentity?.id);
  const identityType = useSession((s) => s.currentIdentity?.type);
  const orgId = useSession((s) => s.currentIdentity?.orgId);
  const isTeacher = identityType === "teacher";
  const calendarQuery = useCurrentCalendar();
  const academicYear = calendarQuery.data?.academicYear;
  const semester = calendarQuery.data?.semester;
  const calendar: Calendar | null =
    academicYear && semester
      ? { academicYearId: academicYear.id, semesterId: semester.id }
      : null;
  const query = useQuery({
    queryKey: [
      "mobile",
      generation,
      identityId,
      orgId,
      "teacher-classes",
      calendar?.academicYearId,
      calendar?.semesterId,
      kind ?? "all",
    ],
    enabled: Boolean(isTeacher && calendar && identityId && orgId),
    queryFn: ({ signal }) => {
      if (!calendar || !orgId) {
        throw new Error("missing calendar or schoolId");
      }
      const params = calendarParams(calendar);
      params.set("page", "1");
      params.set("pageSize", "100");
      if (kind) params.set("classKind", kind);
      return apiClient.request(
        `/api/v1/schools/${orgId}/assignments?${params}`,
        assignmentListSchema,
        { signal },
      );
    },
  });
  return { calendarQuery, query, calendar };
}

/** 班级学生名单：只展示姓名与学号，证件与手机号绝不下发到移动端名单页。 */
export function useClassStudents(
  classKind: "admin" | "teaching",
  classId: string | null,
  calendar: Calendar | null,
  keyword = "",
) {
  const generation = useSession((s) => s.generation);
  const identityId = useSession((s) => s.currentIdentity?.id);
  const orgId = useSession((s) => s.currentIdentity?.orgId);
  return useQuery({
    queryKey: [
      "mobile",
      generation,
      identityId,
      orgId,
      "class-students",
      classKind,
      classId,
      calendar?.academicYearId,
      calendar?.semesterId,
      keyword,
    ],
    enabled: Boolean(classId && calendar && orgId && identityId),
    queryFn: ({ signal }) => {
      if (!classId || !calendar || !orgId) {
        throw new Error("missing classId, calendar or schoolId");
      }
      const params = new URLSearchParams({
        academicYearId: calendar.academicYearId,
        semesterId: calendar.semesterId,
        page: "1",
        pageSize: "100",
      });
      if (classKind === "admin") params.set("classId", classId);
      else params.set("teachingClassId", classId);
      if (keyword.trim()) params.set("keyword", keyword.trim());
      return apiClient.request(
        `/api/v1/schools/${orgId}/students?${params}`,
        studentListSchema,
        { signal },
      );
    },
  });
}
