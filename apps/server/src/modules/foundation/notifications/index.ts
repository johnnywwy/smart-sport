export { NotificationsController } from "./notifications.controller.js";
export {
  type EmailMessageRow,
  EmailMessagesDao,
  type NotificationRow,
  NotificationsRepository,
  type NotificationTransaction,
} from "./notifications.repository.js";
export { NotificationsService } from "./notifications.service.js";

import type { DataSourceRegistry } from "../../../database/registry.js";
import { createOutboxServices } from "../outbox/index.js";
import { NotificationsRepository } from "./notifications.repository.js";
import { NotificationsService } from "./notifications.service.js";

/** 非HTTP worker的装配入口：只提供业务事务内登记能力，不持有身份缓存。 */
export function createNotificationsServices(sources: DataSourceRegistry) {
  const db = sources.get().db;
  return new NotificationsService(
    new NotificationsRepository(db),
    undefined,
    createOutboxServices(sources).writer,
  );
}
