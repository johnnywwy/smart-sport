import { assignmentExample, teacherExample } from "@smart-sport/contracts";
import { QueryClient } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";
import { initialTeacherQuery } from "../hooks/teacher-requests";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../../../../shared/api/client", () => ({ apiClient: { request } }));

import {
  assignmentsOptions,
  teacherKey,
  teachersOptions,
} from "./teacher-requests";

const scope = {
  identityId: "actor",
  schoolId: teacherExample.id,
  period: {
    academicYearId: assignmentExample.academicYearId,
    semesterId: assignmentExample.semesterId ?? teacherExample.id,
  },
};
beforeEach(() => request.mockReset());
it("教师与任课请求隔离身份学校日历，带真实查询参数并解析脱敏响应", async () => {
  const query = initialTeacherQuery();
  request.mockResolvedValue({
    items: [teacherExample],
    total: 1,
    page: 1,
    pageSize: 20,
  });
  const client = new QueryClient();
  await client.fetchQuery(teachersOptions(scope, query));
  expect(request.mock.calls[0]?.[0]).toContain("academicYearId=");
  expect(request.mock.calls[0]?.[0]).toContain("pageSize=20");
  expect(
    teachersOptions({ ...scope, identityId: "other" }, query).queryKey,
  ).not.toEqual(teachersOptions(scope, query).queryKey);
  request.mockResolvedValue({
    items: [assignmentExample],
    total: 1,
    page: 1,
    pageSize: 20,
  });
  await client.fetchQuery(
    assignmentsOptions(scope, { ...query, filters: { classKind: "admin" } }),
  );
  expect(request.mock.calls[1]?.[0]).toContain("classKind=admin");
  expect(teacherKey(scope)[1]).toBe("teachers");
  client.clear();
});
