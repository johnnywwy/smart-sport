import { QueryClient } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../../../../shared/api/client", () => ({ apiClient: { request } }));

import { rolloverStudentOptions } from "./rollover-requests";

const scope = { identityId: "actor-1", schoolId: "school-1" };
const period = {
  academicYearId: "019aa000-0000-7000-8000-0000000000aa",
  semesterId: "019aa000-0000-7000-8000-0000000000bb",
};

beforeEach(() => {
  request.mockReset();
});

it("候选学生按契约页大小分页拉齐，不再同步抛错", async () => {
  const page = (items: unknown[]) => ({
    items,
    total: 0,
    page: 1,
    pageSize: 100,
  });
  const make = (n: number, offset: number) =>
    Array.from({ length: n }, (_, i) => ({
      id: `id-${offset + i}`,
      name: `学生${offset + i}`,
      className: "一年级(1)班",
    }));
  request
    .mockResolvedValueOnce(page(make(100, 0)))
    .mockResolvedValueOnce(page(make(3, 100)));
  const client = new QueryClient();
  const options = rolloverStudentOptions(scope, period);
  const data = await client.fetchQuery(options);
  expect(data).toHaveLength(103);
  expect(request).toHaveBeenCalledTimes(2);
  const firstParams = new URLSearchParams(
    String(request.mock.calls[0]?.[0]).split("?")[1],
  );
  const secondParams = new URLSearchParams(
    String(request.mock.calls[1]?.[0]).split("?")[1],
  );
  expect(firstParams.get("pageSize")).toBe("100");
  expect(firstParams.get("page")).toBe("1");
  expect(secondParams.get("page")).toBe("2");
  client.clear();
});

it("无学年学期时不发请求并返回空列表", async () => {
  const client = new QueryClient();
  const options = rolloverStudentOptions(scope, null);
  expect(options.enabled).toBe(false);
  if (!options.queryFn) throw new Error("缺少查询函数");
  const queryFn = options.queryFn;
  await expect(
    queryFn({
      client,
      meta: undefined,
      queryKey: options.queryKey,
      signal: new AbortController().signal,
    }),
  ).resolves.toEqual([]);
  expect(request).not.toHaveBeenCalled();
  client.clear();
});
