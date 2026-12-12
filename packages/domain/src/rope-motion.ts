/**
 * 跳绳传感计数纯函数（spec 20 第 4.3 节，T-234）。
 * 输入为加速度模长序列（DeviceMotion 活动），输出跳次与断绳次数；
 * 波峰判定用迟滞双阈值，避免平台抖动重复计数。不依赖 DOM/框架，可单测。
 */
export type RopeMotionSample = {
  /** 加速度模量，单位 g；静止约 1g，跳跃过顶峰约 2-3g。 */
  magnitude: number;
  /** 采样间隔毫秒；缺失时按 50ms 计。 */
  dtMs?: number;
};

export type RopeMotionOptions = {
  /** 波峰触发阈值（g），低于此值不计一次跳跃。 */
  peakThreshold?: number;
  /** 回落阈值（g），必须先跌破此值才允许下一次计数。 */
  valleyThreshold?: number;
  /** 两次计数最小间隔毫秒，防止高频抖动误计。 */
  minIntervalMs?: number;
  /** 断绳判定间隔毫秒：超过此间隔仍无新峰值记一次断绳。 */
  tripGapMs?: number;
};

export type RopeMotionResult = {
  jumps: number;
  trips: number;
  durationSec: number;
  peakMagnitudes: number[];
};

const DEFAULTS = {
  peakThreshold: 1.8,
  valleyThreshold: 1.25,
  minIntervalMs: 200,
  tripGapMs: 2500,
} as const;

function assertSampleValue(value: number, name: string) {
  if (!Number.isFinite(value) || value < 0)
    throw new Error(`${name}必须是非负有限数`);
}

/**
 * 对模量序列做波峰计次：上升cross峰值阈值计一次并锁存，
 * 跌破回落阈值后解锁；长时间无峰值按 tripGapMs 累计断绳。
 */
export function countRopeJumps(
  samples: readonly RopeMotionSample[],
  options: RopeMotionOptions = {},
): RopeMotionResult {
  const peak = options.peakThreshold ?? DEFAULTS.peakThreshold;
  const valley = options.valleyThreshold ?? DEFAULTS.valleyThreshold;
  const minInterval = options.minIntervalMs ?? DEFAULTS.minIntervalMs;
  const tripGap = options.tripGapMs ?? DEFAULTS.tripGapMs;
  if (valley >= peak) throw new Error("回落阈值必须小于波峰阈值");
  if (minInterval < 0 || tripGap <= 0) throw new Error("间隔配置不合法");

  let jumps = 0;
  let trips = 0;
  let elapsedMs = 0;
  let armed = true;
  let lastJumpMs = 0;
  let hasJumped = false;
  const peakMagnitudes: number[] = [];

  for (const sample of samples) {
    assertSampleValue(sample.magnitude, "加速度模量");
    const dt = sample.dtMs ?? 50;
    assertSampleValue(dt, "采样间隔");
    elapsedMs += dt;
    if (sample.magnitude <= valley) armed = true;
    if (
      armed &&
      sample.magnitude >= peak &&
      (!hasJumped || elapsedMs - lastJumpMs >= minInterval)
    ) {
      jumps += 1;
      armed = false;
      lastJumpMs = elapsedMs;
      hasJumped = true;
      peakMagnitudes.push(sample.magnitude);
    }
    if (hasJumped && elapsedMs - lastJumpMs > tripGap) {
      trips += 1;
      lastJumpMs = elapsedMs;
    }
  }
  return {
    jumps,
    trips,
    durationSec: Math.floor(elapsedMs / 1000),
    peakMagnitudes,
  };
}

/** 由模量峰值估算平均转速（rpm）：峰值越高转速越高；无跳跃时为 0。 */
export function estimateRopeRpm(jumps: number, durationSec: number): number {
  if (!Number.isFinite(jumps) || jumps < 0 || durationSec <= 0) return 0;
  return Math.round((jumps / durationSec) * 60);
}

/** 演示兜底：按目标每分钟次数生成模拟模量序列，供无传感器环境验收。 */
export function simulateRopeSamples(input: {
  rpm: number;
  durationSec: number;
  sampleIntervalMs?: number;
}): RopeMotionSample[] {
  if (!Number.isFinite(input.rpm) || input.rpm <= 0)
    throw new Error("演示转速必须大于 0");
  if (!Number.isFinite(input.durationSec) || input.durationSec <= 0)
    throw new Error("演示时长必须大于 0");
  const step = input.sampleIntervalMs ?? 50;
  const total = Math.round((input.durationSec * 1000) / step);
  const samples: RopeMotionSample[] = [];
  const periodSamples = Math.max(1, Math.round(60000 / input.rpm / step));
  for (let index = 0; index < total; index += 1) {
    const phase = index % periodSamples;
    samples.push({
      magnitude: phase === 0 ? 2.2 : 1.0,
      dtMs: step,
    });
  }
  return samples;
}
