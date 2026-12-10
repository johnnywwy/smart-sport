import {
  academicYearListSchema,
  currentAcademicSchema,
} from "@smart-sport/contracts";
import { http } from "msw/http";
import { mockResponse } from "../../response";

/**
 * 学年学期只读接口 Mock（T-198）：当前学年与学年列表，数据为契约形状的
 * 示例学年（2026-2027 学年两学期），后端就绪后按前缀切回真实接口。
 */
const yearId = "019a0000-0000-7000-8000-000000000101";
const semester1Id = "019a0000-0000-7000-8000-000000000102";
const semester2Id = "019a0000-0000-7000-8000-000000000103";

const currentYear = academicYearListSchema.parse([
  {
    id: yearId,
    name: "2026-2027学年",
    startDate: "2026-09-01",
    endDate: "2027-06-30",
    status: "current",
    isCurrent: true,
    version: 1,
    semesters: [
      {
        id: semester1Id,
        academicYearId: yearId,
        term: 1,
        name: "第一学期",
        startDate: "2026-09-01",
        endDate: "2027-01-31",
        isCurrent: true,
        version: 1,
        allowedActions: ["update", "set-current"],
      },
      {
        id: semester2Id,
        academicYearId: yearId,
        term: 2,
        name: "第二学期",
        startDate: "2027-02-01",
        endDate: "2027-06-30",
        isCurrent: false,
        version: 1,
        allowedActions: ["update", "set-current"],
      },
    ],
  },
])[0]!;

export function createAcademicMocks(origin: string) {
  const url = (path: string) => new URL(`/api/v1/${path}`, origin).href;
  return [
    {
      path: "/api/v1/academic-years/current",
      handler: http.get(url("academic-years/current"), () =>
        mockResponse(
          200,
          0,
          "ok",
          currentAcademicSchema.parse({
            academicYear: currentYear,
            semester: currentYear.semesters[0],
          }),
        ),
      ),
    },
    {
      path: "/api/v1/academic-years",
      handler: http.get(url("academic-years"), () =>
        mockResponse(200, 0, "ok", academicYearListSchema.parse([currentYear])),
      ),
    },
  ];
}
