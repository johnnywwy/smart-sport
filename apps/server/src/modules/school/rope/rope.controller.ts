import type { IncomingMessage } from "node:http";
import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Patch,
  Post,
  Req,
} from "@nestjs/common";
import {
  type AutoRopeLease,
  autoRopeLeaseSchema,
  type CreateRopeBox,
  type CreateRopeDevice,
  type CreateRopeLease,
  createRopeBoxSchema,
  createRopeDeviceSchema,
  createRopeLeaseSchema,
  type DockRopeDevice,
  deleteRopeDeviceSchema,
  dockRopeDeviceSchema,
  type PersonalBindRopeDevice,
  personalBindRopeDeviceSchema,
  type ReleaseRopeLease,
  type RopeBoxListQuery,
  releaseRopeLeaseSchema,
  ropeBoxListQuerySchema,
  ropeBoxListSchema,
  ropeBoxMutationResultSchema,
  ropeBoxSchema,
  ropeDeviceListQuerySchema,
  ropeDeviceListSchema,
  ropeDeviceMutationResultSchema,
  ropeDeviceSchema,
  ropeLeaseMutationResultSchema,
  ropeLeaseParamsSchema,
  ropeLeaseSchema,
  ropeParamsSchema,
  ropeSchoolParamsSchema,
  ropeSessionParamsSchema,
  successResponseSchema,
  type UnbindRopeDevice,
  type UpdateRopeBox,
  type UpdateRopeDevice,
  unbindRopeDeviceSchema,
  updateRopeBoxSchema,
  updateRopeDeviceSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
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

@Controller("api/v1/schools/:schoolId/rope")
@SchoolScoped()
export class RopeController {
  constructor(
    @Inject(RopeService) private readonly service: RopeService,
    @Inject(RopeMutationsService)
    private readonly mutations: RopeMutationsService,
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
}
