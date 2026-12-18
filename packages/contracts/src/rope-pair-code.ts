import { z } from "zod";

/** 6 位数字配对/邀请码：投屏码与 PK 邀请码共用，避免 rope-screen 与 rope-pk 循环依赖。 */
export const ropePairCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, "配对码应为 6 位数字");
export type RopePairCode = z.infer<typeof ropePairCodeSchema>;
