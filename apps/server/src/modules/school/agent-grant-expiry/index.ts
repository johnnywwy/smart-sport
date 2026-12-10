import type { DataSourceRegistry } from "../../../database/registry.js";
import { createNotificationsServices } from "../../foundation/notifications/index.js";
import {
  NumbersRepository,
  NumbersService,
} from "../../foundation/numbers/index.js";
import { TodosRepository, TodosService } from "../../foundation/todos/index.js";
import { AgentGrantsRepository } from "../agent-grants/index.js";
import { AgentGrantExpiryRepository } from "./agent-grant-expiry.repository.js";
import { AgentGrantExpiryService } from "./agent-grant-expiry.service.js";

export { AgentGrantExpiryRepository } from "./agent-grant-expiry.repository.js";
export { AgentGrantExpiryService } from "./agent-grant-expiry.service.js";

/** 非 HTTP worker 的装配入口：只装配到期扫描服务，不加载当前身份缓存。 */
export function createAgentGrantExpiryService(sources: DataSourceRegistry) {
  const db = sources.get().db;
  const numbers = new NumbersService(new NumbersRepository(db));
  const service = new AgentGrantExpiryService(
    new AgentGrantExpiryRepository(db),
    new AgentGrantsRepository(db),
    new TodosService(
      new TodosRepository(db),
      undefined as never,
      numbers,
      createNotificationsServices(sources),
    ),
    numbers,
  );
  service.onModuleInit();
  return service;
}
