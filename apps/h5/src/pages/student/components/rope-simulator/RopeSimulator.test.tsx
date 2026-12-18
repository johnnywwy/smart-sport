import { countRopeJumps, simulateRopeSamples } from "@smart-sport/domain";
import { describe, expect, it } from "vitest";

describe("手机模拟跳绳演示兜底", () => {
  it("演示序列可被波峰计次还原", () => {
    const samples = simulateRopeSamples({ rpm: 60, durationSec: 5 });
    const result = countRopeJumps(samples, { minIntervalMs: 100 });
    expect(result.jumps).toBe(5);
  });
});
