import { describe, expect, it } from "vitest";
import {
  countRopeJumps,
  estimateRopeRpm,
  simulateRopeSamples,
} from "./rope-motion.js";

function seq(magnitudes: number[], dtMs = 50) {
  return magnitudes.map((magnitude) => ({ magnitude, dtMs }));
}

describe("跳绳波峰计次", () => {
  it("静止序列不计数", () => {
    const result = countRopeJumps(seq([1, 1.02, 0.98, 1, 1]));
    expect(result.jumps).toBe(0);
    expect(result.trips).toBe(0);
  });

  it("单峰计一次，平台抖动不重复计", () => {
    // 1g -> 峰值平台 -> 回落 -> 1g：只应计 1 次
    const result = countRopeJumps(seq([1, 2.4, 2.5, 2.3, 1.1, 1, 1.05]));
    expect(result.jumps).toBe(1);
    expect(result.peakMagnitudes).toHaveLength(1);
  });

  it("回落后再次过峰继续计数", () => {
    const result = countRopeJumps(seq([1, 2.4, 1.0, 2.5, 1.0, 2.2, 1.0], 100));
    expect(result.jumps).toBe(3);
  });

  it("最小间隔内的峰值不重复计", () => {
    // dt=50ms、minInterval 默认 200ms：第二次峰值在 100ms 后出现被忽略
    const result = countRopeJumps(seq([2.4, 1.0, 2.4, 1.0], 50));
    expect(result.jumps).toBe(1);
  });

  it("长时间无峰值累计断绳", () => {
    const samples = seq([2.4, ...Array.from({ length: 60 }, () => 1.0)], 50);
    const result = countRopeJumps(samples, { tripGapMs: 1000 });
    expect(result.jumps).toBe(1);
    expect(result.trips).toBeGreaterThanOrEqual(2);
  });

  it("非法输入抛错", () => {
    expect(() => countRopeJumps(seq([Number.NaN]))).toThrow("加速度模量");
    expect(() =>
      countRopeJumps(seq([2.4]), { peakThreshold: 1.2, valleyThreshold: 1.5 }),
    ).toThrow("回落阈值");
  });

  it("演示序列可还原目标次数", () => {
    const samples = simulateRopeSamples({ rpm: 120, durationSec: 10 });
    const result = countRopeJumps(samples, { minIntervalMs: 100 });
    // 120rpm × 10s = 20 次
    expect(result.jumps).toBe(20);
    expect(result.durationSec).toBe(10);
  });

  it("平均转速估算", () => {
    expect(estimateRopeRpm(120, 60)).toBe(120);
    expect(estimateRopeRpm(0, 0)).toBe(0);
  });
});
