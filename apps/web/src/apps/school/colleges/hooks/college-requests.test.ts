import { collegeExample, majorExample } from "@smart-sport/contracts";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../../../../shared/api/client", () => ({ apiClient: { request } }));

import { initialSchoolQuery } from "../../../../shared/hooks/school-navigation";
import {
  type CollegeScope,
  collegeCapabilitiesOptions,
  collegeOptions,
  collegesOptions,
  createCollege,
  createMajor,
  deleteCollegeResource,
  majorsOptions,
  refreshColleges,
  restoreCollegeResource,
  updateCollege,
  updateMajor,
} from "./college-requests";

const scope: CollegeScope = { identityId: "身份", schoolId: collegeExample.id };
beforeEach(() => {
  request.mockReset();
});
it("学校身份学院与查询缓存隔离，搜索分页及学院筛选进入真实请求", async () => {
  const client = new QueryClient(),
    q = initialSchoolQuery();
  const key = majorsOptions(scope, collegeExample.id, q).queryKey;
  expect(
    majorsOptions({ ...scope, identityId: "其他身份" }, collegeExample.id, q)
      .queryKey,
  ).not.toEqual(key);
  expect(
    majorsOptions({ ...scope, schoolId: majorExample.id }, collegeExample.id, q)
      .queryKey,
  ).not.toEqual(key);
  expect(majorsOptions(scope, majorExample.id, q).queryKey).not.toEqual(key);
  expect(
    collegeCapabilitiesOptions(scope, collegeExample.id).queryKey,
  ).not.toEqual(collegeCapabilitiesOptions(scope).queryKey);
  request.mockResolvedValue({ items: [], total: 0, page: 2, pageSize: 20 });
  await client.fetchQuery(
    majorsOptions(scope, collegeExample.id, {
      ...q,
      page: 2,
      keyword: " 专业_% ",
    }),
  );
  const url = new URL(request.mock.calls[0]?.[0], "http://localhost");
  expect(url.searchParams.get("collegeId")).toBe(collegeExample.id);
  expect(url.searchParams.get("keyword")).toBe("专业_%");
  expect(url.searchParams.get("page")).toBe("2");
  expect(url.searchParams.has("academicYearId")).toBe(false);
  expect(url.searchParams.get("deleted")).toBe("false");
  expect(request.mock.calls[0]?.[2]).toMatchObject({
    signal: expect.any(AbortSignal),
    notify: false,
  });
  client.clear();
});
it("学院专业增改删传真实字段、版本和幂等上下文，非法版本请求前拒绝", async () => {
  const c = { idempotencyKey: "重试键", signal: new AbortController().signal };
  request.mockResolvedValue({ id: collegeExample.id, version: 1 });
  await createCollege(scope, { name: "学院", sort: 1 }, c);
  await createMajor(scope, { name: "专业", collegeId: collegeExample.id }, c);
  await updateCollege(
    scope,
    collegeExample.id,
    { name: "改名", sort: 2, version: 3 },
    c,
  );
  await updateMajor(
    scope,
    majorExample.id,
    { name: "改名专业", collegeId: collegeExample.id, version: 4 },
    c,
  );
  for (const i of [0, 1, 2, 3])
    expect(request.mock.calls[i]?.[2]).toMatchObject(c);
  expect(request.mock.calls[2]?.[2]).toMatchObject({
    method: "PATCH",
    body: { name: "改名", sort: 2, version: 3 },
  });
  await restoreCollegeResource(scope, "major", majorExample.id, 5, c);
  expect(request.mock.calls[4]?.[0]).toContain("/restore");
  expect(request.mock.calls[4]?.[2]).toEqual({
    method: "POST",
    body: { version: 5 },
    signal: c.signal,
  });
  await deleteCollegeResource(scope, "major", majorExample.id, 4, c);
  expect(request.mock.calls[5]?.[2]).toEqual({
    method: "DELETE",
    body: { version: 4 },
    signal: c.signal,
  });
  expect(() =>
    deleteCollegeResource(scope, "college", collegeExample.id, -1, c),
  ).toThrow();
  expect(request).toHaveBeenCalledTimes(6);
});
it("删除刷新列表和能力，不抢先重查已删除详情以打断弹窗关闭", async () => {
  const client = new QueryClient(),
    q = initialSchoolQuery();
  const list = collegesOptions(scope, q),
    detail = collegeOptions(scope, collegeExample.id),
    cap = collegeCapabilitiesOptions(scope);
  client.setQueryData(list.queryKey, {
    items: [collegeExample],
    total: 1,
    page: 1,
    pageSize: 20,
  });
  client.setQueryData(detail.queryKey, collegeExample);
  client.setQueryData(cap.queryKey, {
    canCreateCollege: true,
    canCreateMajor: false,
  });
  const obs = new QueryObserver(client, { ...list, refetchOnMount: false }),
    det = new QueryObserver(client, { ...detail, refetchOnMount: false }),
    caps = new QueryObserver(client, { ...cap, refetchOnMount: false });
  const stops = [
    obs.subscribe(() => {}),
    det.subscribe(() => {}),
    caps.subscribe(() => {}),
  ];
  request.mockImplementation((url: string) =>
    Promise.resolve(
      url.includes("options")
        ? { canCreateCollege: false, canCreateMajor: false }
        : { items: [], total: 0, page: 1, pageSize: 20 },
    ),
  );
  await refreshColleges(client, scope);
  expect(request).toHaveBeenCalledTimes(2);
  expect(obs.getCurrentResult().data?.total).toBe(0);
  expect(det.getCurrentResult().status).toBe("success");
  expect(client.getQueryState(detail.queryKey)?.isInvalidated).toBe(true);
  for (const stop of stops) stop();
  client.clear();
});
