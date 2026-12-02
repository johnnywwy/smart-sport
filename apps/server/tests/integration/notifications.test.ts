import {
  notificationListSchema,
  notificationReadAllResultSchema,
  notificationSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { v7 } from "uuid";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import {
  NotificationsRepository,
  NotificationsService,
} from "../../src/modules/foundation/notifications/index.js";
import { roleManagementFixture } from "../helpers/role-management.js";

let f: Awaited<ReturnType<typeof roleManagementFixture>>;
let notifications: NotificationsService, repository: NotificationsRepository;
beforeAll(async () => {
  f = await roleManagementFixture();
  notifications = f.app.get(NotificationsService);
  repository = f.app.get(NotificationsRepository);
}, 120000);
afterAll(async () => {
  vi.restoreAllMocks();
  await f?.stop();
}, 30000);
beforeEach(async () => {
  await f.pool.query("DELETE FROM public.notifications");
  await f.pool.query("DELETE FROM public.email_messages");
  await f.pool.query("DELETE FROM public.outbox_events");
});

async function seed(input: {
  identityId?: string | null;
  client?: string;
  category?: string;
  title?: string;
  readAt?: Date | null;
  userId?: string;
}) {
  const id = v7();
  await f.pool.query(
    `INSERT INTO public.notifications(id,user_id,identity_id,client,category,title,content,link,read_at)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [
      id,
      input.userId ?? f.admin.userId,
      input.identityId === undefined ? f.admin.identityId : input.identityId,
      input.client ?? "admin",
      input.category ?? "task",
      input.title ?? "导入完成",
      `${input.title ?? "导入完成"}的内容`,
      "/m/base/students",
      input.readAt ?? null,
    ],
  );
  return id;
}

async function list(query = "", token = f.admin.token) {
  const response = await f.request(
    `/notifications${query}`,
    "GET",
    undefined,
    token,
  );
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  return successResponseSchema(notificationListSchema).parse(
    await response.json(),
  ).data;
}

async function read(id: string, token = f.admin.token) {
  const response = await f.request(
    `/notifications/${id}/read`,
    "POST",
    undefined,
    token,
  );
  expect(response.status).toBe(200);
  return successResponseSchema(notificationSchema).parse(await response.json())
    .data;
}

it("只读本人账号当前客户端可见的消息，未读数独立于分页筛选", async () => {
  await seed({ identityId: null });
  await seed({});
  await seed({ client: "mobile" });
  const other = await f.seed("company", "company-super-admin");
  const hidden = await seed({
    userId: other.userId,
    identityId: other.identityId,
  });

  const all = await list();
  expect(all.total).toBe(2);
  expect(all.unreadCount).toBe(2);
  expect(all.pageSize).toBe(20);
  const unread = await list("?unread=true&pageSize=1");
  expect(unread.items).toHaveLength(1);
  expect(unread.total).toBe(2);
  expect(unread.unreadCount).toBe(2);
  await seed({ readAt: new Date() });
  expect((await list()).unreadCount).toBe(2);

  const denied = await f.request(`/notifications/${hidden}/read`, "POST");
  expect(denied.status).toBe(404);
});

it("标记已读幂等，不重复递增版本；一键已读返回实际条数", async () => {
  const id = await seed({});
  await seed({});
  const first = await read(id);
  expect(first.readAt).not.toBeNull();
  const again = await read(id);
  expect(again.readAt).toBe(first.readAt);

  const response = await f.request("/notifications/read-all", "POST");
  expect(response.status).toBe(200);
  const result = successResponseSchema(notificationReadAllResultSchema).parse(
    await response.json(),
  ).data;
  expect(result.updated).toBe(1);
  expect((await list()).unreadCount).toBe(0);

  const second = await f.request("/notifications/read-all", "POST");
  expect(
    successResponseSchema(notificationReadAllResultSchema).parse(
      await second.json(),
    ).data.updated,
  ).toBe(0);
});

it("邮件与消息在同一事务登记并只写一次投递事件，去重键阻止重复登记", async () => {
  const row = await repository.transaction((tx) =>
    notifications.email(tx, {
      userId: f.admin.userId,
      identityId: f.admin.identityId,
      schoolId: null,
      toEmail: "admin@example.com",
      subject: "服务即将到期",
      body: "请及时续费",
      dedupeKey: "subscription.expiring.90",
      actorId: f.admin.identityId,
    }),
  );
  expect(row?.status).toBe("queued");
  const events = await f.pool.query(
    "SELECT id,payload FROM public.outbox_events WHERE topic='message.email.requested'",
  );
  expect(events.rowCount).toBe(1);
  expect(events.rows[0].payload.recordId).toBe(row?.id);

  const duplicate = await repository.transaction((tx) =>
    notifications.email(tx, {
      userId: f.admin.userId,
      identityId: f.admin.identityId,
      schoolId: null,
      toEmail: "admin@example.com",
      subject: "服务即将到期",
      body: "请及时续费",
      dedupeKey: "subscription.expiring.90",
      actorId: f.admin.identityId,
    }),
  );
  expect(duplicate).toBeUndefined();
  expect(
    (await f.pool.query("SELECT id FROM public.outbox_events")).rowCount,
  ).toBe(1);
});
