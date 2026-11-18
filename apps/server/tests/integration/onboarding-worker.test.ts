import { setTimeout as delay } from "node:timers/promises";
import type { WorkerConfig } from "@smart-sport/config/env";
import { Queue } from "bullmq";
import { Redis } from "ioredis";
import { afterAll, beforeAll, expect, it } from "vitest";
import { OnboardingProvisionWorker } from "../../../worker/dist/onboarding-provision-worker.js";
import { OutboxPublisherWorker } from "../../../worker/dist/outbox-publisher-worker.js";
import { outboxQueue } from "../../src/modules/foundation/outbox/index.js";
import { onboardingFixture } from "../helpers/onboarding.js";

let f: Awaited<ReturnType<typeof onboardingFixture>>;
let publisher: OutboxPublisherWorker | undefined;
let worker: OnboardingProvisionWorker | undefined;
let connection: Redis | undefined;
let queue: Queue | undefined;
beforeAll(async () => {
  f = await onboardingFixture();
}, 120000);
afterAll(async () => {
  await publisher?.beforeApplicationShutdown();
  await worker?.beforeApplicationShutdown();
  await queue?.close();
  connection?.disconnect();
  await f?.stop();
}, 30000);

it("API提交后真实publisher与worker执行学校全量迁移，队列只携带事件引用", async () => {
  const row = await f.submit(await f.prepared());
  const config = {
    ...f.config,
    WORKER_QUEUE_PREFIX: `onboarding-test-${Date.now()}`,
  } as unknown as WorkerConfig;
  worker = new OnboardingProvisionWorker(config, f.database);
  publisher = new OutboxPublisherWorker(config, f.database);
  await worker.start();
  await publisher.start();
  const deadline = Date.now() + 15000;
  while ((await f.detail(row.id)).status !== "administrator") {
    if (Date.now() > deadline) throw new Error("等待学校开通任务超时");
    await delay(50);
  }
  const ready = await f.detail(row.id);
  expect(ready.schoolId).toBe(row.schoolId);
  expect(ready.progress).toBe(100);
  expect(await f.schemaExists(row.schoolId)).toBe(true);
  connection = new Redis(f.config.REDIS_URL, { maxRetriesPerRequest: null });
  queue = new Queue(outboxQueue("onboarding.provision.requested"), {
    connection,
    prefix: config.WORKER_QUEUE_PREFIX,
  });
  const jobs = await queue.getJobs(["completed", "active", "waiting"]);
  expect(jobs).toHaveLength(1);
  expect(jobs[0]?.data).toEqual(await f.reference(row.id));
  expect(
    (
      await f.pool.query("SELECT topic FROM public.outbox_events WHERE id=$1", [
        (await f.reference(row.id)).eventId,
      ])
    ).rows[0]?.topic,
  ).toBe("onboarding.provision.requested");
  const r = await f.request(`/tasks/${row.taskId}`);
  expect(r.status).toBe(200);
  const result = (await r.json()) as {
    data: { status: string; progress: number };
  };
  expect(result.data.status).toBe("succeeded");
  expect(result.data.progress).toBe(100);
}, 30000);
