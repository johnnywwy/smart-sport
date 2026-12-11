import { studentExample } from "@smart-sport/contracts";
import { QueryClient } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../../../../shared/api/client", () => ({ apiClient: { request } }));

import {
  checkStudentId,
  createStudent,
  initialStudentQuery,
  refreshStudents,
  restoreStudent,
  revealStudentSensitive,
  studentKey,
  studentOptions,
  studentsOptions,
} from "./student-requests";

const scope = {
  identityId: "actor",
  schoolId: studentExample.id,
  period: {
    academicYearId: "01900000-0000-7000-8000-000000000004",
    semesterId: "01900000-0000-7000-8000-000000000005",
  },
};

beforeEach(() => request.mockReset());

it("学生列表按身份学校日历隔离缓存并传递状态与关键字筛选", async () => {
  const query = {
    ...initialStudentQuery(),
    keyword: "张小明",
    filters: { status: "studying", classId: studentExample.classId },
  };
  request.mockResolvedValue({
    items: [studentExample],
    total: 1,
    page: 1,
    pageSize: 20,
  });
  const client = new QueryClient();
  await client.fetchQuery(studentsOptions(scope, query));
  expect(request.mock.calls[0]?.[0]).toContain("status=studying");
  expect(request.mock.calls[0]?.[0]).toContain(
    `classId=${studentExample.classId}`,
  );
  expect(request.mock.calls[0]?.[0]).toContain("deleted=false");
  expect(
    studentsOptions({ ...scope, identityId: "other" }, query).queryKey,
  ).not.toEqual(studentsOptions(scope, query).queryKey);
  client.clear();
});

it("回收站查询带 deleted 参数；恢复走恢复路径、只发版本并带幂等键", async () => {
  const query = { ...initialStudentQuery(), deleted: true };
  request.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 });
  const client = new QueryClient();
  await client.fetchQuery(studentsOptions(scope, query));
  expect(request.mock.calls[0]?.[0]).toContain("deleted=true");
  request.mockResolvedValue({ id: studentExample.id, version: 3 });
  await restoreStudent(
    scope,
    studentExample.id,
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
  expect(url).toContain(`/students/${studentExample.id}/restore?`);
  expect(url).toContain(`academicYearId=${scope.period.academicYearId}`);
  expect(options).toMatchObject({
    method: "POST",
    body: { version: 2 },
    idempotencyKey: "restore-key",
  });
  client.clear();
});

it("证件查重、新建与敏感信息查看走正确接口并携带日历与幂等键", async () => {
  request.mockResolvedValueOnce({ status: "new", schoolName: null });
  await checkStudentId(scope, {
    idType: "resident_id",
    idNo: "33010620120510123X",
  });
  expect(request.mock.calls[0]?.[0]).toBe(
    `/api/v1/schools/${scope.schoolId}/students/check`,
  );

  request.mockResolvedValueOnce({ id: studentExample.id, version: 0 });
  const controller = new AbortController();
  await createStudent(
    scope,
    {
      studentNo: studentExample.studentNo,
      name: studentExample.name,
      gender: studentExample.gender,
      birthday: studentExample.birthday,
      idType: studentExample.idType,
      idNo: "33010620120510123X",
      classId: studentExample.classId,
    },
    { idempotencyKey: studentExample.id, signal: controller.signal },
  );
  expect(request.mock.calls[1]?.[0]).toContain(
    `/api/v1/schools/${scope.schoolId}/students?`,
  );
  expect(request.mock.calls[1]?.[2]).toMatchObject({
    method: "POST",
    idempotencyKey: studentExample.id,
  });

  request.mockResolvedValueOnce({
    id: studentExample.id,
    idType: "resident_id",
    idNo: "33010620120510123X",
  });
  await revealStudentSensitive(scope, studentExample.id);
  expect(request.mock.calls[2]?.[0]).toContain(
    `/api/v1/schools/${scope.schoolId}/students/${studentExample.id}/sensitive?`,
  );
});

it("刷新学生列表与能力时不立即重查旧详情", async () => {
  const client = new QueryClient();
  request.mockResolvedValueOnce(studentExample);
  await client.fetchQuery(studentOptions(scope, studentExample.id));
  expect(request).toHaveBeenCalledTimes(1);
  await refreshStudents(client, scope);
  expect(request).toHaveBeenCalledTimes(1);
  expect(studentKey(scope)[0]).toBe("school-students");
  client.clear();
});
