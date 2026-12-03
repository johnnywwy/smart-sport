import { Inject, Injectable } from "@nestjs/common";
import {
  onboardingSchoolSchema,
  onboardingServiceSchema,
} from "@smart-sport/contracts";
import { ApiException } from "../../../api-response.js";
import { NotificationsService } from "../../foundation/notifications/index.js";
import { OutboxService } from "../../foundation/outbox/index.js";
import {
  type IdentityContext,
  IdentityContextService,
} from "../identity-context/index.js";
import {
  OnboardingRepository,
  type OnboardingTransaction,
} from "./onboarding.repository.js";
import { OnboardingService } from "./onboarding.service.js";

@Injectable()
export class OnboardingCompletionService {
  constructor(
    @Inject(OnboardingRepository)
    private readonly repository: OnboardingRepository,
    @Inject(OnboardingService) private readonly drafts: OnboardingService,
    @Inject(NotificationsService)
    private readonly notifications: NotificationsService,
    @Inject(OutboxService) private readonly events: OutboxService,
    @Inject(IdentityContextService)
    private readonly contexts: IdentityContextService,
  ) {}
  /** 第⑥步完成：可选导入之后再落开通完成记录，写审计、可靠完成事件并通知销售。 */
  async complete(
    actor: IdentityContext,
    id: string,
    version: number,
    traceId: string,
  ) {
    const result = await this.repository.transaction(async (tx) => {
      actor = await this.drafts.authorize(
        tx,
        actor,
        "platform:onboarding:create",
      );
      const row = await this.repository.find(tx, actor, id.toLowerCase(), true);
      if (!row) throw new ApiException(90004);
      if (row.version !== version) throw new ApiException(90002);
      if (row.status === "completed")
        return this.drafts.response(tx, actor, row);
      if (row.status !== "import")
        throw new ApiException(90001, {
          fields: {
            step: ["请先完成学校库开通并创建首个学校管理员，再结束向导"],
          },
        });
      if (
        !row.schoolId ||
        !(await this.repository.activeSchool(tx, row.schoolId)) ||
        !(await this.repository.activeTenant(tx, row.schoolId))
      )
        throw new ApiException(90004);
      const saved = await this.repository.save(
        tx,
        row,
        { status: "completed", step: 6 },
        actor.identityId,
      );
      const eventId = await this.events.append(
        tx,
        {
          topic: "onboarding.completed",
          schoolId: row.schoolId,
          payload: { recordId: row.id, version: saved.version },
        },
        actor.identityId,
      );
      const school = onboardingSchoolSchema.safeParse(row.school);
      await this.notifySales(
        tx,
        actor,
        {
          schoolName: school.success ? school.data.name : null,
          service: row.service,
        },
        saved.version,
      );
      await this.repository.audit(tx, {
        userId: actor.userId,
        identityId: actor.identityId,
        orgId: actor.orgId,
        schoolId: row.schoolId,
        action: "onboarding.completed",
        targetType: "onboarding",
        targetId: row.id,
        traceId,
        changes: {
          status: ["import", "completed"],
          eventId,
          version: saved.version,
        },
        createdAt: new Date(),
      });
      return this.drafts.response(tx, actor, saved);
    });
    await this.contexts.invalidate();
    return result;
  }

  /** 通知负责销售开通已结束；销售已停用或未填写时静默跳过。 */
  private async notifySales(
    tx: OnboardingTransaction,
    actor: IdentityContext,
    row: { schoolName: string | null; service: unknown },
    version: number,
  ) {
    const service = onboardingServiceSchema.safeParse(row.service);
    const salesIdentityId = service.success
      ? service.data.salesIdentityId
      : null;
    if (!salesIdentityId) return;
    const sales = await this.repository.identityUserId(tx, salesIdentityId);
    if (!sales) return;
    await this.notifications.emit(tx, actor.identityId, {
      userId: sales.id,
      identityId: salesIdentityId,
      client: "admin",
      category: "system",
      title: `学校开通完成：${row.schoolName ?? ""}`.trim(),
      content: `${row.schoolName ?? "学校"}已完成开通向导（版本 ${version}）。`,
      link: null,
    });
  }
}
