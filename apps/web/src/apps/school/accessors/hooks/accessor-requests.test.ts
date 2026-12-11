import { QueryClient } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../../../../shared/api/client", () => ({ apiClient: { request } }));

import {
  accessorListOptions,
  accessRecordListOptions,
  initialAccessorQuery,
} from "./accessor-requests";

beforeEach(() => {
  request.mockReset();
  request.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 });
});

it("人员与记录分开缓存、按身份与学校隔离并带信号", async () => {
  const client = new QueryClient();
  await client.fetchQuery(
    accessorListOptions(
      { identityId: "a", schoolId: "s1" },
      initialAccessorQuery(),
    ),
  );
  await client.fetchQuery(
    accessRecordListOptions(
      { identityId: "a", schoolId: "s1" },
      initialAccessorQuery(),
    ),
  );
  await client.fetchQuery(
    accessorListOptions(
      { identityId: "b", schoolId: "s1" },
      initialAccessorQuery(),
    ),
  );
  expect(request).toHaveBeenCalledTimes(3);
  expect(request.mock.calls[0]?.[0]).toContain("/accessors?");
  expect(request.mock.calls[1]?.[0]).toContain("/accessors/records?");
  for (const call of request.mock.calls) {
    expect(call[2]).toMatchObject({ notify: false });
    expect(call[2].signal).toBeInstanceOf(AbortSignal);
  }
  client.clear();
});
