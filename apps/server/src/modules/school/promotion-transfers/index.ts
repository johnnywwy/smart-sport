import type { DataSourceRegistry } from "../../../database/registry.js";
import { NotificationsRepository } from "../../foundation/notifications/index.js";
import { PromotionTimeoutService } from "./promotion-timeout.service.js";
import { PromotionTransfersRepository } from "./promotion-transfers.repository.js";

export { PromotionTimeoutService } from "./promotion-timeout.service.js";
export { PromotionTransfersController } from "./promotion-transfers.controller.js";
export { PromotionTransfersRepository } from "./promotion-transfers.repository.js";
export { PromotionTransfersService } from "./promotion-transfers.service.js";

/** worker 只装配超时回收所需的最小依赖，不加载身份或 HTTP 应用。 */
export function createPromotionTimeoutService(sources: DataSourceRegistry) {
  const db = sources.get().db;
  return new PromotionTimeoutService(
    new PromotionTransfersRepository(sources),
    new NotificationsRepository(db),
  );
}
