import { Inject, Injectable } from "@nestjs/common";
import {
  onboardingProfileSchema,
  onboardingSchoolSchema,
  onboardingServiceSchema,
} from "@smart-sport/contracts";
import { ApiException } from "../../../api-response.js";
import { OutboxService } from "../../foundation/outbox/index.js";
import { TasksService } from "../../foundation/tasks/index.js";
import type { IdentityContext } from "../identity-context/index.js";
import { OrganizationsService } from "../organizations/index.js";
import { SchoolProfilesService } from "../school-profiles/index.js";
import {
  SubscriptionLifecycleService,
  SubscriptionRequestsService,
} from "../subscription/index.js";
import { OnboardingRepository } from "./onboarding.repository.js";
import { OnboardingService } from "./onboarding.service.js";

@Injectable()
export class OnboardingSubmissionService {
  constructor(
    @Inject(OnboardingRepository)
    private readonly repository: OnboardingRepository,
    @Inject(OnboardingService) private readonly drafts: OnboardingService,
    @Inject(OrganizationsService)
    private readonly organizations: OrganizationsService,
    @Inject(SchoolProfilesService)
    private readonly profiles: SchoolProfilesService,
    @Inject(SubscriptionLifecycleService)
    private readonly subscriptions: SubscriptionLifecycleService,
    @Inject(SubscriptionRequestsService)
    private readonly subscriptionRequests: SubscriptionRequestsService,
    @Inject(TasksService) private readonly tasks: TasksService,
    @Inject(OutboxService) private readonly events: OutboxService,
  ) {}

  /** 试用提交与失败重试共用数据库事务，重试绝不重建学校或重置服务期。 */
  submit(
    actor: IdentityContext,
    id: string,
    version: number,
    traceId: string,
    retry = false,
  ) {
    return this.repository.transaction(async (tx) => {
      actor = await this.drafts.authorize(
        tx,
        actor,
        retry ? "platform:onboarding:update" : "platform:onboarding:create",
      );
      const row = await this.repository.find(tx, actor, id.toLowerCase(), true);
      if (!row) throw new ApiException(90004);
      if (row.version !== version) throw new ApiException(90002);
      if (row.status !== (retry ? "provision_failed" : "draft")) {
        throw new ApiException(90001, {
          fields: {
            _request: [retry ? "当前开通任务不可重试" : "当前草稿不能再次提交"],
          },
        });
      }
      const school = onboardingSchoolSchema.safeParse(row.school);
      const profile = onboardingProfileSchema.safeParse(row.profile);
      const service = onboardingServiceSchema.safeParse(row.service);
      if (!school.success || !profile.success || !service.success)
        throw new ApiException(90001, {
          fields: { step: ["请先完成前三步资料"] },
        });
      if (!(await this.repository.region(tx, school.data.regionCode)))
        throw new ApiException(90001, {
          fields: { regionCode: ["区划不存在或已停用"] },
        });
      if (
        service.data.salesIdentityId &&
        !(await this.repository.sales(
          tx,
          service.data.salesIdentityId,
          actor.orgId,
        ))
      )
        throw new ApiException(90004);
      const isContract = !retry && service.data.mode === "contract";
      let schoolId = row.schoolId;
      if (retry) {
        if (!schoolId || !(await this.repository.activeSchool(tx, schoolId)))
          throw new ApiException(90004);
      } else if (schoolId && isContract) {
        // 驳回后重提：复用已创建学校，不重复建校，也不被自身标识码拦截。
        if (!(await this.repository.activeSchool(tx, schoolId)))
          throw new ApiException(90004);
      } else {
        if (
          await this.repository.duplicateCode(
            tx,
            school.data.schoolCode,
            schoolId,
          )
        )
          throw new ApiException(12005);
        const created = await this.organizations.initializeSchool(
          tx,
          school.data,
          actor,
          traceId,
        );
        schoolId = created.id;
        await this.profiles.initialize(
          tx,
          schoolId,
          {
            ...profile.data,
            schoolCode: school.data.schoolCode,
            address: null,
            contactName: null,
            counterpartSchoolId: null,
            contactPhone: null,
          },
          actor.identityId,
        );
        if (!isContract)
          await this.subscriptions.initialize(
            tx,
            { schoolId, salesIdentityId: service.data.salesIdentityId },
            actor.identityId,
          );
      }
      if (isContract && service.data.mode === "contract") {
        const subscriptionRequest =
          await this.subscriptionRequests.createOnboardingOpenRequest(
            tx,
            actor,
            schoolId,
            {
              contractNo: service.data.contractNo,
              serviceStart: service.data.serviceStart,
              serviceEnd: service.data.serviceEnd,
              salesIdentityId: service.data.salesIdentityId,
            },
            row.id,
            { traceId, ip: "", userAgent: "" },
          );
        const updated = await this.repository.save(
          tx,
          row,
          { schoolId, status: "review", step: 3, reviewError: null },
          actor.identityId,
        );
        await this.repository.audit(tx, {
          userId: actor.userId,
          identityId: actor.identityId,
          orgId: actor.orgId,
          schoolId,
          action: "onboarding.contract_submit",
          targetType: "onboarding",
          targetId: row.id,
          traceId,
          changes: {
            status: [row.status, updated.status],
            subscriptionRequestId: subscriptionRequest.id,
            version: updated.version,
          },
          createdAt: new Date(),
        });
        return this.drafts.response(tx, actor, updated);
      }
      const task = await this.tasks.create(
        actor,
        { type: "provision", schoolId, summary: { total: 1 } },
        tx,
      );
      const eventId = await this.events.append(
        tx,
        {
          topic: "onboarding.provision.requested",
          schoolId,
          payload: { recordId: row.id, version: row.version + 1 },
        },
        actor.identityId,
      );
      const updated = await this.repository.save(
        tx,
        row,
        {
          schoolId,
          taskId: task.id,
          provisionEventId: eventId,
          status: "queued",
          step: 4,
          reviewError: null,
        },
        actor.identityId,
      );
      await this.repository.audit(tx, {
        userId: actor.userId,
        identityId: actor.identityId,
        orgId: actor.orgId,
        schoolId,
        action: retry ? "onboarding.provision.retry" : "onboarding.submit",
        targetType: "onboarding",
        targetId: row.id,
        traceId,
        changes: {
          status: [row.status, updated.status],
          taskId: task.id,
          version: updated.version,
        },
        createdAt: new Date(),
      });
      return this.drafts.response(tx, actor, updated);
    });
  }
}
