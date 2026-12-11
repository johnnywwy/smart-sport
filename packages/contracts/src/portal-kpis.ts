import { z } from "zod";
import { moduleCodeSchema } from "./modules.js";

/**
 * 工作台指标（spec 13 §2 / T-155）：一次返回当前身份在当前模块的全部指标。
 * 只返回当前值与跳转目标；与上周变化、近 30 天趋势没有真实来源时不返回，
 * 前端不得编造。无对应数据权限的指标由服务端收口为 0 或不返回，不泄露范围外数量。
 */
export const portalKpiQuerySchema = z.strictObject({
  module: moduleCodeSchema,
});

export const portalKpiSchema = z.strictObject({
  /** 指标稳定键，前端据此选择跳转，不依赖展示文案。 */
  key: z.string().min(1),
  /** 展示名称，由服务端按身份与模块决定。 */
  label: z.string().min(1),
  /** 当前值；不适用或无数据权限收口时为 0（仍是真实口径下的计数）。 */
  value: z.int().nonnegative(),
  /** 与上周相比的变化；无真实来源时省略。 */
  changeVsLastWeek: z.int().optional(),
  /** 近 30 天迷你趋势；无真实来源时省略。 */
  trend30d: z.array(z.int().nonnegative()).max(30).optional(),
  /** 点击跳转的模块内路径；无对应列表时省略，不生成无效按钮。 */
  href: z.string().startsWith("/m/").optional(),
});

export const portalKpisSchema = z.strictObject({
  module: moduleCodeSchema,
  items: z.array(portalKpiSchema),
});

export type PortalKpiQuery = z.infer<typeof portalKpiQuerySchema>;
export type PortalKpi = z.infer<typeof portalKpiSchema>;
export type PortalKpis = z.infer<typeof portalKpisSchema>;
