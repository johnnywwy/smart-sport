import { createClassExample } from "@smart-sport/contracts";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";
import {
  row as administrativeClassExample,
  period as classQueryExample,
} from "../__tests__/fixtures";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../../../../shared/api/client", () => ({ apiClient: { request } }));

import { ApiError } from "../../../../shared/errors/api-error";
import { initialClassQuery } from "../class-state";
import {
  type ClassScope,
  classCandidatesOptions,
  classesOptions,
  classOptions,
  classWorkspaceCandidatesOptions,
  createClass,
  refreshClasses,
  removeClass,
  restoreClass,
  saveClass,
} from "./class-requests";

const scope: ClassScope = {
  identityId: "actor",
  schoolId: administrativeClassExample.id,
  period: {
    academicYearId: classQueryExample.academicYearId,
    semesterId: classQueryExample.semesterId,
  },
};
beforeEach(() => {
  request.mockReset();
});
it("院系专业筛选传入真实列表；工作区候选按身份学校日历与动作隔离", async () => {
  const query = {
    ...initialClassQuery(),
    filters: {
      collegeId: administrativeClassExample.id,
      majorId: classQueryExample.semesterId,
    },
  };
  const client = new QueryClient();
  request.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 });
  await client.fetchQuery(classesOptions(scope, query));
  const url = new URL(request.mock.calls[0]?.[0], "http://localhost");
  expect(url.searchParams.get("collegeId")).toBe(query.filters.collegeId);
  expect(url.searchParams.get("majorId")).toBe(query.filters.majorId);
  expect(classesOptions(scope, query).queryKey).not.toEqual(
    classesOptions(scope, initialClassQuery()).queryKey,
  );
  for (const other of [
    { ...scope, identityId: "other" },
    { ...scope, schoolId: "other" },
    {
      ...scope,
      period: { ...scope.period, semesterId: administrativeClassExample.id },
    },
  ])
    expect(
      classWorkspaceCandidatesOptions(other, "create").queryKey,
    ).not.toEqual(classWorkspaceCandidatesOptions(scope, "create").queryKey);
  expect(classWorkspaceCandidatesOptions(scope, "view").queryKey).not.toEqual(
    classWorkspaceCandidatesOptions(scope, "create").queryKey,
  );
  request.mockResolvedValue({});
  await client.fetchQuery(classWorkspaceCandidatesOptions(scope, "create"));
  expect(request.mock.calls[1]?.[0]).toContain("classes/workspace-options?");
  expect(request.mock.calls[1]?.[0]).toContain("action=create");
  client.clear();
});
it("缓存隔离身份、学校、学年、学期和查询；没有跨范围占位数据", async () => {
  const query = initialClassQuery(),
    options = classesOptions(scope, query);
  for (const other of [
    { ...scope, identityId: "other" },
    { ...scope, schoolId: classQueryExample.semesterId },
    {
      ...scope,
      period: { ...scope.period, semesterId: administrativeClassExample.id },
    },
    {
      ...scope,
      period: {
        ...scope.period,
        academicYearId: administrativeClassExample.id,
      },
    },
  ]) {
    expect(classesOptions(other, query).queryKey).not.toEqual(options.queryKey);
    expect(classOptions(other, "row").queryKey).not.toEqual(
      classOptions(scope, "row").queryKey,
    );
  }
  expect(classesOptions(scope, { ...query, page: 2 }).queryKey).not.toEqual(
    options.queryKey,
  );
  request.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 });
  const client = new QueryClient();
  await client.fetchQuery(
    classesOptions(scope, { ...query, keyword: "  特色_%班  " }),
  );
  const url = new URL(request.mock.calls[0]?.[0], "http://localhost");
  expect(url.searchParams.get("keyword")).toBe("特色_%班");
  expect(url.searchParams.get("semesterId")).toBe(scope.period.semesterId);
  expect(request.mock.calls[0]?.[2]).toMatchObject({
    signal: expect.any(AbortSignal),
    notify: false,
  });
  client.clear();
});
it("保存带完整字段、版本与幂等上下文；删除只发版本且保留取消信号", async () => {
  const context = {
    idempotencyKey: "retry-key",
    signal: new AbortController().signal,
  };
  request.mockResolvedValue({ id: administrativeClassExample.id, version: 1 });
  await saveClass(
    scope,
    administrativeClassExample.id,
    { ...createClassExample, version: 0 },
    context,
  );
  expect(request.mock.calls[0]?.[2]).toMatchObject({
    method: "PATCH",
    body: { ...createClassExample, version: 0 },
    ...context,
  });
  expect(request.mock.calls[0]?.[0]).toContain(
    `semesterId=${scope.period.semesterId}`,
  );
  await removeClass(scope, administrativeClassExample.id, 4, context);
  expect(request.mock.calls[1]?.[2]).toEqual({
    method: "DELETE",
    body: { version: 4 },
    signal: context.signal,
  });
});
it("回收站查询带 deleted 参数；恢复走恢复路径、只发版本并带幂等键", async () => {
  const context = {
    idempotencyKey: "restore-key",
    signal: new AbortController().signal,
  };
  const client = new QueryClient();
  request.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 });
  await client.fetchQuery(
    classesOptions(scope, { ...initialClassQuery(), deleted: true }),
  );
  const listUrl = new URL(request.mock.calls[0]?.[0], "http://localhost");
  expect(listUrl.searchParams.get("deleted")).toBe("true");
  request.mockResolvedValue({ id: administrativeClassExample.id, version: 5 });
  await restoreClass(scope, administrativeClassExample.id, 4, context);
  const [restoreUrl, , options] = request.mock.calls[1] as [
    string,
    unknown,
    Record<string, unknown>,
  ];
  expect(restoreUrl).toContain(
    `/classes/${administrativeClassExample.id}/restore?`,
  );
  expect(restoreUrl).toContain(`academicYearId=${scope.period.academicYearId}`);
  expect(options).toMatchObject({
    method: "POST",
    body: { version: 4 },
    idempotencyKey: "restore-key",
  });
});
it("非法版本在请求前拒绝，版本冲突和范围外404保留原始错误", async () => {
  const context = {
    idempotencyKey: "key",
    signal: new AbortController().signal,
  };
  expect(() => removeClass(scope, "id", -1, context)).toThrow();
  expect(() =>
    saveClass(scope, "id", { ...createClassExample, version: -1 }, context),
  ).toThrow();
  expect(request).not.toHaveBeenCalled();
  const conflict = new ApiError(409, 90002);
  request.mockRejectedValue(conflict);
  await expect(
    saveClass(scope, "id", { ...createClassExample, version: 0 }, context),
  ).rejects.toBe(conflict);

  const denied = new ApiError(404, 90004);
  request.mockRejectedValue(denied);
  const client = new QueryClient();

  await expect(client.fetchQuery(classOptions(scope, "id"))).rejects.toBe(
    denied,
  );
  client.clear();
});

it("删除后刷新列表但不重查当前已删除详情，避免打断成功关闭弹窗", async () => {
  const client = new QueryClient();
  const list = classesOptions(scope, initialClassQuery()),
    detail = classOptions(scope, "deleted-class");
  client.setQueryData(list.queryKey, {
    items: [administrativeClassExample],
    total: 1,
    page: 1,
    pageSize: 20,
  });
  client.setQueryData(detail.queryKey, administrativeClassExample);
  const listObserver = new QueryObserver(client, {
    ...list,
    refetchOnMount: false,
  });
  const detailObserver = new QueryObserver(client, {
    ...detail,
    refetchOnMount: false,
  });
  const stopList = listObserver.subscribe(() => {}),
    stopDetail = detailObserver.subscribe(() => {});
  request.mockImplementation((url: string) =>
    url.includes("deleted-class")
      ? Promise.reject(new ApiError(404, 90004))
      : Promise.resolve({ items: [], total: 0, page: 1, pageSize: 20 }),
  );
  await refreshClasses(client, scope);
  expect(listObserver.getCurrentResult().data?.total).toBe(0);
  expect(detailObserver.getCurrentResult().status).toBe("success");
  expect(request).toHaveBeenCalledTimes(1);
  expect(client.getQueryState(detail.queryKey)?.isInvalidated).toBe(true);
  stopList();
  stopDetail();
  client.clear();
});

it("年级筛选进入真实查询；候选按动作与日历缓存，新增带完整契约及幂等键", async () => {
  const client = new QueryClient(),
    query = { ...initialClassQuery(), filters: { grade: "15" } };
  request.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 });
  await client.fetchQuery(classesOptions(scope, query));
  expect(
    new URL(request.mock.calls[0]?.[0], "http://localhost").searchParams.get(
      "grade",
    ),
  ).toBe("15");
  expect(() =>
    classesOptions(scope, { ...query, filters: { grade: "17" } }),
  ).toThrow();
  request.mockResolvedValue({ grades: [], canCreate: false });
  await client.fetchQuery(classCandidatesOptions(scope, "view"));
  await client.fetchQuery(classCandidatesOptions(scope, "create"));
  expect(request.mock.calls[1]?.[0]).toContain("classes/options?");
  expect(request.mock.calls[1]?.[0]).toContain("action=view");
  expect(request.mock.calls[2]?.[0]).toContain("action=create");
  expect(
    classCandidatesOptions({ ...scope, schoolId: "other" }, "view").queryKey,
  ).not.toEqual(classCandidatesOptions(scope, "view").queryKey);
  const context = {
    idempotencyKey: "new-class-key",
    signal: new AbortController().signal,
  };
  request.mockResolvedValue({ id: administrativeClassExample.id, version: 0 });
  await createClass(scope, createClassExample, context);
  expect(request.mock.calls[3]?.[2]).toEqual({
    method: "POST",
    body: createClassExample,
    ...context,
  });
  expect(request.mock.calls[3]?.[0]).toContain(
    `academicYearId=${scope.period.academicYearId}`,
  );
  client.clear();
});
