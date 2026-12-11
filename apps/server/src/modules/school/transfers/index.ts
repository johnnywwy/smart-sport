import type { DataSourceRegistry } from "../../../database/registry.js";
import { NotificationsRepository } from "../../foundation/notifications/index.js";
import { TransferTimeoutService } from "./transfer-timeout.service.js";
import { TransfersRepository } from "./transfers.repository.js";

export { TransferTimeoutService } from "./transfer-timeout.service.js";
export { TransfersController } from "./transfers.controller.js";
export { TransfersRepository } from "./transfers.repository.js";
export { TransfersService } from "./transfers.service.js";

/** worker 只装配超时回收所需的最小依赖，不加载身份或 HTTP 应用。 */
export function createTransferTimeoutService(sources: DataSourceRegistry) {
  const db = sources.get().db;
  return new TransferTimeoutService(
    new TransfersRepository(sources),
    new NotificationsRepository(db),
  );
}
