import type { IncomingMessage } from "node:http";
import {
  Controller,
  Get,
  HttpCode,
  Inject,
  type MessageEvent,
  Post,
  Query,
  Req,
  Sse,
  SseSignal,
} from "@nestjs/common";
import {
  type CreateRopePkRoom,
  createRopePkRoomSchema,
  type JoinRopePkRoom,
  joinRopePkRoomSchema,
  type RopePkControl,
  type RopePkPublish,
  type RopePkReady,
  ropePkControlResultSchema,
  ropePkControlSchema,
  ropePkPublishResultSchema,
  ropePkPublishSchema,
  ropePkReadySchema,
  ropePkRoomIdParamsSchema,
  ropePkRoomListSchema,
  ropePkRoomQuerySchema,
  ropePkRoomSchema,
  successResponseSchema,
} from "@smart-sport/contracts";
import { ClsService } from "nestjs-cls";
import { concat, Observable } from "rxjs";
import { ApiException } from "../../../api-response.js";
import {
  RequireAnyPermissions,
  RequirePermissions,
} from "../../../core/permission.guard.js";
import { Idempotent } from "../../../idempotency.js";
import { ApiZodResponse, ZodRequest } from "../../../zod-route.js";
import type { IdentityContext } from "../../platform/identity-context/index.js";
import { RopePkService } from "./rope-pk.service.js";

const pkIdem =
  (prefix: string) =>
  (context: {
    switchToHttp: () => {
      getRequest: () => {
        auth: { identityId: string };
        params: { id?: string };
        body?: { schoolId?: string; sessionId?: string };
      };
    };
  }) => {
    const r = context.switchToHttp().getRequest();
    const schoolId = (r.body?.schoolId ?? "").toLowerCase();
    const sessionId = (r.body?.sessionId ?? "new").toLowerCase();
    const roomId = (r.params.id ?? "new").toLowerCase();
    return `${prefix}:${r.auth.identityId}:${schoolId}:${sessionId}:${roomId}`;
  };

@Controller("api/v1/rope/pk-rooms")
export class RopePkController {
  constructor(
    @Inject(RopePkService) private readonly pk: RopePkService,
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

  @Post()
  @HttpCode(201)
  @RequirePermissions("rope:competition:control")
  @Idempotent("rope.pk.create", pkIdem("rope.pk.create"))
  @ApiZodResponse(201, successResponseSchema(ropePkRoomSchema), "创建 PK 房间")
  async create(
    @ZodRequest("body", createRopePkRoomSchema) input: CreateRopePkRoom,
    @Req() req: IncomingMessage,
  ) {
    return this.pk.createRoom(input, this.actor(), this.meta(req));
  }

  @Post("join")
  @HttpCode(201)
  @RequirePermissions("rope:competition:control")
  @Idempotent("rope.pk.join", pkIdem("rope.pk.join"))
  @ApiZodResponse(201, successResponseSchema(ropePkRoomSchema), "加入 PK 房间")
  async join(
    @ZodRequest("body", joinRopePkRoomSchema) input: JoinRopePkRoom,
    @Req() req: IncomingMessage,
  ) {
    return this.pk.joinRoom(input, this.actor(), this.meta(req));
  }

  @Get()
  @RequireAnyPermissions("rope:competition:view", "rope:competition:control")
  @ApiZodResponse(
    200,
    successResponseSchema(ropePkRoomListSchema),
    "本校 PK 房间列表",
  )
  async list(
    @ZodRequest("query", ropePkRoomQuerySchema) q: { schoolId: string },
  ) {
    return this.pk.listRooms(this.actor(), q.schoolId);
  }

  @Get(":id")
  @RequireAnyPermissions("rope:competition:view", "rope:competition:control")
  @ApiZodResponse(200, successResponseSchema(ropePkRoomSchema), "PK 房间快照")
  async room(
    @ZodRequest("params", ropePkRoomIdParamsSchema) p: { id: string },
    @ZodRequest("query", ropePkRoomQuerySchema) q: { schoolId: string },
  ) {
    return this.pk.getRoom(p.id, this.actor(), q.schoolId);
  }

  @Post(":id/ready")
  @HttpCode(200)
  @RequirePermissions("rope:competition:control")
  @Idempotent("rope.pk.ready", pkIdem("rope.pk.ready"))
  @ApiZodResponse(200, successResponseSchema(ropePkRoomSchema), "PK 就绪切换")
  async ready(
    @ZodRequest("params", ropePkRoomIdParamsSchema) p: { id: string },
    @ZodRequest("body", ropePkReadySchema) input: RopePkReady,
    @Req() req: IncomingMessage,
  ) {
    return this.pk.setReady(p.id, input, this.actor(), this.meta(req));
  }

  @Post(":id/control")
  @HttpCode(200)
  @RequirePermissions("rope:competition:control")
  @Idempotent("rope.pk.control", pkIdem("rope.pk.control"))
  @ApiZodResponse(
    200,
    successResponseSchema(ropePkControlResultSchema),
    "PK 发令/急停",
  )
  async control(
    @ZodRequest("params", ropePkRoomIdParamsSchema) p: { id: string },
    @ZodRequest("body", ropePkControlSchema) input: RopePkControl,
    @Req() req: IncomingMessage,
  ) {
    return this.pk.control(p.id, input, this.actor(), this.meta(req));
  }

  @Post(":id/publish")
  @HttpCode(200)
  @RequirePermissions("rope:competition:publish")
  @Idempotent("rope.pk.publish", pkIdem("rope.pk.publish"))
  @ApiZodResponse(
    200,
    successResponseSchema(ropePkPublishResultSchema),
    "PK 榜单发布锁定",
  )
  async publish(
    @ZodRequest("params", ropePkRoomIdParamsSchema) p: { id: string },
    @ZodRequest("body", ropePkPublishSchema) input: RopePkPublish,
    @Req() req: IncomingMessage,
  ) {
    return this.pk.publish(p.id, input, this.actor(), this.meta(req));
  }

  @Sse(":id/stream")
  @RequireAnyPermissions("rope:competition:view", "rope:competition:control")
  async stream(
    @ZodRequest("params", ropePkRoomIdParamsSchema) p: { id: string },
    @Query("schoolId") schoolId: string,
    @SseSignal() signal: AbortSignal,
  ): Promise<MessageEvent[]> {
    const parsed = ropePkRoomQuerySchema.safeParse({ schoolId });
    if (!parsed.success) throw new ApiException(90004);
    const snapshot = await this.pk.snapshot(p.id, this.actor());
    const live = new Observable<MessageEvent>((subscriber) => {
      if (signal.aborted) {
        subscriber.complete();
        return;
      }
      const onAbort = () => subscriber.complete();
      signal.addEventListener("abort", onAbort, { once: true });
      const inner = this.pk.pkStream(p.id).subscribe({
        next: (event) =>
          subscriber.next({
            data: event,
            type: (event as { type: string }).type,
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
      [{ data: snapshot, type: snapshot.type } as MessageEvent],
      live,
    ) as unknown as MessageEvent[];
  }
}
