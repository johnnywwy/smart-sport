import type { DatabaseConfig, WorkerConfig } from "@smart-sport/config/env";
import { createLoggerOptions } from "@smart-sport/config/logger";
import {
  type DataSourceRegistry,
  EmailMessagesDao,
  type OutboxEvent,
  type OutboxTransaction,
} from "@smart-sport/server";
import { createTransport, type Transporter } from "nodemailer";
import { pino } from "pino";
import { OutboxConsumerWorker } from "./outbox-consumer-worker.js";

/**
 * 邮件第二通道消费者：请求线程只登记待发件与投递事件，这里才真正发信。
 * 未配置 SMTP 时把消息标记为 `mail_not_configured` 并保留安全告警，
 * 不阻塞其他事件，也不把收件地址写进日志。
 */
export class EmailDeliveryWorker {
  private readonly dao = new EmailMessagesDao();
  private readonly consumer: OutboxConsumerWorker;
  private readonly logger: ReturnType<typeof pino>;
  private readonly mail: MailTransport | undefined;

  constructor(
    config: WorkerConfig,
    database: DatabaseConfig,
    sharedSources?: DataSourceRegistry,
  ) {
    this.logger = pino(
      createLoggerOptions(
        config.NODE_ENV,
        "email-delivery",
        Boolean(process.stdout.isTTY),
      ),
    );
    this.mail = transportFor(config);
    this.consumer = new OutboxConsumerWorker(
      config,
      database,
      {
        topic: "message.email.requested",
        consumer: "message.email",
        targetDatasource: "default",
        effect: (tx, event) => this.deliver(tx, event),
      },
      sharedSources,
    );
  }

  start() {
    return this.consumer.start();
  }

  beforeApplicationShutdown() {
    return this.consumer.beforeApplicationShutdown();
  }

  private async deliver(tx: OutboxTransaction, event: OutboxEvent) {
    const id = event.payload.recordId;
    const row = await this.dao.lock(tx, id);
    if (!row || row.status !== "queued") return { skipped: true };
    if (!this.mail) {
      await this.dao.markNotConfigured(tx, row);
      this.logger.error(
        { alert: "mail_not_configured", messageId: id },
        "邮件通道未配置，待发件已标记失败，请补齐 MAIL_ 环境变量",
      );
      return { skipped: true };
    }
    await this.mail.transporter.sendMail({
      from: this.mail.from,
      to: row.toEmail,
      subject: row.subject,
      text: row.body,
    });
    await this.dao.markSent(tx, row);
    return { sent: true };
  }
}

type MailTransport = { transporter: Transporter; from: string };

function transportFor(config: WorkerConfig): MailTransport | undefined {
  if (!config.MAIL_HOST || !config.MAIL_FROM) return undefined;
  const auth =
    config.MAIL_USER && config.MAIL_PASSWORD
      ? { user: config.MAIL_USER, pass: config.MAIL_PASSWORD }
      : undefined;
  return {
    transporter: createTransport({
      host: config.MAIL_HOST,
      port: config.MAIL_PORT ?? 587,
      secure: config.MAIL_SECURE ?? false,
      auth,
    }),
    from: config.MAIL_FROM,
  };
}
