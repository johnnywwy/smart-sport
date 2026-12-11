import {
  academicYearListSchema,
  currentAcademicSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { setupServer } from "msw/node";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createAcademicMocks } from "./academic";

const origin = "http://smart-sport.test";
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() =>
  server.resetHandlers(
    ...createAcademicMocks(origin).map(({ handler }) => handler),
  ),
);
afterAll(() => server.close());

describe("按契约模拟学年学期只读接口", () => {
  it("当前学年响应通过契约校验且学期属于该学年", async () => {
    const response = await fetch(`${origin}/api/v1/academic-years/current`);
    expect(response.status).toBe(200);
    const data = successResponseSchema(currentAcademicSchema).parse(
      await response.json(),
    ).data;
    expect(data.academicYear?.name).toBe("2026-2027学年");
    expect(data.semester?.academicYearId).toBe(data.academicYear?.id);
    expect(data.semester?.isCurrent).toBe(true);
  });

  it("学年列表包含两学期", async () => {
    const response = await fetch(`${origin}/api/v1/academic-years`);
    const data = successResponseSchema(academicYearListSchema).parse(
      await response.json(),
    ).data;
    expect(data).toHaveLength(1);
    expect(data[0]?.semesters).toHaveLength(2);
  });
});
