import { assignmentExample, teacherExample } from "@smart-sport/contracts";
import { QueryClient } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "../../../../shared/api/api-error";
import { initialTeacherQuery } from "../hooks/teacher-requests";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../../../../shared/api/client", () => ({ apiClient: { request } }));

import {
  assignmentEditorOptions,
  assignmentsOptions,
  batchSetAssignments,
  copyAssignmentsFromLastYear,
  deleteTeacher,
  restoreTeacher,
  teacherKey,
  teachersOptions,
  updateTeacher,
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
  expect(request.mock.calls[0]?.[0]).toContain("deleted=false");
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

it("回收站查询带 deleted 参数；恢复走恢复路径、只发版本并带幂等键", async () => {
  const query = { ...initialTeacherQuery(), deleted: true };
  request.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 });
  const client = new QueryClient();
  await client.fetchQuery(teachersOptions(scope, query));
  expect(request.mock.calls[0]?.[0]).toContain("deleted=true");
  request.mockResolvedValue({
    teacherId: teacherExample.id,
    memberId: teacherExample.id,
    accountCreated: false,
    initialPassword: null,
  });
  await restoreTeacher(
    scope,
    teacherExample.id,
    { version: 2 },
    {
      idempotencyKey: "restore-key",
      signal: new AbortController().signal,
    },
  );
  const [url, , options] = request.mock.calls[1] as [
    string,
    unknown,
    Record<string, unknown>,
  ];
  expect(url).toContain(`/teachers/${teacherExample.id}/restore?`);
  expect(url).toContain(`academicYearId=${scope.period.academicYearId}`);
  expect(options).toMatchObject({
    method: "POST",
    body: { version: 2 },
    idempotencyKey: "restore-key",
  });
  client.clear();
});

it("修改与停用教师请求显式携带学年学期与版本", async () => {
  request.mockResolvedValue({
    teacherId: teacherExample.id,
    memberId: teacherExample.id,
    accountCreated: false,
    initialPassword: null,
  });
  const controller = new AbortController();
  await updateTeacher(
    scope,
    teacherExample.id,
    { version: 1, name: "新姓名" },
    { idempotencyKey: teacherExample.id, signal: controller.signal },
  );
  expect(request.mock.calls[0]?.[0]).toContain(
    `/api/v1/schools/${scope.schoolId}/teachers/${teacherExample.id}?`,
  );
  expect(request.mock.calls[0]?.[2]).toMatchObject({
    method: "PATCH",
    body: { version: 1, name: "新姓名" },
  });

  await deleteTeacher(scope, teacherExample.id, { version: 2 });
  expect(request.mock.calls[1]?.[2]).toMatchObject({
    method: "DELETE",
    body: { version: 2 },
  });
});

it("批量设置任课与复制上学年请求显式携带日历与幂等键", async () => {
  request.mockResolvedValueOnce({
    teacherId: teacherExample.id,
    createdCount: 1,
    updatedCount: 0,
    deletedCount: 0,
  });
  const controller = new AbortController();
  await batchSetAssignments(
    scope,
    {
      teacherId: teacherExample.id,
      items: [
        {
          classKind: "admin",
          classId: teacherExample.id,
          subject: "pe",
          isHead: true,
        },
      ],
    },
    { idempotencyKey: teacherExample.id, signal: controller.signal },
  );
  expect(request.mock.calls[0]?.[0]).toContain(
    `/api/v1/schools/${scope.schoolId}/assignments?`,
  );
  expect(request.mock.calls[0]?.[2]).toMatchObject({
    method: "PUT",
    idempotencyKey: teacherExample.id,
  });

  request.mockResolvedValueOnce({
    sourceAcademicYearId: scope.period.academicYearId,
    targetAcademicYearId: scope.period.academicYearId,
    copiedCount: 2,
    skippedCount: 1,
  });
  await copyAssignmentsFromLastYear(
    scope,
    { mode: "skip_existing" },
    { idempotencyKey: teacherExample.id, signal: controller.signal },
  );
  expect(request.mock.calls[1]?.[0]).toContain(
    `/api/v1/schools/${scope.schoolId}/assignments/copy-from-last-year?`,
  );
  expect(request.mock.calls[1]?.[2]).toMatchObject({
    method: "POST",
    body: { mode: "skip_existing" },
  });
});

it("加载任课编辑选项时无教学班查看权限会降级为空列表", async () => {
  request
    .mockResolvedValueOnce({
      items: [assignmentExample],
      total: 1,
      page: 1,
      pageSize: 100,
    })
    .mockResolvedValueOnce({ items: [], total: 0, page: 1, pageSize: 100 })
    .mockRejectedValueOnce(new ApiError(403, 10002));
  const result = await assignmentEditorOptions(scope, teacherExample.id);
  expect(result.assignments).toHaveLength(1);
  expect(result.classes).toEqual([]);
  expect(result.teachingClasses).toEqual([]);
});
