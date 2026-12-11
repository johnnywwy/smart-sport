import { QueryClient } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../../api/client", () => ({ apiClient: { request } }));

import {
  createExport,
  exportCapabilitiesOptions,
  loadExportCapabilities,
} from "./export-requests";

const schoolId = "01900000-0000-7000-8000-000000000002";

beforeEach(() => request.mockReset());

it("导出能力按功能查询且缓存按身份与学校隔离", async () => {
  request.mockResolvedValue({ canExport: true, canViewSensitive: false });
  const client = new QueryClient();
  await client.fetchQuery(
    exportCapabilitiesOptions({
      identityId: "actor",
      schoolId,
      feature: "student",
    }),
  );
  expect(request.mock.calls[0]?.[0]).toBe(
    `/api/v1/schools/${schoolId}/exports/options?feature=student`,
  );
  expect(
    exportCapabilitiesOptions({
      identityId: "actor",
      schoolId,
      feature: "student",
    }).queryKey,
  ).not.toEqual(
    exportCapabilitiesOptions({
      identityId: "other",
      schoolId,
      feature: "student",
    }).queryKey,
  );
});

it("导出按当前筛选与是否含明文提交", async () => {
  request.mockResolvedValue({ canExport: true, canViewSensitive: true });
  await loadExportCapabilities(schoolId, "teacher");
  expect(request.mock.calls[0]?.[0]).toContain("feature=teacher");

  // 导出改为异步：请求线程只返回排队任务，产物在任务终态获取。
  request.mockResolvedValue({ task: { id: schoolId } });
  await createExport(schoolId, {
    feature: "teacher",
    includeSensitive: true,
    query: {
      academicYearId: "01900000-0000-7000-8000-000000000004",
      semesterId: "01900000-0000-7000-8000-000000000005",
      page: 1,
      pageSize: 20,
    },
  });
  expect(request.mock.calls[1]?.[0]).toBe(
    `/api/v1/schools/${schoolId}/exports`,
  );
  expect(request.mock.calls[1]?.[2]).toMatchObject({
    method: "POST",
    body: { feature: "teacher", includeSensitive: true },
  });
});
