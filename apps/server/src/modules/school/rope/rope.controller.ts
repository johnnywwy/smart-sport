import type { IncomingMessage } from "node:http";
import type { MessageEvent } from "@nestjs/common";
import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Patch,
  Post,
  Req,
  Sse,
  SseSignal,
} from "@nestjs/common";
import {
  type AutoRopeLease,
  autoRopeLeaseSchema,
  type ClaimPersonalRope,
  type CreateRopeBox,
  type CreateRopeDevice,
  type CreateRopeLease,
  type CreateRopeSession,
  claimPersonalRopeSchema,
  createRopeBoxSchema,
  createRopeDeviceSchema,
  createRopeLeaseSchema,
  createRopeSessionSchema,
  type DockRopeDevice,
  deleteRopeDeviceSchema,
  dockRopeDeviceSchema,
  type PersonalBindRopeDevice,
  personalBindRopeDeviceSchema,
  type ReleaseRopeLease,
  type RopeBoxListQuery,
  type RopeControl,
  type RopeSessionListQuery,
  type RopeTelemetry,
  releaseRopeLeaseSchema,
  ropeAttendanceListSchema,
  ropeAttendanceMutationResultSchema,
  ropeBoxListQuerySchema,
  ropeBoxListSchema,
  ropeBoxMutationResultSchema,
  ropeBoxSchema,
  ropeControlResultSchema,
  ropeControlSchema,
  ropeDeviceListQuerySchema,
  ropeDeviceListSchema,
  ropeDeviceMutationResultSchema,
  ropeDeviceSchema,
  ropeLeaseMutationResultSchema,
  ropeLeaseParamsSchema,
  ropeLeaseSchema,
  ropeOverviewSchema,
  ropeParamsSchema,
  ropeRecordListQuerySchema,
  ropeRecordListSchema,
  ropeRecordSchema,
  ropeSchoolParamsSchema,
  ropeSessionListQuerySchema,
  ropeSessionListSchema,
  ropeSessionMutationResultSchema,
  ropeSessionParamsSchema,
  ropeSessionSchema,
  ropeTelemetrySchema,
  type SubmitRopeAttendance,
  submitRopeAttendanceSchema,
  successResponseSchema,
  type UnbindRopeDevice,
  type UpdateRopeBox,
  type UpdateRopeDevice,
  type UpdateRopeSession,
  unbindRopeDeviceSchema,
  updateRopeBoxSchema,
  updateRopeDeviceSchema,
  updateRopeSessionSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { concat, Observable } from "rxjs";
import {
  RequireAnyPermissions,
  RequirePermissions,
} from "../../../core/permission.guard.js";
import { SchoolScoped } from "../../../core/school-scoped.js";
import { Idempotent } from "../../../idempotency.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { RopeService } from "./rope.service.js";
import { RopeMutationsService } from "./rope-mutations.service.js";
import { RopeSessionService } from "./rope-session.service.js";

const idem =
  (prefix: string) =>
  (context: {
    switchToHttp: () => {
      getRequest: () => {
        auth: { identityId: string };
        params: { schoolId: string; id?: string };
      };
    };
  }) => {
    const r = context.switchToHttp().getRequest();
    return `${prefix}:${r.auth.identityId}:${r.params.schoolId.toLowerCase()}:${r.params.id?.toLowerCase() ?? "new"}`;
  };

const sessionIdem =
  (prefix: string) =>
  (context: {
    switchToHttp: () => {
      getRequest: () => {
        auth: { identityId: string };
        params: { schoolId: string; sessionId?: string; id?: string };
      };
    };
  }) => {
    const r = context.switchToHttp().getRequest();
    const target = (r.params.sessionId ?? r.params.id ?? "new").toLowerCase();
    return `${prefix}:${r.auth.identityId}:${r.params.schoolId.toLowerCase()}:${target}`;
  };

@Controller("api/v1/schools/:schoolId/rope")
@SchoolScoped()
export class RopeController {
  constructor(
    @Inject(RopeService) private readonly service: RopeService,
    @Inject(RopeMutationsService)
    private readonly mutations: RopeMutationsService,
    @Inject(RopeSessionService)
    private readonly sessions: RopeSessionService,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}
  private actor() {
    return this.cls.get<IdentityContext>("identityContext");
  }
  private meta(req: IncomingMessage) {
    return {
      traceId: this.cls.getId(),
      ip: req.socket.remoteAddress ?? "unknown",
      userAgent: req.headers["user-agent"] ?? "",
    };
  }

  @Get("overview")
  @RequireAnyPermissions(
    "rope:device:view",
    "rope:session:view",
    "rope:competition:view",
  )
  @ApiZodResponse(
    200,
    successResponseSchema(ropeOverviewSchema),
    "跳绳数据看板",
  )
  overview(
    @ZodRequest("params", ropeSchoolParamsSchema) p: { schoolId: string },
  ) {
    return this.service.overview(p.schoolId, this.actor());
  }

  @Get("boxes")
  @RequirePermissions("rope:device:view")
  @ApiZodResponse(200, successResponseSchema(ropeBoxListSchema), "充电箱列表")
  boxList(
    @ZodRequest("params", ropeSchoolParamsSchema) p: { schoolId: string },
    @ZodRequest("query", ropeBoxListQuerySchema) q: RopeBoxListQuery,
  ) {
    return this.service.boxList(p.schoolId, q, this.actor());
  }
  @Get("boxes/:id")
  @RequirePermissions("rope:device:view")
  @ApiZodResponse(200, successResponseSchema(ropeBoxSchema), "充电箱详情")
  boxRead(
    @ZodRequest("params", ropeParamsSchema) p: { schoolId: string; id: string },
  ) {
    return this.service.boxRead(p.schoolId, p.id, this.actor());
  }
  @Post("boxes")
  @HttpCode(201)
  @RequirePermissions("rope:device:create")
  @Idempotent("rope.box.create", idem("rope.box.create"))
  @ApiZodResponse(
    201,
    successResponseSchema(ropeBoxMutationResultSchema),
    "新建充电箱",
  )
  boxCreate(
    @ZodRequest("params", ropeSchoolParamsSchema) p: { schoolId: string },
    @ZodRequest("body", createRopeBoxSchema) input: CreateRopeBox,
    @Req() req: IncomingMessage,
  ) {
    return this.mutations.createBox(
      p.schoolId,
      input,
      this.actor(),
      this.meta(req),
    );
  }
  @Patch("boxes/:id")
  @RequirePermissions("rope:device:update")
  @Idempotent("rope.box.update", idem("rope.box.update"))
  @ApiZodResponse(
    200,
    successResponseSchema(ropeBoxMutationResultSchema),
    "修改充电箱",
  )
  boxUpdate(
    @ZodRequest("params", ropeParamsSchema) p: { schoolId: string; id: string },
    @ZodRequest("body", updateRopeBoxSchema) input: UpdateRopeBox,
    @Req() req: IncomingMessage,
  ) {
    return this.mutations.updateBox(
      p.schoolId,
      p.id,
      input,
      this.actor(),
      this.meta(req),
    );
  }

  @Get("devices")
  @RequirePermissions("rope:device:view")
  @ApiZodResponse(
    200,
    successResponseSchema(ropeDeviceListSchema),
    "跳绳设备列表",
  )
  deviceList(
    @ZodRequest("params", ropeSchoolParamsSchema) p: { schoolId: string },
    @ZodRequest("query", ropeDeviceListQuerySchema) q: Parameters<
      RopeService["deviceList"]
    >[1],
  ) {
    return this.service.deviceList(p.schoolId, q, this.actor());
  }
  @Get("devices/:id")
  @RequirePermissions("rope:device:view")
  @ApiZodResponse(200, successResponseSchema(ropeDeviceSchema), "跳绳设备详情")
  deviceRead(
    @ZodRequest("params", ropeParamsSchema) p: { schoolId: string; id: string },
  ) {
    return this.service.deviceRead(p.schoolId, p.id, this.actor());
  }
  @Post("devices")
  @HttpCode(201)
  @RequirePermissions("rope:device:create")
  @Idempotent("rope.device.create", idem("rope.device.create"))
  @ApiZodResponse(
    201,
    successResponseSchema(ropeDeviceMutationResultSchema),
    "新建跳绳设备",
  )
  deviceCreate(
    @ZodRequest("params", ropeSchoolParamsSchema) p: { schoolId: string },
    @ZodRequest("body", createRopeDeviceSchema) input: CreateRopeDevice,
    @Req() req: IncomingMessage,
  ) {
    return this.mutations.createDevice(
      p.schoolId,
      input,
      this.actor(),
      this.meta(req),
    );
  }
  @Patch("devices/:id")
  @RequirePermissions("rope:device:update")
  @Idempotent("rope.device.update", idem("rope.device.update"))
  @ApiZodResponse(
    200,
    successResponseSchema(ropeDeviceMutationResultSchema),
    "修改跳绳设备",
  )
  deviceUpdate(
    @ZodRequest("params", ropeParamsSchema) p: { schoolId: string; id: string },
    @ZodRequest("body", updateRopeDeviceSchema) input: UpdateRopeDevice,
    @Req() req: IncomingMessage,
  ) {
    return this.mutations.updateDevice(
      p.schoolId,
      p.id,
      input,
      this.actor(),
      this.meta(req),
    );
  }
  @Delete("devices/:id")
  @RequirePermissions("rope:device:delete")
  @ApiZodResponse(
    200,
    successResponseSchema(ropeDeviceMutationResultSchema),
    "删除跳绳设备",
  )
  deviceDelete(
    @ZodRequest("params", ropeParamsSchema) p: { schoolId: string; id: string },
    @ZodRequest("body", deleteRopeDeviceSchema) input: { version: number },
    @Req() req: IncomingMessage,
  ) {
    return this.mutations.deleteDevice(
      p.schoolId,
      p.id,
      input,
      this.actor(),
      this.meta(req),
    );
  }

  @Post("devices/claim-personal")
  @HttpCode(200)
  @RequirePermissions("rope:device:bind")
  @Idempotent("rope.device.claim-personal", idem("rope.device.claim-personal"))
  @ApiZodResponse(
    200,
    successResponseSchema(ropeDeviceMutationResultSchema),
    "认领并绑定个人跳绳",
  )
  claimPersonal(
    @ZodRequest("params", ropeSchoolParamsSchema) p: { schoolId: string },
    @ZodRequest("body", claimPersonalRopeSchema) body: ClaimPersonalRope,
    @Req() req: IncomingMessage,
  ) {
    return this.mutations.claimPersonal(
      p.schoolId,
      body,
      this.actor(),
      this.meta(req),
    );
  }

  @Post("devices/:id/personal-bind")
  @HttpCode(200)
  @RequirePermissions("rope:device:bind")
  @Idempotent("rope.device.personal-bind", idem("rope.device.personal-bind"))
  @ApiZodResponse(
    200,
    successResponseSchema(ropeDeviceMutationResultSchema),
    "个人绑定",
  )
  personalBind(
    @ZodRequest("params", ropeParamsSchema) p: { schoolId: string; id: string },
    @ZodRequest("body", personalBindRopeDeviceSchema)
    input: PersonalBindRopeDevice,
    @Req() req: IncomingMessage,
  ) {
    return this.mutations.personalBind(
      p.schoolId,
      p.id,
      input,
      this.actor(),
      this.meta(req),
    );
  }
  @Delete("devices/:id/personal-bind")
  @RequirePermissions("rope:device:bind")
  @ApiZodResponse(
    200,
    successResponseSchema(ropeDeviceMutationResultSchema),
    "个人解绑",
  )
  unbind(
    @ZodRequest("params", ropeParamsSchema) p: { schoolId: string; id: string },
    @ZodRequest("body", unbindRopeDeviceSchema) input: UnbindRopeDevice,
    @Req() req: IncomingMessage,
  ) {
    return this.mutations.unbind(
      p.schoolId,
      p.id,
      input,
      this.actor(),
      this.meta(req),
    );
  }
  @Post("devices/:id/dock")
  @HttpCode(200)
  @RequirePermissions("rope:device:bind")
  @Idempotent("rope.device.dock", idem("rope.device.dock"))
  @ApiZodResponse(
    200,
    successResponseSchema(ropeDeviceMutationResultSchema),
    "模拟回箱",
  )
  dock(
    @ZodRequest("params", ropeParamsSchema) p: { schoolId: string; id: string },
    @ZodRequest("body", dockRopeDeviceSchema) input: DockRopeDevice,
    @Req() req: IncomingMessage,
  ) {
    return this.mutations.dock(
      p.schoolId,
      p.id,
      input,
      this.actor(),
      this.meta(req),
    );
  }

  @Post("sessions/:sessionId/leases")
  @HttpCode(201)
  @RequireAnyPermissions("rope:device:bind", "rope:session:control")
  @Idempotent("rope.lease.create", idem("rope.lease.create"))
  @ApiZodResponse(201, successResponseSchema(ropeLeaseSchema), "动态领绳")
  leaseCreate(
    @ZodRequest("params", ropeSessionParamsSchema) p: {
      schoolId: string;
      sessionId: string;
    },
    @ZodRequest("body", createRopeLeaseSchema) input: CreateRopeLease,
    @Req() req: IncomingMessage,
  ) {
    return this.mutations.createLease(
      p.schoolId,
      p.sessionId,
      input,
      this.actor(),
      this.meta(req),
    );
  }
  @Post("sessions/:sessionId/leases/auto")
  @HttpCode(201)
  @RequireAnyPermissions("rope:device:bind", "rope:session:control")
  @Idempotent("rope.lease.auto", idem("rope.lease.auto"))
  @ApiZodResponse(201, successResponseSchema(ropeLeaseSchema), "按箱自动配对")
  leaseAuto(
    @ZodRequest("params", ropeSessionParamsSchema) p: {
      schoolId: string;
      sessionId: string;
    },
    @ZodRequest("body", autoRopeLeaseSchema) input: AutoRopeLease,
    @Req() req: IncomingMessage,
  ) {
    return this.mutations.autoLease(
      p.schoolId,
      p.sessionId,
      input,
      this.actor(),
      this.meta(req),
    );
  }
  @Post("sessions/:sessionId/leases/:leaseId/release")
  @HttpCode(200)
  @RequireAnyPermissions("rope:device:bind", "rope:session:control")
  @ApiZodResponse(
    200,
    successResponseSchema(ropeLeaseMutationResultSchema),
    "释放租约",
  )
  leaseRelease(
    @ZodRequest("params", ropeLeaseParamsSchema) p: {
      schoolId: string;
      sessionId: string;
      leaseId: string;
    },
    @ZodRequest("body", releaseRopeLeaseSchema) input: ReleaseRopeLease,
    @Req() req: IncomingMessage,
  ) {
    return this.mutations.releaseLease(
      p.schoolId,
      p.sessionId,
      p.leaseId,
      input,
      this.actor(),
      this.meta(req),
    );
  }

  @Get("sessions")
  @RequirePermissions("rope:session:view")
  @ApiZodResponse(
    200,
    successResponseSchema(ropeSessionListSchema),
    "跳绳场次列表",
  )
  sessionList(
    @ZodRequest("params", ropeSchoolParamsSchema) p: { schoolId: string },
    @ZodRequest("query", ropeSessionListQuerySchema) q: RopeSessionListQuery,
  ) {
    return this.sessions.list(p.schoolId, q, this.actor());
  }
  @Get("sessions/:sessionId")
  @RequirePermissions("rope:session:view")
  @ApiZodResponse(200, successResponseSchema(ropeSessionSchema), "跳绳场次详情")
  sessionRead(
    @ZodRequest("params", ropeSessionParamsSchema) p: {
      schoolId: string;
      sessionId: string;
    },
  ) {
    return this.sessions.read(p.schoolId, p.sessionId, this.actor());
  }
  @Post("sessions")
  @HttpCode(201)
  @RequirePermissions("rope:session:create")
  @Idempotent("rope.session.create", sessionIdem("rope.session.create"))
  @ApiZodResponse(
    201,
    successResponseSchema(ropeSessionMutationResultSchema),
    "新建跳绳场次",
  )
  sessionCreate(
    @ZodRequest("params", ropeSchoolParamsSchema) p: { schoolId: string },
    @ZodRequest("body", createRopeSessionSchema) input: CreateRopeSession,
    @Req() req: IncomingMessage,
  ) {
    return this.sessions.create(
      p.schoolId,
      input,
      this.actor(),
      this.meta(req),
    );
  }
  @Patch("sessions/:sessionId")
  @RequirePermissions("rope:session:update")
  @Idempotent("rope.session.update", sessionIdem("rope.session.update"))
  @ApiZodResponse(
    200,
    successResponseSchema(ropeSessionMutationResultSchema),
    "修改跳绳场次",
  )
  sessionUpdate(
    @ZodRequest("params", ropeSessionParamsSchema) p: {
      schoolId: string;
      sessionId: string;
    },
    @ZodRequest("body", updateRopeSessionSchema) input: UpdateRopeSession,
    @Req() req: IncomingMessage,
  ) {
    return this.sessions.update(
      p.schoolId,
      p.sessionId,
      input,
      this.actor(),
      this.meta(req),
    );
  }

  @Get("sessions/:sessionId/attendance")
  @RequirePermissions("rope:session:view")
  @ApiZodResponse(
    200,
    successResponseSchema(ropeAttendanceListSchema),
    "场次考勤列表",
  )
  attendanceList(
    @ZodRequest("params", ropeSessionParamsSchema) p: {
      schoolId: string;
      sessionId: string;
    },
    @ZodRequest("query", ropeRecordListQuerySchema) q: {
      page: number;
      pageSize: number;
    },
  ) {
    return this.sessions.attendanceList(
      p.schoolId,
      p.sessionId,
      q,
      this.actor(),
    );
  }
  @Post("sessions/:sessionId/attendance")
  @HttpCode(201)
  @RequirePermissions("rope:session:update")
  @Idempotent("rope.attendance.create", sessionIdem("rope.attendance.create"))
  @ApiZodResponse(
    201,
    successResponseSchema(ropeAttendanceMutationResultSchema),
    "提交场次考勤",
  )
  attendanceSubmit(
    @ZodRequest("params", ropeSessionParamsSchema) p: {
      schoolId: string;
      sessionId: string;
    },
    @ZodRequest("body", submitRopeAttendanceSchema)
    input: SubmitRopeAttendance,
    @Req() req: IncomingMessage,
  ) {
    return this.sessions.attendance(
      p.schoolId,
      p.sessionId,
      input,
      this.actor(),
      this.meta(req),
    );
  }

  @Post("sessions/:sessionId/control")
  @HttpCode(200)
  @RequirePermissions("rope:session:control")
  @Idempotent("rope.session.control", sessionIdem("rope.session.control"))
  @ApiZodResponse(
    200,
    successResponseSchema(ropeControlResultSchema),
    "课堂群控发令",
  )
  sessionControl(
    @ZodRequest("params", ropeSessionParamsSchema) p: {
      schoolId: string;
      sessionId: string;
    },
    @ZodRequest("body", ropeControlSchema) input: RopeControl,
    @Req() req: IncomingMessage,
  ) {
    return this.sessions.control(
      p.schoolId,
      p.sessionId,
      input,
      this.actor(),
      this.meta(req),
    );
  }

  @Sse("sessions/:sessionId/stream")
  @RequireAnyPermissions("rope:session:view", "rope:session:control")
  async sessionStream(
    @ZodRequest("params", ropeSessionParamsSchema) p: {
      schoolId: string;
      sessionId: string;
    },
    @SseSignal() signal: AbortSignal,
  ): Promise<MessageEvent[]> {
    // 入口先按 view 解析并生成快照（越界/跨校在建流前抛 404），
    // 再把快照与后续广播合并；粗粒度入口放行两种身份，精确范围仍由 snapshot 的 resolveRope 裁决。
    const snapshot = await this.sessions.snapshot(
      p.schoolId,
      p.sessionId,
      this.actor(),
    );
    const live = new Observable<MessageEvent>((subscriber) => {
      if (signal.aborted) {
        subscriber.complete();
        return;
      }
      const onAbort = () => subscriber.complete();
      signal.addEventListener("abort", onAbort, { once: true });
      const inner = this.sessions
        .sessionStream(p.schoolId, p.sessionId)
        .subscribe({
          next: (event) =>
            subscriber.next({
              data: event,
              type: event.type,
            } as MessageEvent),
          error: (err) => subscriber.error(err),
          complete: () => subscriber.complete(),
        });
      return () => {
        signal.removeEventListener("abort", onAbort);
        inner.unsubscribe();
      };
    });
    return concat(
      [{ data: snapshot, type: "snapshot" } as MessageEvent],
      live,
    ) as unknown as MessageEvent[];
  }

  @Post("sessions/:sessionId/telemetry")
  @HttpCode(200)
  @RequireAnyPermissions("rope:session:control", "rope:session:view")
  @ApiZodResponse(200, successResponseSchema(ropeRecordSchema), "计数上报")
  telemetry(
    @ZodRequest("params", ropeSessionParamsSchema) p: {
      schoolId: string;
      sessionId: string;
    },
    @ZodRequest("body", ropeTelemetrySchema) input: RopeTelemetry,
    @Req() req: IncomingMessage,
  ) {
    return this.sessions.telemetry(
      p.schoolId,
      p.sessionId,
      input,
      this.actor(),
      this.meta(req),
    );
  }

  @Get("sessions/:sessionId/records")
  @RequirePermissions("rope:session:view")
  @ApiZodResponse(
    200,
    successResponseSchema(ropeRecordListSchema),
    "场次成绩列表",
  )
  recordList(
    @ZodRequest("params", ropeSessionParamsSchema) p: {
      schoolId: string;
      sessionId: string;
    },
    @ZodRequest("query", ropeRecordListQuerySchema) q: {
      page: number;
      pageSize: number;
      keyword?: string;
    },
  ) {
    return this.sessions.recordList(p.schoolId, p.sessionId, q, this.actor());
  }
}
