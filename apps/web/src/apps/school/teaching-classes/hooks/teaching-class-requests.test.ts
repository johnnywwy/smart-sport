import { teachingClassExample } from "@smart-sport/contracts";
import { QueryClient } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../../../../shared/api/client", () => ({ apiClient: { request } }));

import {
  initialTeachingClassQuery,
  refreshTeachingClasses,
  restoreTeachingClass,
  setTeachingClassStudents,
  teachingClassesOptions,
  teachingClassKey,
  teachingClassOptions,
} from "./teaching-class-requests";

const scope = {
  identityId: "actor",
  schoolId: teachingClassExample.id,
  period: {
    academicYearId: teachingClassExample.academicYearId,
    semesterId: teachingClassExample.semesterId,
  },
};

beforeEach(() => request.mockReset());

it("教学班列表按身份学校日历隔离缓存并传递状态筛选", async () => {
  const query = {
    ...initialTeachingClassQuery(),
    keyword: "篮球",
    filters: { status: "1" },
  };
  request.mockResolvedValue({
    items: [teachingClassExample],
    total: 1,
    page: 1,
    pageSize: 20,
  });
  const client = new QueryClient();
  await client.fetchQuery(teachingClassesOptions(scope, query));
  expect(request.mock.calls[0]?.[0]).toContain("keyword=%E7%AF%AE%E7%90%83");
  expect(request.mock.calls[0]?.[0]).toContain("status=1");
  expect(
    teachingClassesOptions({ ...scope, identityId: "other" }, query).queryKey,
  ).not.toEqual(teachingClassesOptions(scope, query).queryKey);
  client.clear();
});

it("回收站查询带 deleted 参数；恢复走恢复路径、只发版本并带幂等键", async () => {
  const query = { ...initialTeachingClassQuery(), deleted: true };
  request.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 });
  const client = new QueryClient();
  await client.fetchQuery(teachingClassesOptions(scope, query));
  expect(request.mock.calls[0]?.[0]).toContain("deleted=true");
  request.mockResolvedValue({ id: teachingClassExample.id, version: 3 });
  await restoreTeachingClass(
    scope,
    teachingClassExample.id,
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
  expect(url).toContain(
    `/teaching-classes/${teachingClassExample.id}/restore?`,
  );
  expect(url).toContain(`academicYearId=${scope.period.academicYearId}`);
  expect(options).toMatchObject({
    method: "POST",
    body: { version: 2 },
    idempotencyKey: "restore-key",
  });
  client.clear();
});

it("设置教学班学生名单显式携带日历、版本与幂等键", async () => {
  request.mockResolvedValue({
    id: teachingClassExample.id,
    version: 2,
    addedCount: 1,
    removedCount: 0,
    studentCount: 1,
  });
  const controller = new AbortController();
  await setTeachingClassStudents(
    scope,
    teachingClassExample.id,
    { version: 1, studentIds: [teachingClassExample.id] },
    { idempotencyKey: teachingClassExample.id, signal: controller.signal },
  );
  expect(request.mock.calls[0]?.[0]).toContain(
    `/api/v1/schools/${scope.schoolId}/teaching-classes/${teachingClassExample.id}/students?`,
  );
  expect(request.mock.calls[0]?.[2]).toMatchObject({
    method: "PUT",
    body: { version: 1, studentIds: [teachingClassExample.id] },
    idempotencyKey: teachingClassExample.id,
  });
});

it("刷新教学班列表与能力时不立即重查旧详情", async () => {
  const client = new QueryClient();
  request.mockResolvedValueOnce(teachingClassExample);
  await client.fetchQuery(teachingClassOptions(scope, teachingClassExample.id));
  expect(request).toHaveBeenCalledTimes(1);
  await refreshTeachingClasses(client, scope);
  expect(request).toHaveBeenCalledTimes(1);
  expect(teachingClassKey(scope)[1]).toBe("teaching-classes");
  client.clear();
});
