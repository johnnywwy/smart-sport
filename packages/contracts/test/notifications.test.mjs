import assert from "node:assert/strict";
import { test } from "node:test";
import {
  notificationListQuerySchema,
  notificationListSchema,
  notificationSchema,
} from "../dist/index.js";

const id = "0193a000-0000-7000-8000-000000000001";
const notification = {
  id,
  category: "task",
  title: "导入完成",
  content: "本批导入 12 条，跳过 1 条",
  link: "/m/base/students",
  readAt: null,
  createdAt: "2026-12-03T01:00:00.000+08:00",
};

test("消息列表默认分页，只接受布尔未读筛选", () => {
  assert.deepEqual(notificationListQuerySchema.parse({}), {
    page: 1,
    pageSize: 20,
  });
  assert.equal(
    notificationListQuerySchema.parse({ unread: "true" }).unread,
    true,
  );
  assert.equal(
    notificationListQuerySchema.parse({ unread: true }).unread,
    true,
  );
  for (const input of [
    { unread: false },
    { unread: "false" },
    { category: "task" },
    { identityId: id },
    { pageSize: 101 },
  ])
    assert.equal(notificationListQuerySchema.safeParse(input).success, false);
});

test("消息主体固定字段，未读数不受分页筛选影响", () => {
  assert.deepEqual(notificationSchema.parse(notification), notification);
  assert.equal(
    notificationSchema.safeParse({ ...notification, userId: id }).success,
    false,
  );
  assert.equal(
    notificationSchema.safeParse({ ...notification, category: "ad" }).success,
    false,
  );
  const list = notificationListSchema.parse({
    items: [notification],
    total: 3,
    page: 1,
    pageSize: 20,
    unreadCount: 3,
  });
  assert.equal(list.unreadCount, 3);
});
